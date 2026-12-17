use std::sync::Mutex;

use tauri::State;
use uuid::Uuid;
use zeroize::Zeroize;
use zxcvbn::{zxcvbn, Entropy};

use crate::clipboard;
use crate::logging::{SecurityEvent, SecurityLog};
use crate::login_throttle::{self, LoginThrottle, LoginThrottleView};
use crate::password_policy::{self, MasterPasswordEvaluation};
use crate::session::{SessionClock, SessionError, SessionNow};
use crate::user_manager::UserManager;
use crate::validation;
use crate::vault_manager::VaultManager;
use crate::{
    ApiError, IntoSafe, ItemFilter, NewItemData, SafeItem, SafeUser, SafeVault, SecretInput,
    UserId, VaultError, VaultId,
};

/// One generic wire error for every deletion failure: wrong password, foreign
/// vault, missing file and filesystem errors are indistinguishable to the
/// renderer, and no filesystem path crosses IPC (F-14, F-29 boundary).
fn mask_failure(error: VaultError) -> ApiError {
    if error.is_unexpected() {
        // Keep the diagnostic detail on stderr only, never on the wire.
        let _ = ApiError::from(error);
    }
    ApiError::empty("internal.unexpected")
}

/// The ACL predicate over a list already resolved from `active_vault_ids`.
fn require_owned(owned: &[VaultId], vault_id: VaultId) -> Result<(), VaultError> {
    if owned.contains(&vault_id) {
        Ok(())
    } else {
        Err(VaultError::VaultNotFound)
    }
}

/// F-17: bound a UUID-shaped IPC argument before the parser scans it. A parse
/// failure is reported as `request.invalid_id` with the argument name only;
/// the UUID parser's own Display can echo the offending character, so that
/// detail never reaches the wire (F-29).
fn parse_uuid(value: &str, argument: &str) -> Result<Uuid, VaultError> {
    if validation::uuid(value).is_err() {
        return Err(VaultError::InvalidId {
            argument: argument.to_string(),
        });
    }
    Uuid::parse_str(value).map_err(|_| VaultError::InvalidId {
        argument: argument.to_string(),
    })
}

/// Parse `vault_id` and prove the active User owns it, in one place. Every
/// vault/item/secret command starts here before touching the unlocked map.
/// This is the ACL only; the session boundary is enforced once by
/// `with_session` in the command wrapper.
fn owned_vault_named(
    state: &ManagerState,
    vault_id: &str,
    argument: &str,
) -> Result<VaultId, VaultError> {
    let id = parse_uuid(vault_id, argument)?;
    let owned = state.user_manager.active_vault_ids()?;
    if require_owned(&owned, id).is_err() {
        state.record_denied(id);
        return Err(VaultError::VaultNotFound);
    }
    Ok(id)
}

fn owned_vault(state: &ManagerState, vault_id: &str) -> Result<VaultId, VaultError> {
    owned_vault_named(state, vault_id, "vault_id")
}

/// Explicit named fields `update_item` accepts. Identity, timestamps and the
/// ACL are not caller-settable (rust:update-allowlist).
struct UpdateItemInput {
    display_name: Option<String>,
    icon: Option<String>,
    favourite: Option<bool>,
    tags: Option<Vec<String>>,
    color: Option<String>,
    data: Option<NewItemData>,
}

pub struct ManagerState {
    pub vault_manager: VaultManager,
    pub user_manager: UserManager,

    /// Master password — only needed for create_vault / unlock_vault.
    /// Held in memory so the user can unlock additional vaults without
    /// re-entering their password. Zeroized on logout.
    pub master_password: Option<String>,
    pub secret_key: Option<Vec<u8>>,

    /// Idle and absolute lifetime state (F-19). Every authenticated command
    /// checks it before touching a vault; login/register start it.
    pub session: SessionClock,

    /// Per-User login failure counters and lockout deadlines (F-15).
    /// Persisted separately from the vault schema; contains no secret.
    pub login_throttle: LoginThrottle,

    /// Minimal local audit trail (F-27). Fail-open: a write failure never
    /// changes an authentication or authorisation outcome.
    pub security_log: SecurityLog,
}

type AppState<'a> = State<'a, Mutex<ManagerState>>;

impl ManagerState {
    /// Validate the active session and record the command as activity. On
    /// expiry the session is torn down, not merely hidden: vaults lock and
    /// cached credentials are zeroized before the error returns.
    fn require_session(&mut self) -> Result<(), VaultError> {
        if self.session.activity(SessionNow::now()).is_err() {
            self.end_session();
            return Err(VaultError::SessionExpired);
        }

        Ok(())
    }

    /// Record an unexpected error class at the command boundary. Only the
    /// stable code is kept - never detail, which may name a field, path or id
    /// (F-27 / 16.3.4). Expected outcomes (authentication, validation,
    /// ownership) are not "unexpected errors" and are logged as their own
    /// events.
    fn record_error(&self, error: &VaultError) {
        if error.is_unexpected() {
            self.security_log.record(SecurityEvent::Error {
                class: error.code(),
            });
        }
    }

    /// Run a fallible command body and record an unexpected class before
    /// returning the same result. One place owns the "record, then hand the
    /// error on" shape, so the command boundary and the unauthenticated
    /// registration path cannot drift apart.
    fn recording_errors<T>(
        &mut self,
        body: impl FnOnce(&mut Self) -> Result<T, VaultError>,
    ) -> Result<T, VaultError> {
        let result = body(self);
        if let Err(error) = &result {
            self.record_error(error);
        }
        result
    }

    /// Record a refused vault or item command (F-27 / 16.3.2). The ids are the
    /// only content; the caller's error path stays as generic as before.
    fn record_denied(&self, vault: VaultId) {
        self.security_log.record(SecurityEvent::Denied {
            user: self.user_manager.active_user_id,
            vault,
        });
    }

    /// Called by the background monitor, not by a renderer command. Expiry is
    /// authoritative and must not wait for the next call: if either deadline
    /// has passed, tear the session down now. `NotActive` is left alone — a
    /// renderer command will report that separately.
    pub(crate) fn expire_if_due(&mut self) {
        if matches!(
            self.session.check(SessionNow::now()),
            Err(SessionError::Expired)
        ) {
            self.end_session();
        }
    }

    /// Drop the unlocked vaults and cached credentials, leaving the active
    /// User in place. Used by deletion, which must still know whose profile to
    /// remove, and by the full teardown below.
    fn clear_credentials(&mut self) {
        self.vault_manager.lock_vault(None);

        if let Some(mut mp) = self.master_password.take() {
            mp.zeroize();
        }
        if let Some(mut sk) = self.secret_key.take() {
            sk.zeroize();
        }
    }

    /// Full, idempotent teardown: flush the active User's dirty vaults, lock
    /// every vault, zeroize the cached master password and secret key, and
    /// clear the active User. Shared by logout, expiry and profile switch
    /// (F-13, 7.4.1, 7.4.2).
    fn end_session(&mut self) {
        // R-S4: a copied secret must not outlive any session teardown (logout,
        // expiry or profile switch). This clears only a still-matching tracked
        // value, so later user content is left alone.
        clipboard::clear_tracked_secret();

        // Best-effort flush: a write failure must not leave the vaults
        // unlocked or the credentials resident, but a control failure is worth
        // recording (F-27 / 16.3.4).
        if let Ok(owned) = self.user_manager.active_vault_ids() {
            if self.vault_manager.flush_vaults(&owned).is_err() {
                self.security_log
                    .record(SecurityEvent::Error { class: "flush" });
            }
        }

        self.clear_credentials();
        self.user_manager.clear_active();
        self.session.end();
    }
}

/// The single authenticated-command boundary: refuse an expired session
/// before the body runs, recording the call as activity on success. Every
/// `#[tauri::command]` wrapper that needs a session uses this instead of
/// repeating the guard.
fn with_session<T>(
    state: &mut ManagerState,
    body: impl FnOnce(&mut ManagerState) -> Result<T, VaultError>,
) -> Result<T, VaultError> {
    state.require_session()?;
    state.recording_errors(body)
}

#[tauri::command]
pub fn register_user(
    state: AppState,
    name: String,
    master_password: String,
) -> Result<Vec<SafeVault>, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    register_user_impl(&mut state, name, master_password).map_err(ApiError::from)
}

fn register_user_impl(
    state: &mut ManagerState,
    name: String,
    master_password: String,
) -> Result<Vec<SafeVault>, VaultError> {
    // Registration is unauthenticated, so it does not pass `with_session`.
    // Record only the unexpected classes here; a policy or bounds rejection is
    // an expected outcome (F-27 / 16.3.4).
    state.recording_errors(|state| register_user_body(state, name, master_password))
}

