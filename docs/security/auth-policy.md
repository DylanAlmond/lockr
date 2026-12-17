# Authentication and session policy

Decision record for [#106](https://github.com/DylanAlmond/lockr/issues/106), part of the staged
remediation of [#101](https://github.com/DylanAlmond/lockr/issues/101). Extended by G5
([#107](https://github.com/DylanAlmond/lockr/issues/107), `cb5cec2`) with the enforced
master-password policy and login throttle.

This is the written policy behind findings F-18, F-19 and F-20. It states what Lockr does **now**
and, where a control is deliberately deferred, which group owns it. It is not a claim that a
deferred control exists.

## 1. What a session is

A **session** is the bounded period from a successful login or registration until the active User's
vaults lock. Exactly one User is active at a time; all of that User's vaults are unlocked at login
and share the session. A previous User's session is ended before a new one starts. Locking a single
vault ends that vault's access but does not end the session; logout, a profile switch or expiry ends
the session.

The session clock lives in the Rust core (`src-tauri/src/session.rs`), and a background monitor in
`lib.rs` wakes every 5 seconds to expire it without waiting for a command. The renderer is
untrusted: it can report activity that resets the **idle** deadline through `touch_session`, but it
cannot move the **absolute** deadline, and it cannot start a session without the master password.
Only a fresh login starts a new session.

## 2. Master password rules

| Rule | Current state |
|---|---|
| The exact password string is used for the KDF | Enforced — no trimming or case folding (`rust:password-verbatim`) |
| Passwords are entered in `type=password` inputs | Enforced (`static:source-password-inputs`) |
| No forced periodic rotation | Enforced (`rust:no-rotation`) |
| Minimum length / strength floor at registration | **Enforced** - at least 12 characters, a zxcvbn score of 3 (of 4) and a direct context check; the Rust core is the enforcement point (F-18, `rust:password-policy`) |
| Login throttling / attempt backoff | **Enforced** - installation-wide failure counter with exponential lockout, persisted across restart (F-15, `rust:login-rate-limit`) |
| Breached-password lookup | Standing deviation — needs a network call, which contradicts the local-first premise (`security-level.md` §4) |
| MFA / second factor | Standing deviation — the secret key is encrypted under the master password, not independent possession (`security-level.md` §4.2) |

G5 ([#107](https://github.com/DylanAlmond/lockr/issues/107), `cb5cec2`, review follow-ups `0417228`, `7d75c15` and `61709d4`)
sets the concrete thresholds and the throttling design. Both controls are enforced in the Rust core;
the renderer hint and meter are advisory.

The master password and decrypted 32-byte secret key are cached in `ManagerState` so that additional
vaults can be unlocked without re-entry. They are never written to disk, never cross IPC, and are
`zeroize`d when the session ends.

### 2.1 Password strength at registration

| Rule | Value |
|---|---|
| Minimum length | **12 characters** (ASVS 6.2.1 requires 8 and recommends 15; 12 is above the minimum, supports multi-word passphrases, and stays practical) |
| Strength floor | **zxcvbn score 3 of 4**, displayed as "Good" |
| Context words passed to zxcvbn | the User's name, `lockr`, `lockr password manager`, `master password` |
| Direct context check | A candidate containing the User's name or a product term is rejected directly, in addition to zxcvbn's penalty |
| Candidate password as a zxcvbn user input | **No** - it is the value being scored, not context |
| Enforcement point | `password_policy::ensure_master_password` in `register_user_impl` and `UserManager::register` |
| UI | `RegisterView` renders the backend rule identifiers, thresholds and strength floor through localized descriptors with per-rule met indicators and the same strength labels as vault-entry passwords; it hides the rules until the evaluation loads. `check_master_password` is a pre-auth, advisory command that carries no prose |
| Failure behaviour | The core returns a structured `validation.password_*` error code naming the failed rule and no part of the password. Validation runs **before** `end_session()`, so a rejected registration leaves the current User logged in. The UI shows a rule-specific localized message only for a policy rejection; arbitrary Io/serde failures stay generic |

`get_password_strength` (item editors) is unchanged and still uses no user-input list; the master
password policy is a separate registration gate.

### 2.2 Login throttling

| Rule | Value |
|---|---|
| Threshold | **5 consecutive failures within a 15-minute failure window**, counted across the whole installation |
| Lockout shape | 5 minutes on the first lockout. When the lock is served the consecutive count resets; a fresh set of five is required before the next lock, which doubles to 10 minutes and then the **15-minute cap** |
| Escalation decay | The escalation level resets after **24 hours without a failure**, so a victim is not ratcheted to the cap forever |
| Scope | Installation-wide: a failure against **any** profile counts, and a lockout rejects every profile. Switching accounts cannot reset or bypass the counter |
| Reset | A served lockout and a 15-minute quiet window both reset the consecutive count; a successful login clears the count and the escalation level |
| Persistence | `login-throttle.state` in the app data directory, across restart. It contains only one failure count, the escalation level, the last-failure timestamp and an epoch-second deadline - no profile ids, password, key or vault data. A file from the earlier per-User version is merged into that entry and rewritten in the single-entry form on load, so an active lockout survives the upgrade without keeping profile ids on disk |
| Unlock condition | The wall clock reaches the recorded deadline. A forward clock jump can shorten a lockout and a backward jump can lengthen it; this is a local, non-secret counter, not a boundary against an attacker who already has the filesystem |
| Cheap rejection | The throttle's `attempt` method checks the lock and calls the verifier only when allowed. A test passes a counting verifier for a locked installation and asserts zero calls, which is the direct "rejected before Argon2" evidence |
| Session effect | A login attempt still ends the prior session first (G4): a profile switch that does not succeed must not leave the previous User unlocked. A throttled attempt is no exception |
| Renderer | `LoginView` shows one pre-submit countdown template that drives both the label and the button, disables submit while locked, and clears the failure when the route returns to the user list. The picker shows the same installation-wide countdown because the lock covers every profile. The live text is derived from the ticking remaining seconds and localized by the renderer; the wire payload carries only `locked` and `retryAfterSecs`, no prose. The core re-checks the deadline on every attempt |
| Malicious lockout | The lockout is temporary, capped at 15 minutes and installation-wide, and destroys no data. It cannot be used to corrupt or delete a vault, though it does temporarily block every profile |
| Logging | Authentication outcomes, lockouts and authorisation denials are recorded in the local `auth.log` with profile/vault ids only (`logging-policy.md`). Writing is fail-open, so a broken log never changes the authentication decision |

The counter file is not a security boundary. A local attacker who can delete or rewrite it already
has the encrypted vault and can attack it offline; the throttle raises the cost of the interactive,
renderer-driven guessing path that F-15 describes. The same attacker can also delete the state to
clear a lockout (fail-open). The control therefore defends the interactive login path, not a
determined local denial-of-service; its lockout is bounded and never destructive.

Registration and `check_master_password` are not throttled. Row 2.4.1 is partial for that reason;
the login path itself is throttled.

## 3. Lock triggers

| Trigger | Behaviour |
|---|---|
| **Logout** (sidebar, user profile and session menu) | Full teardown: clear a still-tracked clipboard secret, flush the active User's dirty vaults, lock every vault, zeroize the cached password and secret key, clear the active User, end the clock |
| **Switching User** (`login_user`, `register_user`) | The prior session is ended with the same teardown **before** the new credentials are adopted (F-13). A failed or throttled login leaves no session rather than the previous one; a weak registration is rejected before the teardown and leaves the current session intact (F-18) |
| **Profile deletion** (`delete_user`) | Credentials and vaults are dropped, the session clock ends and the profile file is removed. There is deliberately no flush: the data is being deleted |
| **Idle timeout** | 15 minutes without an authenticated command or reported interaction. The core's 5-second monitor tears the session down without waiting for a command; the renderer's timer calls logout proactively |
| **Absolute lifetime** | 8 hours after login, regardless of activity. The core's monitor tears the session down without waiting for a command |
| **Process exit** | The in-memory map and cached credentials die with the process |
| **OS lock / suspend** | No OS event subscription in G4 — see §6 |

Vault deletion and item operations do not end the session; only the triggers above do. Locking a
single vault (`lock_vault(some_id)`) does not end the session either; logout and expiry lock every
vault and then end it.

Logout also clears the clipboard only if it still holds a secret the core copied and is still
tracking; later user content is left alone. The 30-second compare-and-clear and its limits are in
`secret-lifetime.md` §4–§5, not in this session policy.

## 4. Lifetimes and justification

| Lifetime | Value | Why |
|---|---|---|
| Idle timeout | **15 minutes** | Short enough that an unattended machine does not leave a vault one reveal away for a lunch break or a meeting, long enough that normal reading and editing is not interrupted. It matches the common desktop password-manager default and the 10–15 minute band most reviewers expect for an unattended workstation |
| Absolute lifetime | **8 hours** | One working day. It bounds a session that is kept artificially active by a compromised renderer, scripted input or a stuck key, and forces a fresh master-password entry once per day. It is deliberately not “until logout or exit” |

Both values are exported to the renderer by `get_session_policy` so the UI timer and the core cannot
silently disagree. They are constants in `session.rs`; changing either requires updating this
document and the policy test.

The renderer keeps **no fallback copy**. If `get_session_policy` fails, `useSessionTimeout` does not
arm a UI timer; that is a convenience loss, not a control loss, because the core's monitor still
enforces both deadlines. The monitor interval is 5 seconds, so an expired session is torn down
within that bound even if no command arrives and the renderer is idle or compromised.

## 5. Activity semantics

- **Any authenticated command counts as activity.** That includes reads: `get_item_secret`,
  `get_all_items`, `get_unlocked_vaults`, `list_vault_ids`, `is_vault_dirty` and the strength
  lookups all refresh the idle deadline. A user who is browsing and revealing secrets is clearly
  present, and treating a read as activity avoids locking the UI while it is in use.
- **Real interaction is reported to the core.** The renderer calls `touch_session` on
  `pointerdown`, `keydown`, `wheel` and `touchstart`, throttled to at most once every 30 seconds.
  This keeps the core's idle clock aligned with a user who is reading or scrolling without issuing
  a command, instead of expiring the session behind an active window.
- **Unauthenticated commands do not count.** `get_users`, `get_user_by_id`, `get_password_strength`
  and `get_session_policy` neither need nor start a session.
- **The renderer timer listens to real interaction only** (the four events above). It does not poll
  or heartbeat on a timer, precisely so that an idle app is not kept alive by its own background
  work.
- **A renderer heartbeat cannot revive an expired session.** The core checks the deadlines before
  recording activity. Once the idle or absolute deadline has passed the clock moves to `Expired`,
  the session is torn down, and repeated calls keep returning `session expired`. Only a fresh login
  starts a new session.
- **Expiry does not wait for a command.** A background thread in `lib.rs` locks the shared state and
  calls `expire_if_due()` every 5 seconds; a command arriving later finds the session already gone.
  The renderer timer only makes the common case visible and immediate.

The idle timer is an **unattended-machine control, not a security boundary**. A compromised
renderer can dispatch synthetic events or call commands, so it can keep the **idle** clock fresh.
That is why the **absolute lifetime is the hard cap**: it is measured from login and no amount of
activity — renderer or core — moves it. The renderer can reset idle; only a fresh login starts a new
session.

## 6. OS lock and suspend

G4 does **not** subscribe to OS lock, unlock or suspend events; there is no platform event source in
the current dependency set.

**Decision:** session time is measured as `max(monotonic elapsed, wall-clock elapsed)` since the
last checkpoint. This has two consequences:

- a suspend that pauses the platform's monotonic clock still ages the session, because the wall
  clock advanced; and
- a manual wall-clock change backwards cannot extend a session past the elapsed monotonic time,
  because the larger value wins.

On resume, the monitor (within 5 seconds) or the next authenticated command sees the elapsed time and
expires the session; the renderer's overdue idle timer also fires. The residual gap is that a machine
which is locked but **not** suspended and whose renderer is compromised remains live until the
absolute cap — the same limit as any active compromise.

**Revisit when** an OS session-lock event source is added (a Tauri plugin or platform integration),
or if the product adds tray/background behaviour that keeps the process alive without a visible
window. At that point an OS lock should become an explicit “lock now” trigger in addition to the
timers, and this section must be updated with the tested behaviour.

## 7. Expiry behaviour

On expiry — detected by the monitor within 5 seconds or by the next command — the core:

1. flushes the active User's dirty vaults (best effort),
2. locks every vault in the RAM map,
3. `zeroize`s and drops the cached master password and secret key,
4. clears the active User, and
5. exposes the distinct error string `session expired` to the next command.

The renderer treats that error as a routing event: it clears the user record and active item, drops
revealed secret state by leaving the authenticated views, and returns to `/auth`. A renderer that
ignores the error gains nothing: the core has already locked the vaults. The renderer's own idle
timer calls `logout`, so the common case tears down without waiting for the next command.

## 8. What this policy does not claim

- It does not claim the renderer cannot read a secret **during** a live session; that is the
  safe-view and reveal limits in `secret-lifetime.md`, not session policy.
- It does not claim JavaScript strings are erased from renderer memory; only Rust-side key material
  is `zeroize`d.
- It does not claim an OS-level boundary. Login to the OS, screen lock and file permissions are
  assumed (`threat-model.md` AS1–AS5).
- It does not claim a breach-corpus check (standing deviation 6.2.12) or a second factor (standing
  deviation 6.3.3). The registration policy and login throttle are enforced, but they are not an
  offline-attack boundary: an attacker who copies the vault file bypasses both.
- It does not claim a tamper-evident or off-host audit trail. `auth.log` is a local record for the
  User and the assessor; an attacker with app-data write access can edit or delete it
  (`logging-policy.md` §7).
