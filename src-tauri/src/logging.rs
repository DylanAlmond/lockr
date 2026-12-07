//! Minimal local security log (F-27 / ASVS 16.1.1, 16.3.1, 16.3.2, 16.3.4).
//!
//! One append-only text file, `auth.log`, in the app data directory. It records
//! authentication outcomes, authorisation denials and unexpected error classes
//! with ids and class names only - never a password, secret value, item payload
//! or decrypted content. The policy - location, format, rotation, access and
//! what is deliberately not logged - lives in `docs/security/logging-policy.md`.
//!
//! Logging is **fail open**: [`SecurityLog::record`] has no return value and
//! swallows every filesystem error, because an unwritable audit trail must not
//! change an authentication or authorisation decision. The security decision
//! itself still fails closed where it always did.
//!
//! The file is bounded: once it reaches [`MAX_LOG_BYTES`] it rotates to
//! `auth.log.1`, replacing the previous generation, so at most two files are
//! retained. Rotation is best effort - a rename failure appends to the full
//! file rather than dropping the event.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use crate::{UserId, VaultId};

/// The log file name, beside the profile and vault files.
pub const AUTH_LOG_FILE: &str = "auth.log";

/// The retained previous generation's name.
pub const ROTATED_LOG_FILE: &str = "auth.log.1";

/// Rotation bound for one file. Two files are retained, so the on-disk bound
/// is approximately twice this value.
pub const MAX_LOG_BYTES: u64 = 1024 * 1024;

/// One auditable event. Every field is an id or a fixed class name; the type
/// structurally cannot carry a secret value, item payload or free-text error
/// detail.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SecurityEvent {
    /// A master-password verification succeeded.
    LoginSuccess { user: UserId },

    /// A master-password verification failed, or was refused because the
    /// profile does not exist.
    LoginFailure { user: UserId },

    /// The installation-wide throttle refused or triggered a lockout.
    LoginLockout { retry_after_secs: u64 },

    /// A vault or item command was refused because the active User does not
    /// own the vault. `user` is `None` only if no session was active, which
    /// should not happen past the session boundary.
    Denied {
        user: Option<UserId>,
        vault: VaultId,
    },

    /// An unexpected error class (an I/O, serialization or crypto failure) or
    /// a failed security control. The class is a stable code, not the error
    /// message.
    Error { class: &'static str },
}

impl SecurityEvent {
    /// The stable one-line wire form, with the caller-supplied timestamp. No
    /// field is quoted: ids are UUIDs and classes are lowercase snake_case, so
    /// a reader can split on spaces.
    fn render(&self, timestamp: &str) -> String {
        match self {
            SecurityEvent::LoginSuccess { user } => {
                format!("{timestamp} event=login_success user={user}")
            }
            SecurityEvent::LoginFailure { user } => {
                format!("{timestamp} event=login_failure user={user}")
            }
            SecurityEvent::LoginLockout { retry_after_secs } => format!(
                "{timestamp} event=login_lockout retry_after_secs={retry_after_secs}"
            ),
            SecurityEvent::Denied { user, vault } => {
                let user = user
                    .map(|id| id.to_string())
                    .unwrap_or_else(|| "none".to_string());
                format!("{timestamp} event=denied user={user} vault={vault}")
            }
            SecurityEvent::Error { class } => {
                format!("{timestamp} event=error class={class}")
            }
        }
    }
}

/// The unexpected error classes that are worth an audit record. A command
/// message is the coded `<code>: <generic message>` form produced by
/// `VaultError`, so only the code before the first colon is considered.
/// Expected outcomes - authentication, validation, not-found, lock, session,
/// a malformed id - return `None`; they have their own events or are client
/// mistakes, not control failures.
pub fn unexpected_error_class(message: &str) -> Option<&'static str> {
    const CLASSES: [&str; 4] = [
        "io_error",
        "serialization_error",
        "encryption_failed",
        "decryption_failed",
    ];

    let code = message.split(':').next()?;
    CLASSES.iter().copied().find(|class| *class == code)
}

/// The append-only security log. Holds only its path, so `record` needs no
/// mutable state and cannot leave a lock held across an I/O failure.
pub struct SecurityLog {
    path: PathBuf,
}

impl SecurityLog {
    /// The log lives beside the profiles and vaults in the app data directory.
    pub fn new(app_data_dir: impl AsRef<Path>) -> Self {
        Self {
            path: app_data_dir.as_ref().join(AUTH_LOG_FILE),
        }
    }

    /// The file this log writes. Exposed for tests and for the policy's
    /// "how to read it" instructions.
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Append one event. Fail open: a write failure is deliberately dropped,
    /// never returned, so auditing cannot block an authentication decision.
    pub fn record(&self, event: SecurityEvent) {
        let _ = self.try_record(event);
    }

    fn try_record(&self, event: SecurityEvent) -> std::io::Result<()> {
        self.rotate_if_full();

        // RFC 3339 UTC, whole seconds. The clock is not a security boundary
        // (see the policy's non-claims); it orders events for the reader.
        let timestamp = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
        let line = event.render(&timestamp);

        let mut options = OpenOptions::new();
        options.create(true).append(true);
        #[cfg(unix)]
        {
            // The log is for the current OS user only. Windows inherits the
            // per-user app data directory ACL, so no extra mode is available.
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }

        let mut file = options.open(&self.path)?;
        writeln!(file, "{line}")
    }

    /// Keep two bounded files: `auth.log` and `auth.log.1`. A failed rotation
    /// leaves the live file in place and the event is still appended.
    fn rotate_if_full(&self) {
        let full = fs::metadata(&self.path)
            .map(|meta| meta.len() >= MAX_LOG_BYTES)
            .unwrap_or(false);
        if !full {
            return;
        }

        let rotated = self.path.with_file_name(ROTATED_LOG_FILE);
        let _ = fs::remove_file(&rotated);
        let _ = fs::rename(&self.path, &rotated);
    }
}