fn register_user_body(
    state: &mut ManagerState,
    name: String,
    master_password: String,
) -> Result<Vec<SafeVault>, VaultError> {
    // F-17: reject an oversize profile name before the teardown, so an
    // invalid registration cannot log out the active User.
    validation::text(&name, "profile_name", validation::MAX_PROFILE_NAME_LENGTH)?;

    // F-18: reject a weak candidate before the teardown. A policy failure
    // must not log out the User who is currently active.
    password_policy::ensure_master_password(&name, &master_password)?;

    // F-13: a new registration ends whatever session existed first, so the
    // previous User's vaults never stay decrypted beside the new credentials.
    state.end_session();

    {
        let ManagerState {
            vault_manager,
            user_manager,
            master_password: mp_state,
            secret_key: sk_state,
            ..
        } = state;

        let user = user_manager.register(name, &master_password)?;

        let sk = user_manager.login(&user.id, &master_password)?;

        *mp_state = Some(master_password);
        *sk_state = Some(sk);

        let mp = mp_state.as_ref().ok_or(VaultError::SessionNone)?;
        let sk = sk_state.as_ref().ok_or(VaultError::SessionNone)?;

        // Create default vault
        let new_vault =
            vault_manager.create_vault("Personal".to_string(), "#6240BF".to_string(), mp, sk)?;

        user_manager.add_vault_to_user(new_vault.id)?;
    }

    // The teardown above locked every prior vault, so this is exactly the
    // new User's default vault.
    state.session.start(SessionNow::now());
    get_unlocked_vaults_impl(state)
}

#[tauri::command]
pub fn get_users(state: AppState) -> Result<Vec<SafeUser>, ApiError> {
    let state = state.lock().map_err(|_| VaultError::Internal)?;
    get_users_impl(&state).map_err(ApiError::from)
}

/// The profile picker is reachable before login, so an unreadable profile file
/// is an unexpected error class rather than an authentication event (F-27 /
/// 16.3.4). A skipped corrupt profile is recorded once per call, with no path
/// or parser detail.
fn get_users_impl(state: &ManagerState) -> Result<Vec<SafeUser>, VaultError> {
    match state.user_manager.get_users_with_failures() {
        Ok((users, failures)) => {
            if failures > 0 {
                state.security_log.record(SecurityEvent::Error {
                    class: "profile_parse",
                });
            }
            Ok(users.iter().map(SafeUser::from).collect())
        }
        Err(error) => {
            state.record_error(&error);
            Err(error)
        }
    }
}

#[tauri::command]
pub fn get_user(state: AppState) -> Result<SafeUser, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| get_user_impl(state)).map_err(ApiError::from)
}

fn get_user_impl(state: &ManagerState) -> Result<SafeUser, VaultError> {
    let user_id = state
        .user_manager
        .active_user_id
        .as_ref()
        .ok_or(VaultError::SessionNone)?;

    Ok(SafeUser::from(&state.user_manager.get_user(user_id)?))
}

#[tauri::command]
pub fn get_user_by_id(state: AppState, id: String) -> Result<SafeUser, ApiError> {
    let state = state.lock().map_err(|_| VaultError::Internal)?;
    get_user_by_id_impl(&state, &id).map_err(ApiError::from)
}

fn get_user_by_id_impl(state: &ManagerState, id: &str) -> Result<SafeUser, VaultError> {
    let user_id: UserId = parse_uuid(id, "id")?;

    Ok(SafeUser::from(&state.user_manager.get_user(&user_id)?))
}

#[tauri::command]
pub fn update_profile(
    state: AppState,
    name: Option<String>,
    color: Option<String>,
    icon: Option<String>,
) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        state.user_manager.update_profile(name, color, icon)
    })
    .map_err(ApiError::from)
}

#[tauri::command]
pub fn login_user(
    state: AppState,
    id: String,
    master_password: String,
) -> Result<Vec<SafeVault>, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    login_user_impl(&mut state, &id, master_password).map_err(ApiError::from)
}

fn login_user_impl(
    state: &mut ManagerState,
    id: &str,
    master_password: String,
) -> Result<Vec<SafeVault>, VaultError> {
    // F-13: end the prior session before adopting new credentials. A failed
    // login leaves no session rather than the previous User's unlocked vaults.
    // This also applies to a throttled attempt: a profile switch that does not
    // succeed must not leave the prior User unlocked.
    state.end_session();

    let user_id: UserId = parse_uuid(id, "id")?;

    // Do not grow the throttle file for random UUIDs; a profile that does not
    // exist cannot be locked and has no verifier to run. The attempt itself is
    // still an auditable login failure (F-27 / 16.3.1).
    if !state.user_manager.is_user_registered(&user_id) {
        state
            .security_log
            .record(SecurityEvent::LoginFailure { user: user_id });
        return Err(VaultError::UserNotRegistered);
    }

    // F-15: the throttle owns the order - it checks the lock before the
    // expensive Argon2 verifier and records success/failure itself. The
    // fields are split so the closure borrows the verifier, not the throttle.
    // The verifier's own result is what separates a failed password from an
    // unexpected error class (F-27 / 16.3.1, 16.3.4).
    let login = {
        let ManagerState {
            login_throttle,
            user_manager,
            security_log,
            ..
        } = state;
        login_throttle.attempt(|| {
            let result = user_manager.login(&user_id, &master_password);
            if let Err(error) = &result {
                match error {
                    // A failed verification, including a profile that vanished
                    // after the existence check, is an authentication failure.
                    VaultError::AuthenticationFailed
                    | VaultError::UserNotRegistered
                    | VaultError::UserNotFound => {
                        security_log.record(SecurityEvent::LoginFailure { user: user_id })
                    }
                    // Only an unexpected class is an "error"; the code is
                    // recorded, never the io/serde detail.
                    other if other.is_unexpected() => security_log.record(SecurityEvent::Error {
                        class: other.code(),
                    }),
                    _ => security_log.record(SecurityEvent::LoginFailure { user: user_id }),
                }
            }
            result
        })
    };

    let sk = match login {
        Ok(sk) => sk,
        Err(login_throttle::AdmitError::Locked(status)) => {
            // Either the failure that reached the threshold or an attempt
            // refused by an active lock: record the lockout, not a verifier
            // failure the throttle never ran.
            state.security_log.record(SecurityEvent::LoginLockout {
                retry_after_secs: status.retry_after_secs,
            });
            return Err(VaultError::Throttled);
        }
        Err(login_throttle::AdmitError::Verifier(error)) => {
            return Err(error);
        }
    };

    {
        let ManagerState {
            vault_manager,
            user_manager,
            master_password: mp_state,
            secret_key: sk_state,
            security_log,
            ..
        } = state;

        *mp_state = Some(master_password);
        *sk_state = Some(sk);

        let mp = mp_state.as_ref().ok_or(VaultError::SessionNone)?;
        let sk = sk_state.as_ref().ok_or(VaultError::SessionNone)?;

        let user = match user_manager.get_user(&user_id) {
            Ok(user) => user,
            Err(error) => {
                // A profile that disappears or fails to parse between the
                // verifier and the read is a control failure, not a login
                // failure; record its class only (F-27 / 16.3.4).
                if error.is_unexpected() {
                    security_log.record(SecurityEvent::Error {
                        class: error.code(),
                    });
                }
                return Err(error);
            }
        };

        // Unlock all vaults - each derives its master key once (Argon2id).
        // After this, all further operations use the cached keys.
        for vault_id in &user.vault_ids {
            let _ = vault_manager.unlock_vault(*vault_id, mp, sk);
        }
    }

    // The teardown above locked every prior vault; only the active User's
    // vaults remain unlocked. A success is recorded only now that the session
    // has actually been adopted, so a later failure cannot leave a false
    // `login_success` line (logging-policy.md §2).
    state.session.start(SessionNow::now());
    state
        .security_log
        .record(SecurityEvent::LoginSuccess { user: user_id });
    state.recording_errors(|state| get_unlocked_vaults_impl(state))
}

#[tauri::command]
pub fn logout(state: AppState) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    logout_impl(&mut state);
    Ok(())
}

/// The one full teardown: flush, lock, zeroize, clear the active User and end
/// the session clock. Idempotent, so an expiry-driven teardown can be followed
/// by a renderer logout without an error. Split from the wrapper so the
/// session-termination test exercises the real logout path.
fn logout_impl(state: &mut ManagerState) {
    state.end_session();
}

/// The idle and absolute lifetimes, in seconds, so the renderer drives its
/// timer from the core's policy instead of a second hard-coded copy.
#[tauri::command]
pub fn get_session_policy() -> Result<crate::session::SessionPolicy, ApiError> {
    Ok(crate::session::policy())
}

/// Record renderer interaction as activity so the core's idle clock follows a
/// user who is reading or scrolling without issuing a command. The renderer is
/// untrusted and may call this at will, which is why the absolute lifetime —
/// not the idle clock — is the hard cap. An expired session is not revived:
/// `require_session` tears it down and returns `session expired`.
#[tauri::command]
pub fn touch_session(state: AppState) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    state.require_session().map_err(ApiError::from)
}

#[tauri::command]
pub fn delete_user(state: AppState) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        // No flush here by design: the profile and its vault records are being
        // removed, so persisting pending changes would write data the User just
        // asked to delete. Locking/zeroizing still happen before removal.
        // Deletion does not use `end_session` (which would flush), so clear a
        // still-matching clipboard secret here too.
        clipboard::clear_tracked_secret();
        state.clear_credentials();
        state.session.end();

        let deleted = state.user_manager.delete_user();
        if deleted.is_err() {
            // Do not leave a half-torn-down active User if removal failed.
            state.end_session();
        }
        deleted
    })
    .map_err(ApiError::from)
}

#[tauri::command]
pub fn list_vault_ids(state: AppState) -> Result<Vec<String>, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| list_vault_ids_impl(state)).map_err(ApiError::from)
}

fn list_vault_ids_impl(state: &ManagerState) -> Result<Vec<String>, VaultError> {
    Ok(state
        .user_manager
        .active_vault_ids()?
        .into_iter()
        .map(|id| id.to_string())
        .collect())
}

