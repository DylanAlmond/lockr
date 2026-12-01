//! The operational log (`auth.log`).
//!
//! One append-only file in the app data directory. Lines carry an event name,
//! a user id and (for denials) a vault id — never a password, key, item name,
//! payload or filesystem path. See `docs/security/logging-policy.md`.

use std::io::Write;
use std::path::Path;

fn timestamp() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

/// Append one line, best-effort: a logging failure never blocks the caller.
fn append(dir: &Path, line: &str) {
    let _ = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("auth.log"))
        .and_then(|mut file| file.write_all(line.as_bytes()));
}

/// An authentication or session event for a known user.
pub fn event(dir: &Path, kind: &str, user: &str) {
    append(dir, &format!("{} {kind} user={user}\n", timestamp()));
}

/// A denied authorisation attempt. The vault id is a UUID, not a secret.
pub fn denied(dir: &Path, user: &str, vault: &str) {
    append(
        dir,
        &format!("{} denied user={user} vault={vault}\n", timestamp()),
    );
}

/// An unexpected error class. No path, identifier or payload is recorded.
pub fn error(dir: &Path, class: &str) {
    append(dir, &format!("{} error class={class}\n", timestamp()));
}
