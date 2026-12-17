//! Session lifetime policy and clock.
//!
//! An unlocked Vault is a *session*: it starts when a User logs in (or
//! registers) and ends on logout, profile switch or expiry. This module holds
//! the only copy of the timeout values and the only clock logic; the command
//! layer asks it rather than comparing timestamps itself.
//!
//! The clock is deliberately monotonic-first but also reads the wall clock:
//! `max(monotonic elapsed, wall elapsed)` means a suspend that pauses the
//! platform's monotonic clock still ages the session, while a backwards wall
//! clock adjustment cannot shorten the elapsed time the monotonic clock saw.
//! See `docs/security/auth-policy.md` for the decision and its limits.

use std::cell::Cell;
use std::time::{Duration, Instant, SystemTime};

use serde::Serialize;

/// Idle timeout: fifteen minutes without an authenticated command ends the
/// session. This is the unattended-machine control.
pub const IDLE_TIMEOUT: Duration = Duration::from_secs(15 * 60);

/// Absolute lifetime: eight hours from login, regardless of activity. This is
/// the hard cap a compromised renderer cannot extend.
pub const ABSOLUTE_LIFETIME: Duration = Duration::from_secs(8 * 60 * 60);

/// How often the core's background monitor checks the clock. Five seconds
/// bounds how long a vault can stay decrypted past a deadline with no command
/// arriving; the renderer timer is only the UI-visible convenience.
pub const MONITOR_INTERVAL: Duration = Duration::from_secs(5);

/// The policy as the renderer sees it, so it never hard-codes a competing
/// value. Seconds are enough for both deadlines.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionPolicy {
    pub idle_timeout_secs: u64,
    pub absolute_lifetime_secs: u64,
}

pub fn policy() -> SessionPolicy {
    SessionPolicy {
        idle_timeout_secs: IDLE_TIMEOUT.as_secs(),
        absolute_lifetime_secs: ABSOLUTE_LIFETIME.as_secs(),
    }
}

/// Why a session check failed. Both variants are reported to the renderer as
/// one `session expired` error: the renderer's only correct response is to
/// drop secret state and return to login.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionError {
    /// No session has been started, or it was ended by logout.
    NotActive,
    /// The idle timeout or the absolute lifetime has passed.
    Expired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Phase {
    Inactive,
    Active,
    Expired,
}

#[derive(Debug, Clone, Copy)]
struct Stamp {
    instant: Instant,
    wall: SystemTime,
}

/// A pair of clock readings taken at the same call site.
#[derive(Debug, Clone, Copy)]
pub struct SessionNow {
    instant: Instant,
    wall: SystemTime,
}

impl SessionNow {
    pub fn now() -> Self {
        Self {
            instant: Instant::now(),
            wall: SystemTime::now(),
        }
    }
}

impl From<SessionNow> for Stamp {
    fn from(now: SessionNow) -> Self {
        Self {
            instant: now.instant,
            wall: now.wall,
        }
    }
}

/// Time elapsed since `start`, taking the larger of the monotonic and wall
/// readings. Wall time that moved backwards contributes zero.
fn elapsed_since(start: Stamp, now: SessionNow) -> Duration {
    let monotonic = now.instant.saturating_duration_since(start.instant);
    let wall = now
        .wall
        .duration_since(start.wall)
        .unwrap_or(Duration::ZERO);

    monotonic.max(wall)
}

/// The session state machine. Interior mutability lets read commands check and
/// refresh the clock through the shared `ManagerState`; the whole state is
/// already behind one mutex, so there is no additional concurrency.
pub struct SessionClock {
    phase: Cell<Phase>,
    started_at: Cell<Option<Stamp>>,
    last_activity: Cell<Option<Stamp>>,
}

impl Default for SessionClock {
    fn default() -> Self {
        Self::new()
    }
}

impl SessionClock {
    pub fn new() -> Self {
        Self {
            phase: Cell::new(Phase::Inactive),
            started_at: Cell::new(None),
            last_activity: Cell::new(None),
        }
    }

