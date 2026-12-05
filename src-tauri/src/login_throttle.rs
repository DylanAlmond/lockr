//! Per-User login throttling (F-15 / ASVS 2.4.1, 6.3.1).
//!
//! Five consecutive failures lock that User for 60 seconds. Every later
//! failure after the lock expires doubles the window (120 s, 240 s, 480 s)
//! up to a 15-minute cap. A successful login clears the counter and level.
//!
//! State is persisted to `login-throttle.state` in the app data directory so a
//! restart does not reset a lockout. The file contains only profile ids,
//! failure counts and an epoch-second deadline: no password, key, vault data
//! or other secret. Losing the file fails open (the in-memory counters still
//! apply for the running process); an attacker with write access to the app
//! data directory already has the vault file and can attack it offline, so
//! the file is not a security boundary against that attacker - it defends the
//! interactive login path against automation.
//!
//! The unlock condition is the wall clock reaching the recorded deadline. A
//! forward clock jump can shorten a lockout and a backward jump can lengthen
//! it; that is accepted for a local, non-secret counter and is documented in
//! `auth-policy.md`.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
#[cfg(test)]
use uuid::Uuid;

use crate::UserId;

/// Consecutive failures before a lockout starts.
pub const MAX_FAILED_ATTEMPTS: u32 = 5;

/// First lockout window. Each subsequent lockout doubles this value.
pub const BASE_LOCKOUT_SECS: u64 = 60;

/// Upper bound for the exponential backoff.
pub const MAX_LOCKOUT_SECS: u64 = 15 * 60;

/// The persisted file name. It lives beside the profile files.
pub const THROTTLE_FILE: &str = "login-throttle.state";

/// The advisory state the renderer reads before allowing submit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginThrottleView {
    pub locked: bool,
    pub retry_after_secs: u64,
}

impl LoginThrottleView {
    pub fn unlocked() -> Self {
        Self {
            locked: false,
            retry_after_secs: 0,
        }
    }
}

/// The public wire message. It names no credential and is the same for every
/// locked User.
pub fn throttled_message(retry_after_secs: u64) -> String {
    format!(
        "Too many failed login attempts. Try again in {} seconds.",
        retry_after_secs
    )
}