/// Returns metadata for all vaults currently sitting in RAM that belong to
/// the active User.
#[tauri::command]
pub fn get_unlocked_vaults(state: AppState) -> Result<Vec<SafeVault>, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| get_unlocked_vaults_impl(state)).map_err(ApiError::from)
}

fn get_unlocked_vaults_impl(state: &ManagerState) -> Result<Vec<SafeVault>, VaultError> {
    let owned = state.user_manager.active_vault_ids()?;

    Ok(state
        .vault_manager
        .get_unlocked_vaults()
        .into_iter()
        .filter(|vault| owned.contains(&vault.id))
        .collect())
}

#[tauri::command]
pub fn create_vault(state: AppState, name: String, color: String) -> Result<SafeVault, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        // Fail before creating a file if no User is active: the new vault would
        // otherwise be orphaned on disk.
        state.user_manager.active_vault_ids()?;

        let ManagerState {
            vault_manager,
            master_password,
            secret_key,
            user_manager,
            ..
        } = &mut *state;

        let mp = master_password.as_ref().ok_or(VaultError::SessionNone)?;
        let sk = secret_key.as_ref().ok_or(VaultError::SessionNone)?;

        let vault = vault_manager.create_vault(name, color, mp, sk)?;

        user_manager.add_vault_to_user(vault.id)?;

        Ok(vault.into_safe())
    })
    .map_err(ApiError::from)
}

#[tauri::command]
pub fn get_vault_by_id(state: AppState, vault_id: String) -> Result<SafeVault, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| get_vault_by_id_impl(state, &vault_id)).map_err(ApiError::from)
}

fn get_vault_by_id_impl(state: &ManagerState, vault_id: &str) -> Result<SafeVault, VaultError> {
    let id = owned_vault(state, vault_id)?;

    let vault = state.vault_manager.get_vault(id)?;

    Ok(vault.into_safe())
}

#[tauri::command]
pub fn unlock_vault(state: AppState, vault_id: String) -> Result<SafeVault, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| unlock_vault_impl(state, &vault_id)).map_err(ApiError::from)
}

fn unlock_vault_impl(state: &mut ManagerState, vault_id: &str) -> Result<SafeVault, VaultError> {
    // Vue sends a string but Rust needs a Uuid
    let id = owned_vault(state, vault_id)?;

    let ManagerState {
        vault_manager,
        master_password,
        secret_key,
        ..
    } = state;

    let mp = master_password.as_ref().ok_or(VaultError::SessionNone)?;
    let sk = secret_key.as_ref().ok_or(VaultError::SessionNone)?;

    let vault = vault_manager.unlock_vault(id, mp, sk)?;

    Ok(vault.into_safe())
}

#[tauri::command]
pub fn lock_vault(state: AppState, vault_id: Option<String>) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| lock_vault_impl(state, vault_id)).map_err(ApiError::from)
}

fn lock_vault_impl(state: &mut ManagerState, vault_id: Option<String>) -> Result<(), VaultError> {
    let id = match vault_id {
        Some(vid) => Some(owned_vault(state, &vid)?),
        None => None,
    };

    state.vault_manager.lock_vault(id);
    Ok(())
}

#[tauri::command]
pub fn update_vault(
    state: AppState,
    vault_id: String,
    name: Option<String>,
    color: Option<String>,
) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        update_vault_impl(state, &vault_id, name, color)
    })
    .map_err(ApiError::from)
}

fn update_vault_impl(
    state: &mut ManagerState,
    vault_id: &str,
    name: Option<String>,
    color: Option<String>,
) -> Result<(), VaultError> {
    let id = owned_vault(state, vault_id)?;

    state.vault_manager.update_vault(id, name, color)
}

/// Delete a vault after proving ownership and re-authenticating. The file is
/// moved to `<id>.vault.deleted`, never unlinked (ADR-0002). Every failure is
/// reported as the same generic message; the supplied password is used only
/// for verification and is never cached or logged.
#[tauri::command]
pub fn delete_vault(
    state: AppState,
    vault_id: String,
    master_password: String,
) -> Result<(), ApiError> {
    let mut state = state
        .lock()
        .map_err(|_| ApiError::from(VaultError::Internal))?;
    with_session(&mut state, |state| {
        delete_vault_impl(state, &vault_id, &master_password)
    })
    .map_err(mask_failure)
}

fn delete_vault_impl(
    state: &mut ManagerState,
    vault_id: &str,
    master_password: &str,
) -> Result<(), VaultError> {
    let id = owned_vault(state, vault_id)?;

    let user_id = state
        .user_manager
        .active_user_id
        .ok_or(VaultError::SessionNone)?;

    // Fresh verification, with no session mutation: decrypt and zeroize the
    // profile's secret key, leaving active_user_id/active_path untouched.
    state
        .user_manager
        .verify_master_password(&user_id, master_password)?;

    state.vault_manager.delete_vault(id)?;

    state.user_manager.remove_vault_from_user(id)?;

    Ok(())
}

#[tauri::command]
pub fn get_item_password_strength(
    state: AppState,
    vault_id: String,
    item_id: String,
) -> Result<Entropy, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        get_item_password_strength_impl(state, &vault_id, &item_id)
    })
    .map_err(ApiError::from)
}

fn get_item_password_strength_impl(
    state: &ManagerState,
    vault_id: &str,
    item_id: &str,
) -> Result<Entropy, VaultError> {
    let vid = owned_vault(state, vault_id)?;
    let iid = parse_uuid(item_id, "item_id")?;

    state.vault_manager.get_item_password_strength(vid, iid)
}

#[tauri::command]
pub fn get_password_strength(password: String) -> Result<Entropy, ApiError> {
    // F-17: the meter is reachable without a session, so bound its input
    // before zxcvbn sees it.
    validation::password_input(&password)?;
    Ok(zxcvbn(&password, &[]).into())
}

/// Pre-auth master-password meter for registration. It evaluates the
/// candidate against the same policy the core enforces and returns no secret;
/// it needs no session and is advisory - `register_user` is authoritative.
#[tauri::command]
pub fn check_master_password(
    name: String,
    password: String,
) -> Result<MasterPasswordEvaluation, ApiError> {
    Ok(password_policy::evaluate(&name, &password))
}

/// Pre-auth throttle status, so the login screen can disable submit and show
/// the retry window before a doomed attempt. The throttle is installation-wide,
/// so the status is the same for every profile.
#[tauri::command]
pub fn get_login_throttle(state: AppState) -> Result<LoginThrottleView, ApiError> {
    let state = state.lock().map_err(|_| VaultError::Internal)?;
    Ok(state.login_throttle.status())
}

/// Flush a specific vault's unsaved changes to disk.
/// Call this after batch operations when autosave is off.
#[tauri::command]
pub fn flush_vault(state: AppState, vault_id: String) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| flush_vault_impl(state, &vault_id)).map_err(ApiError::from)
}

fn flush_vault_impl(state: &mut ManagerState, vault_id: &str) -> Result<(), VaultError> {
    let id = owned_vault(state, vault_id)?;

    state.vault_manager.flush_vault(id)
}

/// Flush every dirty vault owned by the active User. Call this before
/// backgrounding, navigating away, or periodically as a safety net.
#[tauri::command]
pub fn flush_all(state: AppState) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| flush_all_impl(state)).map_err(ApiError::from)
}

fn flush_all_impl(state: &mut ManagerState) -> Result<(), VaultError> {
    let owned = state.user_manager.active_vault_ids()?;

    state.vault_manager.flush_vaults(&owned)
}

/// Toggle autosave on/off.
/// When off, mutations only mark vaults dirty — you must call
/// flush_vault / flush_all to persist.
#[tauri::command]
pub fn set_autosave(state: AppState, enabled: bool) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        state.vault_manager.set_autosave(enabled);
        Ok(())
    })
    .map_err(ApiError::from)
}

/// Check if a vault has unsaved changes.
#[tauri::command]
pub fn is_vault_dirty(state: AppState, vault_id: String) -> Result<bool, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| is_vault_dirty_impl(state, &vault_id)).map_err(ApiError::from)
}

fn is_vault_dirty_impl(state: &ManagerState, vault_id: &str) -> Result<bool, VaultError> {
    let id = owned_vault(state, vault_id)?;

    Ok(state.vault_manager.is_dirty(id))
}

// ============ Items (the generic mutation/query surface, all kinds) ============

#[tauri::command]
pub fn add_item(
    state: AppState,
    vault_id: String,
    display_name: Option<String>,
    icon: Option<String>,
    data: NewItemData,
    secrets: Option<Vec<SecretInput>>,
) -> Result<SafeItem, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        add_item_impl(state, &vault_id, display_name, icon, data, secrets)
    })
    .map_err(ApiError::from)
}

fn add_item_impl(
    state: &mut ManagerState,
    vault_id: &str,
    display_name: Option<String>,
    icon: Option<String>,
    data: NewItemData,
    secrets: Option<Vec<SecretInput>>,
) -> Result<SafeItem, VaultError> {
    let id = owned_vault(state, vault_id)?;

    state
        .vault_manager
        .add_item(id, display_name, icon, data, secrets)
}

#[tauri::command]
pub fn update_item(
    state: AppState,
    vault_id: String,
    item_id: String,
    display_name: Option<String>,
    icon: Option<String>,
    favourite: Option<bool>,
    tags: Option<Vec<String>>,
    color: Option<String>,
    data: Option<NewItemData>,
) -> Result<SafeItem, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        update_item_impl(
            state,
            &vault_id,
            &item_id,
            UpdateItemInput {
                display_name,
                icon,
                favourite,
                tags,
                color,
                data,
            },
        )
    })
    .map_err(ApiError::from)
}

