# ADR-0002: Guarded vault deletion with tombstones

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** DylanAlmond

## Context

A vault is one encrypted file named `<vault_id>.vault`. Before G1, `delete_vault` accepted any
parsed UUID and unlinked that file. It did not check that the vault was in the active User's
`vault_ids`, did not require the vault to be unlocked, and did not ask for the master password.
`list_vault_ids` enumerated every `.vault` file on disk, so a compromised renderer could find and
destroy every User's vault on the machine — finding F-14, the audit's only P0.

Deletion also had no recovery path. The migration backup (`<vault_id>.vault.OLD`, ADR-0001) covers
schema migration only and was explicitly never a deletion backup.

## Decision

### 1. Ownership first

`delete_vault` resolves the active User's `vault_ids` through the single ACL helper in
`UserManager` and refuses an id outside it. The check happens before any file or unlocked-map
operation. `list_vault_ids` now reads the ACL instead of the directory.

### 2. Fresh master-password verification

After the ACL check, the command verifies the supplied master password through
`UserManager::verify_master_password`, which derives and decrypts the User's secret key, checks its
length and zeroizes it. It is verify-only: `active_user_id` and `active_path` are not changed. The
password is used only for this verification: it is never written into `ManagerState`, never cached
for later calls and never logged. Every deletion failure — wrong password, foreign vault, missing
file, I/O error — returns one generic message, so the renderer cannot use deletion as an ownership
or path oracle.

### 3. Rename, never unlink

The encrypted file is renamed in place to `<vault_id>.vault.deleted` (the **vault tombstone**).
Deletion has no unlink step. The rename is atomic on a single filesystem, so a crash leaves either
the live file or the tombstone, never a truncated one.

### 4. Order of operations

1. Parse the id and prove ownership.
2. Verify the master password.
3. Drop the vault from RAM and rename the file to the tombstone.
4. Remove the id from the active User's `vault_ids` and save the profile.

Renaming before recording the ACL removal means a failure at step 4 leaves the profile pointing at
a vault whose file has moved but is not lost. A retry is safe: when the live file is already gone
and the tombstone exists, the move is treated as complete and step 4 is retried. The inverse order
could lose the ACL entry while leaving the file live, which is worse for a later cleanup.

### 5. Tombstone collisions

If a live `<id>.vault` **and** a `<id>.vault.deleted` both exist, deletion is refused. Overwriting
the tombstone would silently destroy the previously deleted copy, and the app has no way to know
which copy the User intended to keep. Refusal is recoverable by hand: the User can move or remove
one of the files, then retry.

If only the tombstone exists, the file has already moved; the command completes the ACL removal
(idempotent retry). If neither exists, the vault is not found.

### 6. No restore UI, `.OLD` untouched

The tombstone is a recovery path, not a product feature: restoring a vault is a manual file rename
back to `<id>.vault`. No renderer command reads or lists tombstones. Deletion never touches the
`.vault.OLD` migration backup, consistent with ADR-0001.

## Rejected alternatives

- **Unlink the file (the pre-G1 behaviour).** It is unrecoverable, platform-dependent in whether it
  can be interrupted, and offers no evidence to the User after a mistaken or malicious deletion.
  This is the alternative F-14 identifies.
- **Overwrite an existing tombstone.** It makes repeated deletion simple but can destroy the only
  remaining copy of an earlier deletion. Refusing is the smallest safe choice.
- **Move to the OS trash/recycle bin.** Availability, naming and retention differ per platform and
  per filesystem, and there is no Tauri API for it in the current capability set. A rename inside
  the app's own directory is testable and uniform.
- **Require the vault to be unlocked instead of re-authenticating.** A compromised renderer has
  access to whatever the session has unlocked, so that would not raise the bar at all. F-14 asks for
  a fresh proof of the master password.
- **Require the master password only in the renderer modal.** The renderer is untrusted (threat
  model R1/R2); the check has to live in the core. The modal is a usability and accidental-deletion
  guard, not the authorisation control.

## Consequences

- Deleted vault files accumulate as encrypted tombstones until the User removes them by hand. They
  are small, encrypted, and no longer listed or exposed by any command.
- Deletion is recoverable but not undoable in the UI; the generic error means a wrong password does
  not reveal whether the vault exists or is owned.
- `delete_vault` now takes a master-password argument, so every caller and the composable signature
  changed with it.
- Tests pin the rename (live path gone, tombstone holds the bytes), the tombstone collision, the
  retry path, the session-neutral re-authentication, the wrong-password refusal and the ACL removal
  (`rust:ownership`, `rust:uuid-traversal` and the in-module F-14 tests).
