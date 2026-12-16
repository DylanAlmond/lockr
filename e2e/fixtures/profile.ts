/**
 * Deterministic first-run profile for the native E2E suite (#151).
 *
 * Every spec gets a throwaway app data directory, so fixed values are safe and
 * make a failure reproducible. The passphrase is the one the Rust password
 * policy tests assert is accepted (`src-tauri/src/password_policy.rs`): 26
 * characters, zxcvbn score >= 3, and it contains neither the profile name nor
 * `lockr` / `master password`.
 */
export const PROFILE_NAME = 'E2E Profile';
export const MASTER_PASSWORD = 'Marmalade-Quartz-Falcon-91';

/** The vault `register_user` creates for a new profile. */
export const PERSONAL_VAULT = 'Personal';