    /// Begin a new session. Called only after credentials are adopted.
    pub fn start(&self, now: SessionNow) {
        let stamp = Stamp::from(now);
        self.phase.set(Phase::Active);
        self.started_at.set(Some(stamp));
        self.last_activity.set(Some(stamp));
    }

    /// End the session without treating it as an expiry (logout).
    pub fn end(&self) {
        self.phase.set(Phase::Inactive);
        self.started_at.set(None);
        self.last_activity.set(None);
    }

    /// Validate the session at `now` without recording activity.
    ///
    /// A deadline that has passed moves the clock to `Expired`, so a later
    /// heartbeat cannot revive it: only `start` (a fresh login) can.
    pub fn check(&self, now: SessionNow) -> Result<(), SessionError> {
        match self.phase.get() {
            Phase::Inactive => Err(SessionError::NotActive),
            Phase::Expired => Err(SessionError::Expired),
            Phase::Active => {
                let started = self.started_at.get();
                let last = self.last_activity.get();

                let (Some(started), Some(last)) = (started, last) else {
                    // An active phase without timestamps is a bug; fail closed.
                    self.expire();
                    return Err(SessionError::Expired);
                };

                if elapsed_since(started, now) >= ABSOLUTE_LIFETIME {
                    self.expire();
                    return Err(SessionError::Expired);
                }

                if elapsed_since(last, now) >= IDLE_TIMEOUT {
                    self.expire();
                    return Err(SessionError::Expired);
                }

                Ok(())
            }
        }
    }

    /// Record an authenticated command as activity. An expired session stays
    /// expired: `check` runs first, so this never revives it.
    pub fn activity(&self, now: SessionNow) -> Result<(), SessionError> {
        self.check(now)?;
        self.last_activity.set(Some(Stamp::from(now)));
        Ok(())
    }

    fn expire(&self) {
        self.phase.set(Phase::Expired);
        self.started_at.set(None);
        self.last_activity.set(None);
    }