fn update_item_impl(
    state: &mut ManagerState,
    vault_id: &str,
    item_id: &str,
    input: UpdateItemInput,
) -> Result<SafeItem, VaultError> {
    let vid = owned_vault(state, vault_id)?;
    let iid = parse_uuid(item_id, "item_id")?;

    state.vault_manager.update_item(
        vid,
        iid,
        input.display_name,
        input.icon,
        input.favourite,
        input.tags,
        input.color,
        input.data,
    )
}

#[tauri::command]
pub fn delete_item(state: AppState, vault_id: String, item_id: String) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        delete_item_impl(state, &vault_id, &item_id)
    })
    .map_err(ApiError::from)
}

fn delete_item_impl(
    state: &mut ManagerState,
    vault_id: &str,
    item_id: &str,
) -> Result<(), VaultError> {
    let vid = owned_vault(state, vault_id)?;
    let iid = parse_uuid(item_id, "item_id")?;

    state.vault_manager.delete_item(vid, iid)
}

#[tauri::command]
pub fn move_item(
    state: AppState,
    vault_id: String,
    item_id: String,
    target_vault_id: String,
) -> Result<SafeItem, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        move_item_impl(state, &vault_id, &item_id, &target_vault_id)
    })
    .map_err(ApiError::from)
}

fn move_item_impl(
    state: &mut ManagerState,
    vault_id: &str,
    item_id: &str,
    target_vault_id: &str,
) -> Result<SafeItem, VaultError> {
    let vid = owned_vault(state, vault_id)?;
    let iid = parse_uuid(item_id, "item_id")?;
    let tid = owned_vault_named(state, target_vault_id, "target_vault_id")?;

    state.vault_manager.move_item(vid, iid, tid)
}

#[tauri::command]
pub fn get_item_by_id(state: AppState, item_id: String) -> Result<SafeItem, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| get_item_by_id_impl(state, &item_id)).map_err(ApiError::from)
}

fn get_item_by_id_impl(state: &ManagerState, item_id: &str) -> Result<SafeItem, VaultError> {
    let id = parse_uuid(item_id, "item_id")?;

    // Resolve the item's vault first, then prove the active User owns it.
    let vault_id = state
        .vault_manager
        .item_vault_id(id)
        .ok_or(VaultError::ItemNotFound)?;

    let owned = state.user_manager.active_vault_ids()?;

    if require_owned(&owned, vault_id).is_err() {
        state.record_denied(vault_id);
        return Err(VaultError::ItemNotFound);
    }

    state.vault_manager.get_item_by_id(id)
}

#[tauri::command]
pub fn get_all_items(state: AppState, filter: ItemFilter) -> Result<Vec<SafeItem>, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| get_all_items_impl(state, filter)).map_err(ApiError::from)
}

fn get_all_items_impl(
    state: &ManagerState,
    filter: ItemFilter,
) -> Result<Vec<SafeItem>, VaultError> {
    let owned = state.user_manager.active_vault_ids()?;

    if let Some(vault_id) = filter.vault_id {
        if let Err(error) = require_owned(&owned, vault_id) {
            state.record_denied(vault_id);
            return Err(error);
        }
    }

    let mut items = state.vault_manager.get_all_items(filter)?;

    items.retain(|item| owned.contains(&item.vault_id()));

    Ok(items)
}

// ============ Per-field secrets ============

#[tauri::command]
pub fn get_item_secret(
    state: AppState,
    vault_id: String,
    item_id: String,
    field_key: String,
) -> Result<Option<String>, ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        get_item_secret_impl(state, &vault_id, &item_id, &field_key)
    })
    .map_err(ApiError::from)
}

fn get_item_secret_impl(
    state: &ManagerState,
    vault_id: &str,
    item_id: &str,
    field_key: &str,
) -> Result<Option<String>, VaultError> {
    let vid = owned_vault(state, vault_id)?;
    let iid = parse_uuid(item_id, "item_id")?;

    state.vault_manager.get_item_secret(vid, iid, field_key)
}

/// Core-owned copy: read the secret in Rust, write the OS clipboard and return
/// only success/failure. The renderer never receives the value (R-S4/§5).
#[tauri::command]
pub fn copy_item_secret(
    state: AppState,
    vault_id: String,
    item_id: String,
    field_key: String,
) -> Result<(), ApiError> {
    let mut state = state
        .lock()
        .map_err(|_| ApiError::from(VaultError::Internal))?;
    let result = (|| -> Result<(), VaultError> {
        state.require_session()?;
        copy_item_secret_with(
            &state,
            &vault_id,
            &item_id,
            &field_key,
            clipboard::copy_secret,
        )
    })();
    result.map_err(mask_failure)
}

/// The command body with an injected clipboard writer, so ownership,
/// authorisation and the generic failure can be tested without touching the OS
/// clipboard.
fn copy_item_secret_with(
    state: &ManagerState,
    vault_id: &str,
    item_id: &str,
    field_key: &str,
    write: impl FnOnce(&str) -> Result<(), String>,
) -> Result<(), VaultError> {
    let secret = match get_item_secret_impl(state, vault_id, item_id, field_key) {
        Ok(Some(secret)) => secret,
        Ok(None) => return Err(VaultError::Internal),
        Err(error) => {
            // The renderer still receives the one generic error; an
            // unexpected class is recorded (and its detail logged to stderr)
            // before the error is masked (F-27 / 16.3.4).
            state.record_error(&error);
            if error.is_unexpected() {
                let _ = ApiError::from(error);
            }
            return Err(VaultError::Internal);
        }
    };

    write(&secret).map_err(|_| VaultError::Internal)
}

#[tauri::command]
pub fn update_item_secret(
    state: AppState,
    vault_id: String,
    item_id: String,
    field_key: String,
    value: Option<String>,
) -> Result<(), ApiError> {
    let mut state = state.lock().map_err(|_| VaultError::Internal)?;
    with_session(&mut state, |state| {
        update_item_secret_impl(state, &vault_id, &item_id, &field_key, value)
    })
    .map_err(ApiError::from)
}

fn update_item_secret_impl(
    state: &mut ManagerState,
    vault_id: &str,
    item_id: &str,
    field_key: &str,
    value: Option<String>,
) -> Result<(), VaultError> {
    let vid = owned_vault(state, vault_id)?;
    let iid = parse_uuid(item_id, "item_id")?;

    state
        .vault_manager
        .update_item_secret(vid, iid, field_key, value)
}

#[cfg(test)]
mod tests {
    //! Command-layer authorisation tests.
    //!
    //! These live in-module because the `#[tauri::command]` wrappers need a
    //! `tauri::State`, which cannot be constructed outside a running app. The
    //! `*_impl` functions are the command bodies; the wrappers only lock the
    //! shared state and delegate, so exercising the impls exercises the command
    //! path. This is recorded as the reason the `rust:ownership` checks are not
    //! under `src-tauri/tests/`.

    use super::*;
    use crate::login_throttle::LoginThrottle;
    use crate::session::{SessionError, ABSOLUTE_LIFETIME, IDLE_TIMEOUT};
    use crate::user_manager::UserManager;
    use crate::vault_manager::VaultManager;
    use crate::{AccountData, ItemId, NoteData, VaultId, SECRET_FIELD_PASSWORD};
    use std::path::PathBuf;
    use std::time::Duration;

    const ALICE_PW: &str = "Marmalade-Quartz-Falcon-91";
    const BOB_PW: &str = "Copper-Meadow-Falcon-82";
    const CAROL_PW: &str = "Violet-Lantern-Quartz-49";

