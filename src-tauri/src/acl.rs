//! The ownership ACL: which vaults the active user may touch.
//!
//! The profile's `vault_ids` is the sole source of ownership. Vault-scoped
//! commands consult this module before reaching the `VaultManager`; the
//! manager only scopes reads to the authorised set it is handed, so ownership
//! is decided in one place.
//!
//! Every check records session activity, because a command that names a vault
//! is user activity for the idle timeout.

use crate::session::Session;
use crate::user_manager::UserManager;
use crate::{ItemFilter, VaultError, VaultId};

/// Ownership decisions for the active session.
pub struct Acl<'a> {
    user_manager: &'a UserManager,
    session: &'a Session,
}

impl<'a> Acl<'a> {
    pub fn new(user_manager: &'a UserManager, session: &'a Session) -> Self {
        Self {
            user_manager,
            session,
        }
    }

    /// The vault ids the active user owns, from the profile's `vault_ids`.
    pub fn owned_vault_ids(&self) -> Result<Vec<VaultId>, VaultError> {
        self.session.touch();
        Ok(self.user_manager.active_user()?.vault_ids)
    }

    /// Reject a vault the active user does not own.
    pub fn require_owned(&self, vault_id: VaultId) -> Result<(), VaultError> {
        self.session.touch();

        if self.user_manager.owns_vault(vault_id)? {
            Ok(())
        } else {
            self.user_manager.log_denied(&vault_id);
            Err(VaultError::Unauthorised)
        }
    }

    /// Reject an item filter that names a vault outside the ACL, then return
    /// the vaults an authorised scan may visit.
    pub fn scoped_vault_ids(&self, filter: &ItemFilter) -> Result<Vec<VaultId>, VaultError> {
        let owned = self.owned_vault_ids()?;

        if let Some(vault_id) = filter.vault_id {
            if !owned.contains(&vault_id) {
                self.user_manager.log_denied(&vault_id);
                return Err(VaultError::Unauthorised);
            }
        }

        Ok(owned)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use uuid::Uuid;

    const MASTER_PW: &str = "CorrectHorseBattery";

    fn setup() -> (UserManager, Session, PathBuf) {
        let temp_dir = std::env::temp_dir().join(format!("acl_test_{}", Uuid::new_v4()));
        let _ = std::fs::remove_dir_all(&temp_dir);
        std::fs::create_dir_all(&temp_dir).unwrap();

        let mut user_manager = UserManager::new(temp_dir.clone()).unwrap();
        user_manager
            .register("Alice".to_string(), MASTER_PW)
            .unwrap();

        let session = Session::new();
        session.start();

        (user_manager, session, temp_dir)
    }

    #[test]
    fn test_require_owned_accepts_a_vault_in_the_profile_acl() {
        let (user_manager, session, temp_dir) = setup();
        let vault_id = Uuid::new_v4();
        user_manager.add_vault_to_user(vault_id).unwrap();
        let acl = Acl::new(&user_manager, &session);

        acl.require_owned(vault_id).unwrap();

        std::fs::remove_dir_all(temp_dir).ok();
    }

    #[test]
    fn test_require_owned_rejects_and_logs_an_unowned_vault() {
        let (user_manager, session, temp_dir) = setup();
        let foreign = Uuid::new_v4();
        let acl = Acl::new(&user_manager, &session);

        let result = acl.require_owned(foreign);

        assert!(
            matches!(result, Err(VaultError::Unauthorised)),
            "got {result:?}"
        );

        // rust:auth-logging — the denial is recorded with ids only.
        let log = std::fs::read_to_string(temp_dir.join("auth.log")).unwrap();
        assert!(log.contains("denied user="), "got: {log}");
        assert!(log.contains(&format!("vault={foreign}")), "got: {log}");

        std::fs::remove_dir_all(temp_dir).ok();
    }

    #[test]
    fn test_require_owned_needs_an_active_user() {
        let (mut user_manager, session, temp_dir) = setup();
        user_manager.clear_active_user();
        let acl = Acl::new(&user_manager, &session);

        let result = acl.require_owned(Uuid::new_v4());

        assert!(
            matches!(result, Err(VaultError::UserNotFound(_))),
            "got {result:?}"
        );

        std::fs::remove_dir_all(temp_dir).ok();
    }

    #[test]
    fn test_scoped_vault_ids_rejects_an_unowned_filter() {
        let (user_manager, session, temp_dir) = setup();
        let foreign = Uuid::new_v4();
        let acl = Acl::new(&user_manager, &session);

        let result = acl.scoped_vault_ids(&ItemFilter {
            vault_id: Some(foreign),
            ..ItemFilter::default()
        });

        assert!(
            matches!(result, Err(VaultError::Unauthorised)),
            "got {result:?}"
        );

        std::fs::remove_dir_all(temp_dir).ok();
    }
}