    #[cfg(test)]
    /// Move the recorded wall-clock checkpoints into the past so the real
    /// deadlines can be exercised without waiting. The monotonic reading is
    /// left at `now`; `elapsed_since` picks the larger wall delta. Used by
    /// the command-layer tests.
    pub fn age(&self, started_ago: Duration, last_ago: Duration) {
        let now = SessionNow::now();
        self.started_at.set(Some(Stamp {
            instant: now.instant,
            wall: now.wall - started_ago,
        }));
        self.last_activity.set(Some(Stamp {
            instant: now.instant,
            wall: now.wall - last_ago,
        }));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn later(now: SessionNow, delta: Duration) -> SessionNow {
        SessionNow {
            instant: now.instant + delta,
            wall: now.wall + delta,
        }
    }

    fn active() -> (SessionClock, SessionNow) {
        let clock = SessionClock::new();
        let t0 = SessionNow::now();
        clock.start(t0);
        (clock, t0)
    }

    /// rust:session-termination (clock half) - the idle deadline ends the
    /// session, and an inactive clock has no session at all.
    #[test]
    fn idle_timeout_expires_exactly_at_the_deadline() {
        let (clock, t0) = active();

        assert!(clock
            .check(later(t0, IDLE_TIMEOUT - Duration::from_secs(1)))
            .is_ok());
        assert!(matches!(
            clock.check(later(t0, IDLE_TIMEOUT)),
            Err(SessionError::Expired)
        ));
    }

    /// rust:session-termination (clock half) - the absolute lifetime caps a
    /// session that has been kept active the whole time.
    #[test]
    fn absolute_lifetime_expires_despite_activity() {
        let (clock, t0) = active();

        // Keep the idle clock fresh every ten minutes for almost eight hours.
        for minutes in (10..=470).step_by(10) {
            clock
                .activity(later(t0, Duration::from_secs(minutes * 60)))
                .expect("a continuously active session must stay valid");
        }

        assert!(matches!(
            clock.check(later(t0, ABSOLUTE_LIFETIME)),
            Err(SessionError::Expired)
        ));
    }

    /// rust:session-termination (clock half) - activity resets the idle
    /// deadline but does not move the absolute lifetime.
    #[test]
    fn activity_resets_idle_but_not_absolute() {
        let (clock, t0) = active();

        assert!(clock
            .activity(later(t0, Duration::from_secs(10 * 60)))
            .is_ok());
        assert!(clock.check(later(t0, Duration::from_secs(20 * 60))).is_ok());

        assert!(matches!(
            clock.check(later(t0, ABSOLUTE_LIFETIME)),
            Err(SessionError::Expired)
        ));
    }

    /// rust:session-termination (clock half) - once expired, repeated
    /// activity cannot revive the session; only a fresh `start` can.
    #[test]
    fn an_expired_session_cannot_be_refreshed() {
        let (clock, t0) = active();

        assert!(matches!(
            clock.check(later(t0, IDLE_TIMEOUT)),
            Err(SessionError::Expired)
        ));
        assert!(matches!(
            clock.activity(later(t0, IDLE_TIMEOUT + Duration::from_secs(60))),
            Err(SessionError::Expired)
        ));
        assert!(matches!(
            clock.check(later(t0, IDLE_TIMEOUT + Duration::from_secs(120))),
            Err(SessionError::Expired)
        ));

        let fresh = later(t0, IDLE_TIMEOUT + Duration::from_secs(180));
        clock.start(fresh);
        assert!(clock.check(fresh).is_ok());
    }

    /// The wall clock bounds a suspend that pauses the monotonic clock, and a
    /// backwards wall adjustment cannot extend a session past the monotonic
    /// elapsed time.
    #[test]
    fn wall_clock_advances_idle_across_a_suspend() {
        let (clock, t0) = active();

        let after_suspend = SessionNow {
            instant: t0.instant,
            wall: t0.wall + IDLE_TIMEOUT + Duration::from_secs(1),
        };
        assert!(matches!(
            clock.check(after_suspend),
            Err(SessionError::Expired)
        ));
    }

    /// A clock set backwards cannot buy a session more time: the monotonic
    /// reading still shows the idle deadline has passed.
    #[test]
    fn a_backwards_wall_clock_cannot_extend_the_session() {
        let (clock, t0) = active();

        let after_backwards_jump = SessionNow {
            instant: t0.instant + IDLE_TIMEOUT,
            wall: t0.wall - Duration::from_secs(3600),
        };
        assert!(matches!(
            clock.check(after_backwards_jump),
            Err(SessionError::Expired)
        ));
    }

    #[test]
    fn logout_ends_the_session() {
        let (clock, t0) = active();
        clock.end();

        assert!(matches!(clock.check(t0), Err(SessionError::NotActive)));
        assert!(matches!(clock.activity(t0), Err(SessionError::NotActive)));
    }

    #[test]
    fn policy_matches_the_constants() {
        let policy = policy();
        assert_eq!(policy.idle_timeout_secs, 15 * 60);
        assert_eq!(policy.absolute_lifetime_secs, 8 * 60 * 60);
    }

    /// The renderer reads camelCase fields; changing them without changing
    /// `useSessionTimeout` would silently fall back to its default values.
    #[test]
    fn policy_serializes_for_the_renderer() {
        let json = serde_json::to_value(policy()).expect("policy serializes");
        assert_eq!(json["idleTimeoutSecs"], 15 * 60);
        assert_eq!(json["absoluteLifetimeSecs"], 8 * 60 * 60);
    }

    /// `renderer:idle-lock` and `isSessionExpiredError` match the structured
    /// `session.expired` code, so the wire shape stays stable (F-29).
    #[test]
    fn session_expired_wire_error_is_stable() {
        let api = crate::ApiError::from(crate::VaultError::SessionExpired);
        let json = serde_json::to_string(&api).expect("the error serializes");
        assert_eq!(json, r#"{"code":"session.expired","params":{}}"#);
    }
}