    struct Fixture {
        state: ManagerState,
        dir: PathBuf,
        alice_id: UserId,
        bob_id: UserId,
        alice_vault: VaultId,
        bob_vault: VaultId,
        foreign_item: ItemId,
        bob_item: ItemId,
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            std::fs::remove_dir_all(&self.dir).ok();
        }
    }

    fn temp_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lockr_commands_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn live_vault_path(dir: &PathBuf, id: VaultId) -> PathBuf {
        dir.join("vaults").join(format!("{id}.vault"))
    }

    fn tombstone_path(dir: &PathBuf, id: VaultId) -> PathBuf {
        dir.join("vaults").join(format!("{id}.vault.deleted"))
    }

    /// Two Users, both with one vault unlocked in RAM, Bob active. This is the
    /// precondition F-12 describes: a foreign vault is reachable in the map
    /// but is not in the active User's `vault_ids`.
    fn build_fixture() -> Fixture {
        let dir = temp_dir();
        let mut users = UserManager::new(dir.clone()).unwrap();
        let mut vaults = VaultManager::new(dir.clone()).unwrap();

        let alice = users.register("Alice".into(), ALICE_PW).unwrap();
        let alice_key = users.login(&alice.id, ALICE_PW).unwrap();
        let alice_vault = vaults
            .create_vault(
                "Alice's vault".into(),
                "#111111".into(),
                ALICE_PW,
                &alice_key,
            )
            .unwrap();
        users.add_vault_to_user(alice_vault.id).unwrap();
        let item = vaults
            .add_item(
                alice_vault.id,
                Some("Foreign login".into()),
                None,
                NewItemData::Account(AccountData {
                    username: "alice".into(),
                    email: None,
                }),
                Some(vec![SecretInput::new(
                    SECRET_FIELD_PASSWORD,
                    "alice-secret".into(),
                )]),
            )
            .unwrap();
        let foreign_item = match item {
            SafeItem::Account(account) => account.id,
            _ => unreachable!("fixture adds an account"),
        };

        // Registering Bob makes him the active User. Alice's vault stays
        // unlocked in the manager, which is exactly what the ownership
        // predicate must catch.
        let bob = users.register("Bob".into(), BOB_PW).unwrap();
        let bob_key = users.login(&bob.id, BOB_PW).unwrap();
        let bob_vault = vaults
            .create_vault("Bob's vault".into(), "#222222".into(), BOB_PW, &bob_key)
            .unwrap();
        users.add_vault_to_user(bob_vault.id).unwrap();

        let bob_item = vaults
            .add_item(
                bob_vault.id,
                Some("Bob login".into()),
                None,
                NewItemData::Account(AccountData {
                    username: "bob".into(),
                    email: None,
                }),
                Some(vec![SecretInput::new(
                    SECRET_FIELD_PASSWORD,
                    "bob-secret".into(),
                )]),
            )
            .unwrap();
        let bob_item = match bob_item {
            SafeItem::Account(account) => account.id,
            _ => unreachable!("fixture adds an account"),
        };

        let session = SessionClock::new();
        session.start(SessionNow::now());

        Fixture {
            state: ManagerState {
                vault_manager: vaults,
                user_manager: users,
                master_password: Some(BOB_PW.into()),
                secret_key: Some(bob_key),
                session,
                login_throttle: LoginThrottle::new(dir.clone()),
                security_log: SecurityLog::new(dir.clone()),
            },
            dir,
            alice_id: alice.id,
            bob_id: bob.id,
            alice_vault: alice_vault.id,
            bob_vault: bob_vault.id,
            foreign_item,
            bob_item,
        }
    }

    /// rust:ownership — a read of a vault outside the active User's ACL is
    /// rejected even though the vault is unlocked in RAM (F-12).
    #[test]
    fn rust_ownership_rejects_foreign_vault_read() {
        let fixture = build_fixture();

        let foreign = get_vault_by_id_impl(&fixture.state, &fixture.alice_vault.to_string());
        assert!(foreign.is_err(), "read of a foreign vault succeeded");

        let own = get_vault_by_id_impl(&fixture.state, &fixture.bob_vault.to_string());
        assert!(own.is_ok(), "the active User's own vault was rejected");
    }

    /// rust:ownership — a write to a vault outside the active User's ACL is
    /// rejected and leaves the foreign vault untouched.
    #[test]
    fn rust_ownership_rejects_foreign_vault_write() {
        let mut fixture = build_fixture();

        let update = update_vault_impl(
            &mut fixture.state,
            &fixture.alice_vault.to_string(),
            Some("stolen".into()),
            None,
        );
        assert!(
            update.is_err(),
            "metadata write on a foreign vault succeeded"
        );
        assert_eq!(
            fixture
                .state
                .vault_manager
                .get_vault(fixture.alice_vault)
                .unwrap()
                .name,
            "Alice's vault"
        );

        let add = add_item_impl(
            &mut fixture.state,
            &fixture.alice_vault.to_string(),
            None,
            None,
            NewItemData::Note(NoteData {
                title: None,
                body: "injected".into(),
            }),
            None,
        );
        assert!(add.is_err(), "item write to a foreign vault succeeded");
        assert_eq!(
            fixture
                .state
                .vault_manager
                .get_vault(fixture.alice_vault)
                .unwrap()
                .items
                .len(),
            1
        );
    }

    /// rust:ownership — a secret fetch cannot reach an item in a foreign vault
    /// and `get_item_by_id` will not resolve the item by id alone.
    #[test]
    fn rust_ownership_rejects_foreign_item_access() {
        let fixture = build_fixture();

        let secret = get_item_secret_impl(
            &fixture.state,
            &fixture.alice_vault.to_string(),
            &fixture.foreign_item.to_string(),
            SECRET_FIELD_PASSWORD,
        );
        assert!(
            secret.is_err(),
            "secret fetch from a foreign vault succeeded"
        );

        let by_id = get_item_by_id_impl(&fixture.state, &fixture.foreign_item.to_string());
        assert!(by_id.is_err(), "foreign item resolved by id alone");
    }

    /// rust:copy-item-secret — the copy command proves ownership and unlock
    /// through the same path as reveal, and every failure is generic.
    #[test]
    fn rust_copy_item_secret_enforces_ownership_and_hides_failures() {
        let fixture = build_fixture();

        let mut copied: Option<String> = None;
        copy_item_secret_with(
            &fixture.state,
            &fixture.bob_vault.to_string(),
            &fixture.bob_item.to_string(),
            SECRET_FIELD_PASSWORD,
            |value| {
                copied = Some(value.to_string());
                Ok(())
            },
        )
        .unwrap();
        assert_eq!(copied.as_deref(), Some("bob-secret"));

        let assert_generic = |error: VaultError| {
            let wire = serde_json::to_string(&ApiError::from(error)).expect("serializes");
            assert_eq!(wire, r#"{"code":"internal.unexpected","params":{}}"#);
            for leaked in [
                "alice-secret",
                "card_number",
                "implementation detail",
                "password",
            ] {
                assert!(
                    !wire.contains(leaked),
                    "generic error leaked {leaked}: {wire}"
                );
            }
        };

        // A foreign vault is rejected even though it is unlocked in RAM.
        let foreign = copy_item_secret_with(
            &fixture.state,
            &fixture.alice_vault.to_string(),
            &fixture.foreign_item.to_string(),
            SECRET_FIELD_PASSWORD,
            |_| panic!("a foreign secret must never reach the clipboard writer"),
        )
        .unwrap_err();
        assert!(matches!(foreign, VaultError::Internal));
        assert_generic(foreign);

        // A field key that is illegal for the kind is also generic.
        let invalid_field = copy_item_secret_with(
            &fixture.state,
            &fixture.bob_vault.to_string(),
            &fixture.bob_item.to_string(),
            "card_number",
            |_| panic!("an invalid field must never reach the clipboard writer"),
        )
        .unwrap_err();
        assert!(matches!(invalid_field, VaultError::Internal));
        assert_generic(invalid_field);

        // A clipboard write failure is indistinguishable from any other.
        let write_failure = copy_item_secret_with(
            &fixture.state,
            &fixture.bob_vault.to_string(),
            &fixture.bob_item.to_string(),
            SECRET_FIELD_PASSWORD,
            |_| Err("clipboard implementation detail".into()),
        )
        .unwrap_err();
        assert!(matches!(write_failure, VaultError::Internal));
        assert_generic(write_failure);
    }

    /// rust:copy-item-secret — logout and any other session teardown drop the
    /// tracked clipboard secret, and the post-teardown copy path is refused.
    #[test]
    fn rust_copy_item_secret_session_teardown_clears_tracked_value() {
        let mut fixture = build_fixture();

        clipboard::track_for_test("copied-secret");
        assert!(clipboard::is_tracking_for_test());

        logout_impl(&mut fixture.state);
        assert!(
            !clipboard::is_tracking_for_test(),
            "logout left a clipboard secret tracked"
        );

        clipboard::track_for_test("copied-secret");
        fixture.state.end_session();
        assert!(
            !clipboard::is_tracking_for_test(),
            "a session teardown left a clipboard secret tracked"
        );

        let after = copy_item_secret_with(
            &fixture.state,
            &fixture.bob_vault.to_string(),
            &fixture.bob_item.to_string(),
            SECRET_FIELD_PASSWORD,
            |_| panic!("a logged-out copy must not reach the clipboard writer"),
        );
        assert!(after.is_err(), "a secret was copyable after logout");
    }

    /// rust:ownership — list and bulk reads are scoped to the active User.
    #[test]
    fn rust_ownership_scopes_list_and_bulk_reads() {
        let fixture = build_fixture();

        let ids = list_vault_ids_impl(&fixture.state).unwrap();
        assert_eq!(ids, vec![fixture.bob_vault.to_string()]);

        let unlocked = get_unlocked_vaults_impl(&fixture.state).unwrap();
        assert_eq!(unlocked.len(), 1);
        assert_eq!(unlocked[0].id, fixture.bob_vault);

        let all = get_all_items_impl(&fixture.state, ItemFilter::default()).unwrap();
        assert!(
            all.iter()
                .all(|item| item.vault_id() != fixture.alice_vault),
            "bulk read leaked a foreign vault item"
        );

        let filtered = get_all_items_impl(
            &fixture.state,
            ItemFilter {
                vault_id: Some(fixture.alice_vault),
                ..ItemFilter::default()
            },
        );
        assert!(
            filtered.is_err(),
            "bulk read accepted a foreign vault filter"
        );
    }

    /// rust:profile-switch-lock — logging in as another User ends Bob's
    /// session first: every prior vault locks, Bob's cached credentials are
    /// replaced, and only Alice's vaults are unlocked. Registering Carol does
    /// the same to Alice.
    #[test]
    fn rust_profile_switch_lock_ends_prior_sessions() {
        let mut fixture = build_fixture();
        let bob_key = fixture
            .state
            .secret_key
            .clone()
            .expect("fixture cached Bob's key");
        assert!(fixture
            .state
            .vault_manager
            .get_vault(fixture.bob_vault)
            .is_ok());
        assert!(fixture
            .state
            .vault_manager
            .get_vault(fixture.alice_vault)
            .is_ok());

        let alice_vaults = login_user_impl(
            &mut fixture.state,
            &fixture.alice_id.to_string(),
            ALICE_PW.into(),
        )
        .unwrap();

        // Bob's session ended: his vault is no longer decrypted in RAM.
        assert!(
            matches!(
                fixture.state.vault_manager.get_vault(fixture.bob_vault),
                Err(VaultError::VaultLocked)
            ),
            "Bob's vault stayed unlocked after Alice logged in"
        );
        let unlocked = get_unlocked_vaults_impl(&fixture.state).unwrap();
        assert_eq!(unlocked.len(), 1);
        assert_eq!(unlocked[0].id, fixture.alice_vault);
        let all = get_all_items_impl(&fixture.state, ItemFilter::default()).unwrap();
        assert!(
            all.iter().all(|item| item.vault_id() != fixture.bob_vault),
            "bulk read leaked Bob's vault after the switch"
        );

        // Credentials were replaced, not merely shadowed.
        assert_eq!(fixture.state.master_password.as_deref(), Some(ALICE_PW));
        assert_ne!(fixture.state.secret_key.as_ref(), Some(&bob_key));
        assert_eq!(
            fixture.state.user_manager.active_user_id,
            Some(fixture.alice_id)
        );
        assert!(fixture.state.session.check(SessionNow::now()).is_ok());
        assert_eq!(alice_vaults.len(), 1);

        // Registering Carol must also end Alice's session.
        let carol_vaults =
            register_user_impl(&mut fixture.state, "Carol".into(), CAROL_PW.into()).unwrap();
        assert!(
            matches!(
                fixture.state.vault_manager.get_vault(fixture.alice_vault),
                Err(VaultError::VaultLocked)
            ),
            "Alice's vault stayed unlocked after Carol registered"
        );
        let carol_id = fixture
            .state
            .user_manager
            .active_user_id
            .expect("Carol is active");
        let carol = fixture.state.user_manager.get_user(&carol_id).unwrap();
        assert_eq!(carol_vaults.len(), 1);
        assert!(carol_vaults.iter().all(|v| carol.vault_ids.contains(&v.id)));
        assert_eq!(fixture.state.master_password.as_deref(), Some(CAROL_PW));
        assert_eq!(get_unlocked_vaults_impl(&fixture.state).unwrap().len(), 1);
    }

    /// rust:profile-switch-lock — the shared teardown clears the cached
    /// master password, secret key, active User and every unlocked vault.
    /// `zeroize` erases the bytes before the containers drop; this pins the
    /// observable state transition.
    #[test]
    fn rust_profile_switch_zeroizes_prior_credentials() {
        let mut fixture = build_fixture();
        assert!(fixture.state.master_password.is_some());
        assert!(fixture.state.secret_key.is_some());

        fixture.state.end_session();

        assert!(fixture.state.master_password.is_none());
        assert!(fixture.state.secret_key.is_none());
        assert!(fixture.state.user_manager.active_user_id.is_none());
        assert!(fixture.state.vault_manager.get_unlocked_vaults().is_empty());
        assert!(matches!(
            fixture.state.session.check(SessionNow::now()),
            Err(SessionError::NotActive)
        ));
    }

    /// rust:session-termination — a secret is readable while the session is
    /// live and rejected immediately after the full teardown.
    #[test]
    fn rust_session_termination_rejects_after_logout() {
        let mut fixture = build_fixture();

        let before = get_item_secret_impl(
            &fixture.state,
            &fixture.bob_vault.to_string(),
            &fixture.bob_item.to_string(),
            SECRET_FIELD_PASSWORD,
        )
        .unwrap();
        assert_eq!(before.as_deref(), Some("bob-secret"));

        // Exercise the real logout path, not the teardown helper.
        logout_impl(&mut fixture.state);

        let after = get_item_secret_impl(
            &fixture.state,
            &fixture.bob_vault.to_string(),
            &fixture.bob_item.to_string(),
            SECRET_FIELD_PASSWORD,
        );
        assert!(after.is_err(), "a secret was readable after logout");
        assert!(matches!(
            fixture.state.session.check(SessionNow::now()),
            Err(SessionError::NotActive)
        ));
    }

    /// rust:session-termination — past the idle deadline the command boundary
    /// rejects the next call and tears the vaults and credentials down.
    #[test]
    fn rust_session_termination_rejects_after_idle_expiry() {
        let mut fixture = build_fixture();
        fixture
            .state
            .session
            .age(IDLE_TIMEOUT, IDLE_TIMEOUT + Duration::from_secs(1));

        assert!(matches!(
            fixture.state.require_session().unwrap_err(),
            VaultError::SessionExpired
        ));
        assert!(fixture.state.master_password.is_none());
        assert!(fixture.state.secret_key.is_none());
        assert!(fixture.state.user_manager.active_user_id.is_none());
        assert!(fixture.state.vault_manager.get_unlocked_vaults().is_empty());

        let secret = get_item_secret_impl(
            &fixture.state,
            &fixture.bob_vault.to_string(),
            &fixture.bob_item.to_string(),
            SECRET_FIELD_PASSWORD,
        );
        assert!(secret.is_err(), "a secret survived the idle timeout");
    }

    /// rust:session-termination — the absolute lifetime rejects even a
    /// session whose idle clock is fresh.
    #[test]
    fn rust_session_termination_rejects_after_absolute_expiry() {
        let mut fixture = build_fixture();
        fixture.state.session.age(
            ABSOLUTE_LIFETIME + Duration::from_secs(1),
            Duration::from_secs(1),
        );

        assert!(matches!(
            fixture.state.require_session().unwrap_err(),
            VaultError::SessionExpired
        ));
        assert!(fixture.state.user_manager.active_user_id.is_none());

        let secret = get_item_secret_impl(
            &fixture.state,
            &fixture.bob_vault.to_string(),
            &fixture.bob_item.to_string(),
            SECRET_FIELD_PASSWORD,
        );
        assert!(secret.is_err(), "a secret survived the absolute lifetime");
    }

    /// rust:session-termination — the background monitor tears an aged session
    /// down even though no command or renderer heartbeat arrives. A fresh
    /// session is left alone.
    #[test]
    fn rust_session_monitor_expires_without_a_command() {
        let mut fixture = build_fixture();

        fixture.state.expire_if_due();
        assert!(
            fixture
                .state
                .vault_manager
                .get_vault(fixture.bob_vault)
                .is_ok(),
            "the monitor expired a fresh session"
        );

        fixture
            .state
            .session
            .age(IDLE_TIMEOUT, IDLE_TIMEOUT + Duration::from_secs(1));
        fixture.state.expire_if_due();

        assert!(fixture.state.master_password.is_none());
        assert!(fixture.state.secret_key.is_none());
        assert!(fixture.state.user_manager.active_user_id.is_none());
        assert!(fixture.state.vault_manager.get_unlocked_vaults().is_empty());
        assert!(matches!(
            fixture.state.session.check(SessionNow::now()),
            Err(SessionError::NotActive)
        ));
    }

    /// rust:session-termination — after expiry, repeated checks cannot revive
    /// the session; only a fresh login starts a new one.
    #[test]
    fn rust_session_expired_cannot_be_refreshed() {
        let mut fixture = build_fixture();
        fixture
            .state
            .session
            .age(IDLE_TIMEOUT, IDLE_TIMEOUT + Duration::from_secs(1));

        assert!(fixture.state.require_session().is_err());
        assert!(fixture.state.require_session().is_err());
        assert!(fixture.state.session.activity(SessionNow::now()).is_err());

        // Only a fresh login starts a usable session.
        login_user_impl(
            &mut fixture.state,
            &fixture.bob_id.to_string(),
            BOB_PW.into(),
        )
        .unwrap();
        assert!(fixture.state.require_session().is_ok());
    }

    /// F-30 — `get_user_by_id` reads the requested profile, not the active one.
    #[test]
    fn get_user_by_id_returns_the_requested_profile() {
        let fixture = build_fixture();

        let alice = get_user_by_id_impl(&fixture.state, &fixture.alice_id.to_string()).unwrap();
        assert_eq!(alice.id, fixture.alice_id);
        assert_eq!(alice.name, "Alice");

        let active = get_user_impl(&fixture.state).unwrap();
        assert_eq!(active.id, fixture.bob_id);
        assert_eq!(active.name, "Bob");

        assert!(
            get_user_by_id_impl(&fixture.state, &Uuid::new_v4().to_string()).is_err(),
            "an unknown profile id resolved"
        );
    }

    /// F-14 — deleting a foreign vault is refused before any file is touched.
    #[test]
    fn delete_vault_rejects_foreign_vault_and_leaves_the_file() {
        let mut fixture = build_fixture();

        let result = delete_vault_impl(
            &mut fixture.state,
            &fixture.alice_vault.to_string(),
            ALICE_PW,
        );
        assert!(result.is_err());
        assert!(live_vault_path(&fixture.dir, fixture.alice_vault).exists());
        assert!(!tombstone_path(&fixture.dir, fixture.alice_vault).exists());
    }

    /// F-14 — deletion needs a fresh master password, renames the file to
    /// `<id>.vault.deleted`, records the removal against the active User, and
    /// never caches the supplied password.
    #[test]
    fn delete_vault_reauthenticates_then_renames_to_tombstone() {
        let mut fixture = build_fixture();
        let live = live_vault_path(&fixture.dir, fixture.bob_vault);
        let tombstone = tombstone_path(&fixture.dir, fixture.bob_vault);
        assert!(live.exists());

        let cached_password = fixture.state.master_password.clone();
        let active_user = fixture.state.user_manager.active_user_id;
        let active_path = fixture.state.user_manager.active_path_snapshot().cloned();

        let wrong = delete_vault_impl(
            &mut fixture.state,
            &fixture.bob_vault.to_string(),
            "not-bob-pw",
        );
        assert!(wrong.is_err(), "wrong master password accepted");
        assert!(live.exists(), "file moved despite failed re-authentication");
        assert!(!tombstone.exists());
        assert_eq!(
            fixture.state.master_password, cached_password,
            "the supplied password was cached in application state"
        );
        assert_eq!(
            fixture.state.user_manager.active_user_id, active_user,
            "failed re-auth changed the active User"
        );
        assert_eq!(
            fixture.state.user_manager.active_path_snapshot().cloned(),
            active_path,
            "failed re-auth changed the active profile path"
        );

        let correct = delete_vault_impl(&mut fixture.state, &fixture.bob_vault.to_string(), BOB_PW);
        assert!(
            correct.is_ok(),
            "correct master password refused: {correct:?}"
        );
        assert!(!live.exists(), "live vault file was not moved");
        assert!(tombstone.exists(), "tombstone was not written");
        assert_eq!(
            fixture.state.user_manager.active_user_id, active_user,
            "successful re-auth changed the active User"
        );
        assert_eq!(
            fixture.state.user_manager.active_path_snapshot().cloned(),
            active_path,
            "successful re-auth changed the active profile path"
        );

        let bob_id = fixture.state.user_manager.active_user_id.unwrap();
        let bob = fixture.state.user_manager.get_user(&bob_id).unwrap();
        assert!(
            !bob.vault_ids.contains(&fixture.bob_vault),
            "deletion was not recorded against the active User"
        );
    }

    /// rust:uuid-traversal - a non-UUID id is rejected at the command
    /// boundary before any manager or filesystem call. The rejection is coded
    /// and generic: the UUID parser's character/offset detail does not cross
    /// IPC (F-29).
    #[test]
    fn rust_uuid_traversal_rejects_non_uuid_ids() {
        let mut fixture = build_fixture();

        let parse_failure = get_vault_by_id_impl(&fixture.state, "../x").unwrap_err();
        assert!(
            matches!(
                &parse_failure,
                VaultError::InvalidId { argument } if argument == "vault_id"
            ),
            "the id rejection has the wrong shape: {parse_failure:?}"
        );
        let wire = serde_json::to_value(ApiError::from(parse_failure)).expect("serializes");
        assert_eq!(
            wire,
            serde_json::json!({
                "code": "request.invalid_id",
                "params": { "argument": "vault_id" }
            })
        );
        let wire_text = wire.to_string();
        assert!(
            !wire_text.contains("invalid character") && !wire_text.contains("found"),
            "the UUID parser detail crossed IPC: {wire_text}"
        );

        assert!(get_item_by_id_impl(&fixture.state, "..%2f").is_err());
        assert!(delete_vault_impl(&mut fixture.state, "../../x", BOB_PW).is_err());
        assert!(!fixture
            .dir
            .join("vaults")
            .read_dir()
            .unwrap()
            .any(|entry| entry.unwrap().file_name() == "x"));
    }

    /// rust:password-policy - a short or guessable registration is rejected
    /// before the teardown, so no profile is created and the current User
    /// stays logged in with the same credentials.
    #[test]
    fn rust_password_policy_weak_registration_keeps_the_current_session() {
        let mut fixture = build_fixture();
        let before = fixture.state.user_manager.get_users().unwrap().len();
        let active_before = fixture.state.user_manager.active_user_id;
        let password_before = fixture.state.master_password.clone();

        let short = register_user_impl(&mut fixture.state, "Weak".into(), "short7!".into());
        let error = short.expect_err("a seven-character password was accepted");
        assert!(
            matches!(
                error,
                VaultError::Validation(crate::ValidationError::PasswordTooShort { min: 12 })
            ),
            "unexpected error: {error:?}"
        );

        let common =
            register_user_impl(&mut fixture.state, "Weak".into(), "lockrlockrlockr".into());
        assert!(
            common.is_err(),
            "a product-name password was accepted at registration"
        );

        assert_eq!(
            fixture.state.user_manager.get_users().unwrap().len(),
            before,
            "a rejected registration created a profile"
        );
        assert_eq!(
            fixture.state.user_manager.active_user_id, active_before,
            "a rejected registration ended the current session"
        );
        assert_eq!(
            fixture.state.master_password, password_before,
            "a rejected registration cleared the cached credentials"
        );
        assert!(
            fixture.state.require_session().is_ok(),
            "a rejected registration ended the session clock"
        );
        assert!(
            fixture
                .state
                .vault_manager
                .get_vault(fixture.bob_vault)
                .is_ok(),
            "a rejected registration locked the current User's vault"
        );
    }

    /// rust:command-bounds - an oversize profile name is rejected before the
    /// teardown, so an invalid registration leaves the current session intact.
    #[test]
    fn rust_command_bounds_oversize_registration_keeps_the_current_session() {
        let mut fixture = build_fixture();
        let before = fixture.state.user_manager.get_users().unwrap().len();
        let active_before = fixture.state.user_manager.active_user_id;
        let password_before = fixture.state.master_password.clone();

        let result = register_user_impl(
            &mut fixture.state,
            "a".repeat(crate::validation::MAX_PROFILE_NAME_LENGTH + 1),
            CAROL_PW.into(),
        );
        assert!(
            result.is_err(),
            "rust:command-bounds: an oversize profile name was accepted at registration"
        );

        assert_eq!(
            fixture.state.user_manager.get_users().unwrap().len(),
            before,
            "rust:command-bounds: a rejected registration created a profile"
        );
        assert_eq!(
            fixture.state.user_manager.active_user_id, active_before,
            "rust:command-bounds: a rejected registration ended the current session"
        );
        assert_eq!(
            fixture.state.master_password, password_before,
            "rust:command-bounds: a rejected registration cleared the cached credentials"
        );
        assert!(
            fixture.state.require_session().is_ok(),
            "rust:command-bounds: a rejected registration ended the session clock"
        );
        assert!(
            fixture
                .state
                .vault_manager
                .get_vault(fixture.bob_vault)
                .is_ok(),
            "rust:command-bounds: a rejected registration locked the current user's vault"
        );
    }

    /// rust:password-policy - a strong registration still creates the profile
    /// and starts the session.
    #[test]
    fn rust_password_policy_accepts_a_strong_registration() {
        let mut fixture = build_fixture();
        let before = fixture.state.user_manager.get_users().unwrap().len();

        let vaults = register_user_impl(&mut fixture.state, "Carol".into(), CAROL_PW.into())
            .expect("a strong registration was rejected");

        assert_eq!(
            fixture.state.user_manager.get_users().unwrap().len(),
            before + 1
        );
        assert_eq!(vaults.len(), 1);
        assert!(fixture.state.require_session().is_ok());
    }

    /// rust:login-rate-limit - the fifth consecutive failure locks the
    /// installation, and a locked attempt is rejected before Argon2 even when
    /// the password is correct. The prior session is still torn down by G4's
    /// profile-switch policy.
    #[test]
    fn rust_login_rate_limit_locks_after_the_threshold() {
        let mut fixture = build_fixture();
        let wrong = "Totally-Wrong-Password-1";

        for attempt in 1..crate::login_throttle::MAX_FAILED_ATTEMPTS {
            let error = login_user_impl(
                &mut fixture.state,
                &fixture.bob_id.to_string(),
                wrong.into(),
            )
            .expect_err("a wrong password unlocked the vault");
            assert!(
                matches!(error, VaultError::AuthenticationFailed),
                "attempt {attempt} did not fail with the authentication error: {error:?}"
            );
        }

        let threshold = login_user_impl(
            &mut fixture.state,
            &fixture.bob_id.to_string(),
            wrong.into(),
        )
        .expect_err("the threshold attempt unexpectedly succeeded");
        assert!(
            matches!(threshold, VaultError::Throttled),
            "the fifth failure did not return the throttle error: {threshold:?}"
        );

        let now = crate::login_throttle::now_epoch_secs();
        assert!(fixture.state.login_throttle.status_at(now).locked);

        let locked_even_with_correct = login_user_impl(
            &mut fixture.state,
            &fixture.bob_id.to_string(),
            BOB_PW.into(),
        )
        .expect_err("a locked User logged in");
        assert!(
            matches!(locked_even_with_correct, VaultError::Throttled),
            "a locked attempt did not fail with the throttle error: {locked_even_with_correct:?}"
        );
        assert!(
            fixture.state.master_password.is_none(),
            "the failed profile switch left credentials cached"
        );
    }

    /// rust:login-rate-limit - a successful login clears the counter, so the
    /// next run of failures needs the full threshold again.
    #[test]
    fn rust_login_rate_limit_success_resets_the_counter() {
        let mut fixture = build_fixture();
        let wrong = "Totally-Wrong-Password-1";

        for _ in 0..(crate::login_throttle::MAX_FAILED_ATTEMPTS - 1) {
            let _ = login_user_impl(
                &mut fixture.state,
                &fixture.bob_id.to_string(),
                wrong.into(),
            );
        }

        let vaults = login_user_impl(
            &mut fixture.state,
            &fixture.bob_id.to_string(),
            BOB_PW.into(),
        )
        .expect("the correct password did not unlock the vault");
        assert_eq!(vaults.len(), 1);

        let now = crate::login_throttle::now_epoch_secs();
        assert!(!fixture.state.login_throttle.status_at(now).locked);

        // Four fresh failures stay below the threshold: the counter really
        // was reset rather than merely unlocked.
        for _ in 0..(crate::login_throttle::MAX_FAILED_ATTEMPTS - 1) {
            let _ = login_user_impl(
                &mut fixture.state,
                &fixture.bob_id.to_string(),
                wrong.into(),
            );
        }
        assert!(
            !fixture.state.login_throttle.status_at(now).locked,
            "the failure counter survived a successful login"
        );
    }

    /// rust:login-rate-limit - the counter is installation-wide: failing one
    /// profile locks every other profile too, so switching accounts cannot
    /// reset the counter or reach the verifier.
    #[test]
    fn rust_login_rate_limit_locks_every_profile() {
        let mut fixture = build_fixture();
        let wrong = "Totally-Wrong-Password-1";

        for _ in 0..crate::login_throttle::MAX_FAILED_ATTEMPTS {
            let _ = login_user_impl(
                &mut fixture.state,
                &fixture.bob_id.to_string(),
                wrong.into(),
            );
        }

        let now = crate::login_throttle::now_epoch_secs();
        assert!(
            fixture.state.login_throttle.status_at(now).locked,
            "the failure count did not lock the installation"
        );

        // Alice's correct password is rejected before the verifier.
        let alice = login_user_impl(
            &mut fixture.state,
            &fixture.alice_id.to_string(),
            ALICE_PW.into(),
        )
        .expect_err("another profile logged in while the installation was locked");
        assert!(
            matches!(alice, VaultError::Throttled),
            "the other profile did not receive the throttle error: {alice:?}"
        );
    }

    fn read_log(dir: &PathBuf) -> String {
        std::fs::read_to_string(dir.join(crate::logging::AUTH_LOG_FILE)).unwrap_or_default()
    }

    fn occurrences(haystack: &str, needle: &str) -> usize {
        haystack.matches(needle).count()
    }

    /// rust:auth-logging — a success and a failure each write one record that
    /// names the profile id and carries no password (F-27 / 16.3.1).
    #[test]
    fn rust_auth_logging_records_login_success_and_failure() {
        let mut fixture = build_fixture();

        login_user_impl(
            &mut fixture.state,
            &fixture.alice_id.to_string(),
            ALICE_PW.into(),
        )
        .expect("Alice logs in");

        let log = read_log(&fixture.dir);
        assert!(
            log.contains(&format!("event=login_success user={}", fixture.alice_id)),
            "rust:auth-logging: a successful login was not recorded: {log}"
        );
        assert!(
            !log.contains(ALICE_PW),
            "the master password reached the log"
        );

        let wrong = "Totally-Wrong-Password-7";
        assert!(login_user_impl(
            &mut fixture.state,
            &fixture.alice_id.to_string(),
            wrong.into(),
        )
        .is_err());

        let log = read_log(&fixture.dir);
        assert!(
            log.contains(&format!("event=login_failure user={}", fixture.alice_id)),
            "a failed login was not recorded: {log}"
        );
        assert!(
            !log.contains(wrong),
            "the attempted password reached the log"
        );
    }

    /// rust:auth-logging — five failures record five failures and one lockout
    /// (F-27 / 16.3.1). A later attempt during the lockout records the refusal
    /// without a second fake verification failure.
    #[test]
    fn rust_auth_logging_records_a_lockout() {
        let mut fixture = build_fixture();
        let wrong = "Totally-Wrong-Password-8";

        for _ in 0..crate::login_throttle::MAX_FAILED_ATTEMPTS {
            let _ = login_user_impl(
                &mut fixture.state,
                &fixture.alice_id.to_string(),
                wrong.into(),
            );
        }

        let log = read_log(&fixture.dir);
        assert_eq!(
            occurrences(
                &log,
                &format!("event=login_failure user={}", fixture.alice_id)
            ),
            crate::login_throttle::MAX_FAILED_ATTEMPTS as usize,
            "rust:auth-logging: the five failed verifications were not recorded: {log}"
        );
        assert_eq!(
            occurrences(&log, "event=login_lockout"),
            1,
            "the lockout was not recorded exactly once: {log}"
        );

        // An attempt served by the active lockout is refused before the
        // verifier: it records the lockout, not another failed login.
        let _ = login_user_impl(
            &mut fixture.state,
            &fixture.alice_id.to_string(),
            wrong.into(),
        );
        let log = read_log(&fixture.dir);
        assert_eq!(
            occurrences(&log, "event=login_lockout"),
            2,
            "a refused attempt during the lockout was not recorded: {log}"
        );
        assert_eq!(
            occurrences(
                &log,
                &format!("event=login_failure user={}", fixture.alice_id)
            ),
            crate::login_throttle::MAX_FAILED_ATTEMPTS as usize,
            "a refused attempt was recorded as a verifier failure: {log}"
        );
    }

    /// rust:auth-logging — a foreign vault read or item access records a
    /// denial with the user and vault ids, and no secret (F-27 / 16.3.2).
    #[test]
    fn rust_auth_logging_records_authorization_denials() {
        let fixture = build_fixture();

        assert!(get_vault_by_id_impl(&fixture.state, &fixture.alice_vault.to_string()).is_err());
        assert!(get_item_by_id_impl(&fixture.state, &fixture.foreign_item.to_string()).is_err());

        let log = read_log(&fixture.dir);
        assert_eq!(
            occurrences(
                &log,
                &format!(
                    "event=denied user={} vault={}",
                    fixture.bob_id, fixture.alice_vault
                )
            ),
            2,
            "rust:auth-logging: ownership denials were not recorded with both ids: {log}"
        );
        assert!(
            !log.contains("alice-secret"),
            "a denied secret reached the log"
        );
    }

    /// rust:auth-logging — an unexpected error class crosses the authenticated
    /// command boundary as a class, never as its detail, and an expected
    /// validation failure is not an "unexpected error" (F-27 / 16.3.4).
    #[test]
    fn rust_auth_logging_records_unexpected_error_classes() {
        let mut fixture = build_fixture();

        let io_failure: Result<(), VaultError> = with_session(&mut fixture.state, |_| {
            Err(VaultError::Io(std::io::Error::other("disk detail")))
        });
        assert!(io_failure.is_err());

        let log = read_log(&fixture.dir);
        assert_eq!(
            occurrences(&log, "event=error class=storage.io_failed"),
            1,
            "rust:auth-logging: an I/O failure was not recorded as an error class: {log}"
        );
        assert!(
            !log.contains("disk detail"),
            "the io detail crossed into the log: {log}"
        );

        let validation: Result<(), VaultError> = with_session(&mut fixture.state, |_| {
            Err(VaultError::Validation(
                crate::ValidationError::TextTooLong {
                    field: "field".into(),
                    max: 1,
                },
            ))
        });
        assert!(validation.is_err());
        assert_eq!(
            occurrences(&read_log(&fixture.dir), "event=error"),
            1,
            "an expected validation failure was logged as an unexpected error"
        );
    }

    /// rust:auth-logging — the pre-login profile picker skips a corrupt profile
    /// and records the class without the file name or parser detail (F-27 /
    /// 16.3.4).
    #[test]
    fn rust_auth_logging_records_a_corrupt_profile_class() {
        let fixture = build_fixture();
        std::fs::write(fixture.dir.join("corrupt.json"), "{ not json")
            .expect("write a corrupt profile");

        let users = get_users_impl(&fixture.state).expect("the picker still loads");
        assert_eq!(users.len(), 2, "the readable profiles were not returned");

        let log = read_log(&fixture.dir);
        assert!(
            log.contains("event=error class=profile_parse"),
            "rust:auth-logging: a corrupt profile was not recorded as a class: {log}"
        );
        assert!(
            !log.contains("corrupt.json"),
            "the profile path reached the log: {log}"
        );
    }

    /// rust:auth-logging — an unwritable log never changes an authentication
    /// outcome: failures still fail closed and the correct password still
    /// succeeds (F-27; fail open on logging, fail closed on auth).
    #[test]
    fn rust_auth_logging_failure_does_not_block_authentication() {
        let mut fixture = build_fixture();

        // Make the sink unwritable: the log's parent path is a regular file.
        let blocked = fixture.dir.join("not-a-directory");
        std::fs::write(&blocked, "x").expect("create the blocker");
        fixture.state.security_log = SecurityLog::new(blocked.join("nested"));

        let wrong = login_user_impl(
            &mut fixture.state,
            &fixture.alice_id.to_string(),
            "Totally-Wrong-Password-9".into(),
        )
        .expect_err("a wrong password was accepted");
        assert!(
            matches!(wrong, VaultError::AuthenticationFailed),
            "the auth failure changed shape: {wrong:?}"
        );

        let right = login_user_impl(
            &mut fixture.state,
            &fixture.alice_id.to_string(),
            ALICE_PW.into(),
        );
        assert!(
            right.is_ok(),
            "rust:auth-logging: an unwritable log blocked a successful login: {right:?}"
        );
    }
}
