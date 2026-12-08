//! Installation-wide login throttling (F-15 / ASVS 2.4.1, 6.3.1).
//!
//! Five consecutive failures lock the installation for 5 minutes. The counter
//! is shared by every profile, so an attacker cannot reset it by switching
//! accounts, and a locked installation rejects every profile before the
//! verifier runs. After the lock is served, a fresh set of five failures is
//! required before the next lock, which doubles the window (10 minutes, then
//! the 15-minute cap). A successful login clears the counter and level.
//!
//! "Consecutive" has a quiet window: a failure more than [`FAILURE_WINDOW_SECS`]
//! after the previous one starts a new count. The escalation level is kept
//! across lockouts but decays after [`ESCALATION_DECAY_SECS`] without failures,
//! so a victim is not ratcheted to the cap forever.
//!
//! State is persisted to `login-throttle.state` in the app data directory so a
//! restart does not reset a lockout. The file contains only a failure count,
//! an escalation level, the last-failure timestamp and an epoch-second
//! deadline as a single entry: no profile ids, password, key, vault data or
//! other secret. Losing
//! the file fails open (the in-memory counters still apply for the running
//! process); an attacker with write access to the app data directory already
//! has the vault file and can attack it offline, so the file is not a security
//! boundary against that attacker - it defends the interactive login path
//! against automation.
//!
//! The unlock condition is the wall clock reaching the recorded deadline. A
//! forward clock jump can shorten a lockout and a backward jump can lengthen
//! it; that is accepted for a local, non-secret counter and is documented in
//! `auth-policy.md`.
//!
//! The caller uses [`LoginThrottle::attempt`] rather than checking status and
//! calling the password verifier itself. That keeps the order - lock check,
//! only then the expensive verifier, record success/failure - in one place so
//! a future login caller cannot forget it.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
#[cfg(test)]
use uuid::Uuid;

/// Consecutive failures before a lockout starts.
pub const MAX_FAILED_ATTEMPTS: u32 = 5;

/// First lockout window. Each subsequent lockout doubles this value.
pub const BASE_LOCKOUT_SECS: u64 = 5 * 60;

/// Upper bound for the exponential backoff.
pub const MAX_LOCKOUT_SECS: u64 = 15 * 60;

/// A failure this long after the previous one starts a new consecutive count.
pub const FAILURE_WINDOW_SECS: u64 = 15 * 60;

/// Without a failure for this long, the escalation level returns to zero.
pub const ESCALATION_DECAY_SECS: u64 = 24 * 60 * 60;

/// The persisted file name. It lives beside the profile files.
pub const THROTTLE_FILE: &str = "login-throttle.state";

/// The advisory state the renderer reads before allowing submit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginThrottleView {
    pub locked: bool,
    pub retry_after_secs: u64,
    /// Backend-owned message for a rejected login. Empty when unlocked.
    pub message: String,
}

impl LoginThrottleView {
    pub fn unlocked() -> Self {
        Self {
            locked: false,
            retry_after_secs: 0,
            message: String::new(),
        }
    }
}

/// Format a countdown in natural language, e.g. `5 minutes` or
/// `1 hour 2 minutes 3 seconds`. Used by the wire message and mirrored by the
/// renderer's button countdown.
pub fn format_duration(retry_after_secs: u64) -> String {
    fn part(value: u64, unit: &str) -> String {
        format!("{value} {unit}{}", if value == 1 { "" } else { "s" })
    }

    let hours = retry_after_secs / 3600;
    let minutes = (retry_after_secs % 3600) / 60;
    let seconds = retry_after_secs % 60;

    let mut parts = Vec::new();
    if hours > 0 {
        parts.push(part(hours, "hour"));
    }
    if minutes > 0 {
        parts.push(part(minutes, "minute"));
    }
    if seconds > 0 || parts.is_empty() {
        parts.push(part(seconds, "second"));
    }
    parts.join(" ")
}

/// The public wire message. It names no credential and is the same for every
/// locked installation. The renderer displays this string for a rejected login; the
/// pre-submit countdown uses the same natural-language shape.
pub fn throttled_message(retry_after_secs: u64) -> String {
    format!(
        "Too many failed login attempts. Try again in {}.",
        format_duration(retry_after_secs)
    )
}

