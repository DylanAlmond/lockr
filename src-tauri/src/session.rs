//! The session clock: one place for the idle and absolute timeouts.
//!
//! The clock is interior-mutable (`Cell`), so read-only manager methods can
//! record activity without taking `&mut self`. Policy lives here rather than in
//! `commands.rs`, which owns the command surface, not the timeout rules.

use std::cell::Cell;
use std::time::{Duration, Instant};

/// Idle timeout (docs/security/auth-policy.md §3).
pub const IDLE_TIMEOUT: Duration = Duration::from_secs(15 * 60);

/// Absolute maximum session lifetime, regardless of activity.
pub const ABSOLUTE_TIMEOUT: Duration = Duration::from_secs(12 * 60 * 60);

/// How often the background monitor checks the clock.
pub const CHECK_INTERVAL: Duration = Duration::from_secs(10);

/// When the session began and when it was last active.
#[derive(Default)]
pub struct Session {
    started: Cell<Option<Instant>>,
    last_activity: Cell<Option<Instant>>,
}

impl Session {
    pub fn new() -> Self {
        Self::default()
    }

    /// Whether a session is open. An expired session is still "open" until the
    /// monitor or a guard tears it down.
    pub fn is_open(&self) -> bool {
        self.started.get().is_some()
    }

    pub fn start(&self) {
        let now = Instant::now();
        self.started.set(Some(now));
        self.last_activity.set(Some(now));
    }

    pub fn clear(&self) {
        self.started.set(None);
        self.last_activity.set(None);
    }

    /// Record activity for the idle timeout. Does nothing when no session is
    /// open or when the session has already expired, so a late heartbeat cannot
    /// revive a dead session.
    pub fn touch(&self) {
        if !self.is_open() || self.timed_out() {
            return;
        }
        self.last_activity.set(Some(Instant::now()));
    }

    /// Whether the idle or absolute timeout has passed.
    pub fn timed_out(&self) -> bool {
        let Some(started) = self.started.get() else {
            return false;
        };
        let last = self.last_activity.get().unwrap_or(started);
        let now = Instant::now();

        now.saturating_duration_since(last) >= IDLE_TIMEOUT
            || now.saturating_duration_since(started) >= ABSOLUTE_TIMEOUT
    }

    /// Test seam: set both clocks directly.
    #[cfg(test)]
    pub fn force_clock(&self, started: Instant, last_activity: Instant) {
        self.started.set(Some(started));
        self.last_activity.set(Some(last_activity));
    }

    /// Test seam: read the activity clock.
    #[cfg(test)]
    pub fn last_activity(&self) -> Option<Instant> {
        self.last_activity.get()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_touch_extends_a_live_session() {
        let session = Session::new();
        session.start();
        let old = Instant::now() - Duration::from_secs(60);
        session.force_clock(old, old);

        session.touch();

        assert!(session.last_activity().unwrap() > old);
    }

    #[test]
    fn test_touch_does_not_revive_an_expired_session() {
        let session = Session::new();
        let stale = Instant::now() - IDLE_TIMEOUT - Duration::from_secs(1);
        session.force_clock(stale, stale);

        session.touch();

        assert_eq!(
            session.last_activity(),
            Some(stale),
            "a heartbeat after the idle timeout must not refresh the clock"
        );
    }

    #[test]
    fn test_absolute_timeout_ignores_activity() {
        let session = Session::new();
        let stale_start = Instant::now() - ABSOLUTE_TIMEOUT - Duration::from_secs(1);
        session.force_clock(stale_start, Instant::now());

        assert!(session.timed_out());
    }
}