pub fn now_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or_default()
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct UserThrottle {
    failures: u32,
    lockouts: u32,
    /// Epoch seconds. Zero means "not locked".
    #[serde(default)]
    locked_until: u64,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct ThrottleFile {
    users: BTreeMap<String, UserThrottle>,
}

pub struct LoginThrottle {
    path: PathBuf,
    users: BTreeMap<String, UserThrottle>,
}

impl LoginThrottle {
    pub fn new(app_data_dir: PathBuf) -> Self {
        let path = app_data_dir.join(THROTTLE_FILE);
        let users = load_users(&path);
        Self { path, users }
    }

    pub fn status(&self, user_id: &UserId) -> LoginThrottleView {
        self.status_at(user_id, now_epoch_secs())
    }

    pub fn status_at(&self, user_id: &UserId, now: u64) -> LoginThrottleView {
        match self.users.get(&user_id.to_string()) {
            Some(entry) if entry.locked_until > now => LoginThrottleView {
                locked: true,
                retry_after_secs: entry.locked_until - now,
            },
            _ => LoginThrottleView::unlocked(),
        }
    }

    /// Record a failed authentication and return the state after it. The
    /// caller checks [`status`](Self::status) first, so a call here means the
    /// attempt was allowed to reach the password verifier.
    pub fn record_failure(&mut self, user_id: &UserId) -> LoginThrottleView {
        self.record_failure_at(user_id, now_epoch_secs())
    }

    pub fn record_failure_at(&mut self, user_id: &UserId, now: u64) -> LoginThrottleView {
        let entry = self.users.entry(user_id.to_string()).or_default();
        entry.failures = entry.failures.saturating_add(1);

        if entry.failures >= MAX_FAILED_ATTEMPTS {
            let duration = lockout_duration(entry.lockouts);
            entry.locked_until = now.saturating_add(duration);
            entry.lockouts = entry.lockouts.saturating_add(1);
        }

        let view = self.status_at(user_id, now);
        self.persist();
        view
    }

    /// A successful login clears the counter and the escalation level.
    pub fn record_success(&mut self, user_id: &UserId) {
        if self.users.remove(&user_id.to_string()).is_some() {
            self.persist();
        }
    }

    fn persist(&self) {
        let file = ThrottleFile {
            users: self.users.clone(),
        };
        if let Ok(json) = serde_json::to_string_pretty(&file) {
            // Best effort: losing persistence must not fail a login. The
            // in-memory state remains authoritative for this process.
            let _ = std::fs::write(&self.path, json);
        }
    }
}

fn lockout_duration(lockouts: u32) -> u64 {
    let exponent = lockouts.min(8);
    BASE_LOCKOUT_SECS
        .saturating_mul(1u64 << exponent)
        .min(MAX_LOCKOUT_SECS)
}

fn load_users(path: &Path) -> BTreeMap<String, UserThrottle> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|json| serde_json::from_str::<ThrottleFile>(&json).ok())
        .map(|file| file.users)
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lockr_throttle_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn user() -> UserId {
        Uuid::new_v4()
    }

    // rust:login-rate-limit - five failures lock the User; the retry window
    // is reported and the lock lifts when the deadline is reached.
    #[test]
    fn five_failures_lock_then_expire() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());
        let id = user();

        for attempt in 1..MAX_FAILED_ATTEMPTS {
            let view = throttle.record_failure_at(&id, 1_000);
            assert!(
                !view.locked,
                "attempt {attempt} locked before the threshold"
            );
        }

        let locked = throttle.record_failure_at(&id, 1_000);
        assert!(locked.locked);
        assert_eq!(locked.retry_after_secs, BASE_LOCKOUT_SECS);
        assert_eq!(
            throttle.status_at(&id, 1_000 + BASE_LOCKOUT_SECS - 1).retry_after_secs,
            1
        );
        assert!(!throttle
            .status_at(&id, 1_000 + BASE_LOCKOUT_SECS)
            .locked);

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - a failure after the first lock expires re-locks
    // immediately for the next, longer window.
    #[test]
    fn lockouts_escalate_after_the_first_window() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());
        let id = user();

        for _ in 0..MAX_FAILED_ATTEMPTS {
            throttle.record_failure_at(&id, 1_000);
        }
        let after_first = throttle.status_at(&id, 1_000 + BASE_LOCKOUT_SECS);
        assert!(!after_first.locked);

        let second = throttle.record_failure_at(&id, 1_000 + BASE_LOCKOUT_SECS);
        assert!(second.locked);
        assert_eq!(second.retry_after_secs, BASE_LOCKOUT_SECS * 2);

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - a successful login clears the counter and level.
    #[test]
    fn success_resets_the_counter() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());
        let id = user();

        for _ in 0..(MAX_FAILED_ATTEMPTS - 1) {
            throttle.record_failure_at(&id, 1_000);
        }
        assert!(throttle.status_at(&id, 1_000).locked == false);

        throttle.record_success(&id);
        assert!(!throttle.status_at(&id, 1_000).locked);

        // The counter is gone, so the next run of failures needs the full
        // threshold again rather than locking on the first one.
        for _ in 0..(MAX_FAILED_ATTEMPTS - 1) {
            assert!(!throttle.record_failure_at(&id, 1_000).locked);
        }
        assert!(throttle.record_failure_at(&id, 1_000).locked);

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - one User's failures do not lock another User.
    #[test]
    fn failures_are_isolated_by_user() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());
        let alice = user();
        let bob = user();

        for _ in 0..MAX_FAILED_ATTEMPTS {
            throttle.record_failure_at(&alice, 1_000);
        }

        assert!(throttle.status_at(&alice, 1_000).locked);
        assert!(!throttle.status_at(&bob, 1_000).locked);

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - the throttle survives a fresh manager instance,
    // so restarting the app does not clear a lockout.
    #[test]
    fn lockout_persists_across_restart() {
        let dir = temp_dir();
        let id = user();

        {
            let mut throttle = LoginThrottle::new(dir.clone());
            for _ in 0..MAX_FAILED_ATTEMPTS {
                throttle.record_failure_at(&id, 1_000);
            }
            assert!(throttle.status_at(&id, 1_000).locked);
        }

        let restarted = LoginThrottle::new(dir.clone());
        let view = restarted.status_at(&id, 1_000);
        assert!(view.locked, "a restart cleared the lockout");
        assert_eq!(view.retry_after_secs, BASE_LOCKOUT_SECS);

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - a missing or corrupt state file is ignored;
    // throttling starts from a clean state rather than failing the login path.
    #[test]
    fn corrupt_state_file_starts_clean() {
        let dir = temp_dir();
        std::fs::write(dir.join(THROTTLE_FILE), "{not json").unwrap();

        let throttle = LoginThrottle::new(dir.clone());
        assert!(!throttle.status_at(&user(), 1_000).locked);

        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn lockout_duration_is_capped() {
        assert_eq!(lockout_duration(0), BASE_LOCKOUT_SECS);
        assert_eq!(lockout_duration(1), BASE_LOCKOUT_SECS * 2);
        assert_eq!(lockout_duration(4), MAX_LOCKOUT_SECS);
        assert_eq!(lockout_duration(99), MAX_LOCKOUT_SECS);
    }
}