pub fn now_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or_default()
}

/// Why an attempt did not produce a verifier value. The caller reports
/// `Locked` as the generic throttle message and `Verifier` as its own
/// authentication error.
#[derive(Debug)]
pub enum AdmitError<E> {
    Locked(LoginThrottleView),
    Verifier(E),
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct ThrottleEntry {
    failures: u32,
    lockouts: u32,
    /// Epoch seconds. Zero means "not locked".
    #[serde(default)]
    locked_until: u64,
    /// Epoch seconds of the most recent failure. Zero means none.
    #[serde(default)]
    last_failure_at: u64,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct ThrottleFile {
    /// Current format: one installation-wide entry.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    throttle: Option<ThrottleEntry>,
    /// Per-profile entries from the earlier format; read only for migration.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    users: BTreeMap<String, ThrottleEntry>,
}

pub struct LoginThrottle {
    path: PathBuf,
    entry: Option<ThrottleEntry>,
}

impl LoginThrottle {
    pub fn new(app_data_dir: PathBuf) -> Self {
        let path = app_data_dir.join(THROTTLE_FILE);
        let (entry, migrated) = load_entry(&path);
        let throttle = Self { path, entry };
        if migrated {
            // Rewrite the legacy per-profile file in the single-entry form so
            // profile ids do not remain on disk.
            throttle.persist();
        }
        throttle
    }

    pub fn status(&self) -> LoginThrottleView {
        self.status_at(now_epoch_secs())
    }

    pub fn status_at(&self, now: u64) -> LoginThrottleView {
        match self.entry.as_ref() {
            Some(entry) if entry.locked_until > now => {
                let retry_after_secs = entry.locked_until - now;
                LoginThrottleView {
                    locked: true,
                    retry_after_secs,
                    message: throttled_message(retry_after_secs),
                }
            }
            _ => LoginThrottleView::unlocked(),
        }
    }

    /// Run an authentication attempt at the current time. The verifier is
    /// called only when the installation is not locked, and its result is
    /// recorded here so a caller cannot forget the throttle update.
    pub fn attempt<T, E, F>(&mut self, verify: F) -> Result<T, AdmitError<E>>
    where
        F: FnOnce() -> Result<T, E>,
    {
        self.attempt_at(now_epoch_secs(), verify)
    }

    /// Clock-injected form of [`attempt`](Self::attempt) for tests.
    pub fn attempt_at<T, E, F>(&mut self, now: u64, verify: F) -> Result<T, AdmitError<E>>
    where
        F: FnOnce() -> Result<T, E>,
    {
        let status = self.status_at(now);
        if status.locked {
            return Err(AdmitError::Locked(status));
        }

        match verify() {
            Ok(value) => {
                self.record_success();
                Ok(value)
            }
            Err(error) => {
                let status = self.record_failure_at(now);
                if status.locked {
                    Err(AdmitError::Locked(status))
                } else {
                    Err(AdmitError::Verifier(error))
                }
            }
        }
    }

    /// Record a failed authentication and return the state after it. This is
    /// the primitive [`attempt_at`](Self::attempt_at) uses; calling it directly
    /// is for tests and must not replace the attempt boundary in production.
    pub fn record_failure(&mut self) -> LoginThrottleView {
        self.record_failure_at(now_epoch_secs())
    }

    pub fn record_failure_at(&mut self, now: u64) -> LoginThrottleView {
        let entry = self.entry.get_or_insert_with(ThrottleEntry::default);
        normalize(entry, now);

        entry.failures = entry.failures.saturating_add(1);
        entry.last_failure_at = now;

        if entry.failures >= MAX_FAILED_ATTEMPTS {
            let duration = lockout_duration(entry.lockouts);
            entry.locked_until = now.saturating_add(duration);
            entry.lockouts = entry.lockouts.saturating_add(1);
            // The threshold is consumed by this lockout. A failure after the
            // lock is served starts a fresh set, not an immediate re-lock.
            entry.failures = 0;
        }

        let view = self.status_at(now);
        self.persist();
        view
    }

    /// A successful login clears the counter and the escalation level.
    pub fn record_success(&mut self) {
        if self.entry.take().is_some() {
            self.persist();
        }
    }

    fn persist(&self) {
        let file = ThrottleFile {
            throttle: self.entry.clone(),
            users: BTreeMap::new(),
        };
        if let Ok(json) = serde_json::to_string_pretty(&file) {
            // Best effort: losing persistence must not fail a login. The
            // in-memory state remains authoritative for this process.
            let _ = std::fs::write(&self.path, json);
        }
    }
}

/// Apply the consecutive-window and escalation-decay rules before a failure
/// is counted. A lockout that has expired is treated as served: the count
/// resets, while the escalation level survives until it decays.
fn normalize(entry: &mut ThrottleEntry, now: u64) {
    if entry.locked_until != 0 && now >= entry.locked_until {
        entry.failures = 0;
        entry.locked_until = 0;
    }

    if entry.last_failure_at != 0 {
        let quiet = now.saturating_sub(entry.last_failure_at);
        if quiet >= FAILURE_WINDOW_SECS {
            entry.failures = 0;
        }
        if quiet >= ESCALATION_DECAY_SECS {
            entry.lockouts = 0;
        }
    }
}

fn lockout_duration(lockouts: u32) -> u64 {
    let exponent = lockouts.min(8);
    BASE_LOCKOUT_SECS
        .saturating_mul(1u64 << exponent)
        .min(MAX_LOCKOUT_SECS)
}

fn load_entry(path: &Path) -> (Option<ThrottleEntry>, bool) {
    let Some(file) = std::fs::read_to_string(path)
        .ok()
        .and_then(|json| serde_json::from_str::<ThrottleFile>(&json).ok())
    else {
        return (None, false);
    };

    if file.throttle.is_some() {
        return (file.throttle, false);
    }
    if file.users.is_empty() {
        return (None, false);
    }
    (merge_legacy(file.users), true)
}

/// Files written before the throttle became installation-wide hold one entry
/// per profile. Merge them into a single entry, keeping the most restrictive
/// field of each, so an upgrade does not clear an active lockout.
fn merge_legacy(users: BTreeMap<String, ThrottleEntry>) -> Option<ThrottleEntry> {
    users.into_values().reduce(|a, b| ThrottleEntry {
        failures: a.failures.max(b.failures),
        lockouts: a.lockouts.max(b.lockouts),
        locked_until: a.locked_until.max(b.locked_until),
        last_failure_at: a.last_failure_at.max(b.last_failure_at),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lockr_throttle_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn lock_at(throttle: &mut LoginThrottle, now: u64) -> LoginThrottleView {
        for _ in 0..MAX_FAILED_ATTEMPTS {
            throttle.record_failure_at(now);
        }
        throttle.status_at(now)
    }

    // rust:login-rate-limit - five failures lock the installation; the retry window is
    // reported with the backend message and the lock lifts when the deadline
    // is reached.
    #[test]
    fn five_failures_lock_then_expire() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());

        for attempt in 1..MAX_FAILED_ATTEMPTS {
            let view = throttle.record_failure_at(1_000);
            assert!(
                !view.locked,
                "attempt {attempt} locked before the threshold"
            );
        }

        let locked = throttle.record_failure_at(1_000);
        assert!(locked.locked);
        assert_eq!(locked.retry_after_secs, BASE_LOCKOUT_SECS);
        assert_eq!(locked.message, throttled_message(BASE_LOCKOUT_SECS));
        assert_eq!(
            throttle
                .status_at(1_000 + BASE_LOCKOUT_SECS - 1)
                .retry_after_secs,
            1
        );
        assert!(!throttle.status_at(1_000 + BASE_LOCKOUT_SECS).locked);

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - a served lockout resets the consecutive count:
    // one typo after the window does not immediately re-lock. Five fresh
    // failures do, at the next escalation level.
    #[test]
    fn one_failure_after_a_served_lockout_does_not_immediately_relock() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());
        let after = 1_000 + BASE_LOCKOUT_SECS;

        assert!(lock_at(&mut throttle, 1_000).locked);

        let first = throttle.record_failure_at(after);
        assert!(
            !first.locked,
            "one failure after a served lockout re-locked immediately"
        );

        let mut second = first;
        for _ in 1..MAX_FAILED_ATTEMPTS {
            second = throttle.record_failure_at(after);
        }
        assert!(
            second.locked,
            "five fresh failures did not lock at the next level"
        );
        assert_eq!(second.retry_after_secs, BASE_LOCKOUT_SECS * 2);

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - a quiet period resets the consecutive count; the
    // next lock requires five fresh failures.
    #[test]
    fn a_quiet_period_resets_the_consecutive_count() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());
        for _ in 0..(MAX_FAILED_ATTEMPTS - 1) {
            throttle.record_failure_at(1_000);
        }

        let quiet = 1_000 + FAILURE_WINDOW_SECS;
        let first = throttle.record_failure_at(quiet);
        assert!(
            !first.locked,
            "the stale count carried across a quiet period"
        );

        for _ in 1..MAX_FAILED_ATTEMPTS {
            throttle.record_failure_at(quiet);
        }
        assert!(throttle.status_at(quiet).locked);

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - the escalation level decays after a long quiet
    // period, so the first lock returns to 5 minutes rather than the cap.
    #[test]
    fn escalation_decays_after_a_long_quiet_period() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());
        assert!(lock_at(&mut throttle, 1_000).locked);
        let second_window = 1_000 + BASE_LOCKOUT_SECS;
        assert!(lock_at(&mut throttle, second_window).locked);

        let after_decay = second_window + ESCALATION_DECAY_SECS;
        let decayed = lock_at(&mut throttle, after_decay);
        assert!(decayed.locked);
        assert_eq!(
            decayed.retry_after_secs, BASE_LOCKOUT_SECS,
            "the escalation level did not decay"
        );

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - a successful login clears the counter and level.
    #[test]
    fn success_resets_the_counter() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());
        for _ in 0..(MAX_FAILED_ATTEMPTS - 1) {
            throttle.record_failure_at(1_000);
        }
        assert!(!throttle.status_at(1_000).locked);

        throttle.record_success();
        assert!(!throttle.status_at(1_000).locked);

        // The counter is gone, so the next run of failures needs the full
        // threshold again rather than locking on the first one.
        for _ in 0..(MAX_FAILED_ATTEMPTS - 1) {
            assert!(!throttle.record_failure_at(1_000).locked);
        }
        assert!(throttle.record_failure_at(1_000).locked);

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - the counter is installation-wide, so a lockout
    // applies to every profile rather than the one that failed.
    #[test]
    fn lockout_is_installation_wide() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());

        lock_at(&mut throttle, 1_000);

        // There is no per-profile lookup any more: the one status is locked.
        assert!(throttle.status_at(1_000).locked);
        assert_eq!(
            throttle.status_at(1_000).retry_after_secs,
            BASE_LOCKOUT_SECS
        );

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - a file written by the earlier per-User version
    // is merged into the single entry, keeping an active lockout across the
    // upgrade and rewriting the file without profile ids.
    #[test]
    fn legacy_per_user_state_becomes_global() {
        let dir = temp_dir();
        let legacy = r#"{
          "users": {
            "alice": {
              "failures": 4,
              "lockouts": 1,
              "locked_until": 1600,
              "last_failure_at": 1100
            },
            "bob": {
              "failures": 2,
              "lockouts": 2,
              "locked_until": 1900,
              "last_failure_at": 1200
            }
          }
        }"#;
        std::fs::write(dir.join(THROTTLE_FILE), legacy).unwrap();

        let throttle = LoginThrottle::new(dir.clone());
        let view = throttle.status_at(1_500);
        assert!(view.locked, "the legacy lockout was dropped");
        assert_eq!(view.retry_after_secs, 400);
        assert_eq!(throttle.status_at(2_000).retry_after_secs, 0);

        let rewritten = std::fs::read_to_string(dir.join(THROTTLE_FILE)).unwrap();
        assert!(rewritten.contains("\"throttle\""));
        assert!(!rewritten.contains("alice"));
        assert!(!rewritten.contains("users"));

        // The escalation level survives the migration: the next lock is the
        // 15-minute cap, not the base window.
        let mut throttle = throttle;
        assert_eq!(
            lock_at(&mut throttle, 2_000).retry_after_secs,
            MAX_LOCKOUT_SECS
        );

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - the throttle survives a fresh manager instance,
    // so restarting the app does not clear a lockout.
    #[test]
    fn lockout_persists_across_restart() {
        let dir = temp_dir();
        {
            let mut throttle = LoginThrottle::new(dir.clone());
            lock_at(&mut throttle, 1_000);
            assert!(throttle.status_at(1_000).locked);
        }

        let restarted = LoginThrottle::new(dir.clone());
        let view = restarted.status_at(1_000);
        assert!(view.locked, "a restart cleared the lockout");
        assert_eq!(view.retry_after_secs, BASE_LOCKOUT_SECS);
        assert_eq!(view.message, throttled_message(BASE_LOCKOUT_SECS));

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - a locked installation's verifier is never called.
    // This is the direct proof of "rejected before the expensive Argon2 work".
    #[test]
    fn a_locked_installation_never_calls_the_verifier() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());
        lock_at(&mut throttle, 1_000);

        let mut verifier_calls = 0;
        let result: Result<(), AdmitError<&str>> = throttle.attempt_at(1_000, || {
            verifier_calls += 1;
            Ok(())
        });

        match result {
            Err(AdmitError::Locked(view)) => assert!(view.locked),
            other => panic!("expected a lockout, got {other:?}"),
        }
        assert_eq!(verifier_calls, 0, "the verifier ran while locked");

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - an allowed attempt runs the verifier and records
    // success, so the next attempt starts from a clean state.
    #[test]
    fn an_allowed_attempt_runs_the_verifier_and_records_success() {
        let dir = temp_dir();
        let mut throttle = LoginThrottle::new(dir.clone());
        for _ in 0..(MAX_FAILED_ATTEMPTS - 1) {
            throttle.record_failure_at(1_000);
        }

        let result: Result<&str, AdmitError<&str>> =
            throttle.attempt_at(1_000, || Ok("secret-key"));
        assert!(matches!(result, Ok("secret-key")));
        assert!(!throttle.status_at(1_000).locked);

        // The success cleared the four failures: five fresh failures are
        // needed to lock.
        for _ in 0..(MAX_FAILED_ATTEMPTS - 1) {
            assert!(!throttle.record_failure_at(1_000).locked);
        }
        assert!(throttle.record_failure_at(1_000).locked);

        std::fs::remove_dir_all(dir).ok();
    }

    // rust:login-rate-limit - a missing or corrupt state file is ignored;
    // throttling starts from a clean state rather than failing the login path.
    #[test]
    fn corrupt_state_file_starts_clean() {
        let dir = temp_dir();
        std::fs::write(dir.join(THROTTLE_FILE), "{not json").unwrap();

        let throttle = LoginThrottle::new(dir.clone());
        assert!(!throttle.status_at(1_000).locked);

        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn lockout_duration_is_capped() {
        assert_eq!(lockout_duration(0), BASE_LOCKOUT_SECS);
        assert_eq!(lockout_duration(1), BASE_LOCKOUT_SECS * 2);
        assert_eq!(lockout_duration(4), MAX_LOCKOUT_SECS);
        assert_eq!(lockout_duration(99), MAX_LOCKOUT_SECS);
    }

    // rust:login-rate-limit - the wire message and renderer countdown use
    // natural language, not a bare seconds count.
    #[test]
    fn formats_lockout_naturally() {
        assert_eq!(format_duration(0), "0 seconds");
        assert_eq!(format_duration(5), "5 seconds");
        assert_eq!(format_duration(60), "1 minute");
        assert_eq!(format_duration(BASE_LOCKOUT_SECS), "5 minutes");
        assert_eq!(format_duration(3661), "1 hour 1 minute 1 second");
        assert_eq!(
            throttled_message(BASE_LOCKOUT_SECS),
            "Too many failed login attempts. Try again in 5 minutes."
        );
    }
}
