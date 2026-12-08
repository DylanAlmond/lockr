//! Core-owned clipboard handling for secret copies (R-S4).
//!
//! A secret copied through `copy_item_secret` never enters the renderer. This
//! module writes it to the OS clipboard, remembers only a BLAKE2s digest and a
//! 30-second deadline, and clears the clipboard at that deadline only if it
//! still holds the same value. Later user content is never clobbered.
//!
//! Logout clears a still-matching tracked value immediately; a window close is
//! best effort. A clipboard manager may retain the value outside the app's
//! control, which is recorded in `docs/security/secret-lifetime.md` §7.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use blake2::{Blake2s256, Digest};

/// R-S4: the compare-and-clear deadline.
pub(crate) const CLIPBOARD_EXPIRY: Duration = Duration::from_secs(30);

type ValueDigest = [u8; 32];

fn digest(value: &str) -> ValueDigest {
    let mut hasher = Blake2s256::new();
    hasher.update(value.as_bytes());
    hasher.finalize().into()
}

#[derive(Clone, Copy)]
struct Tracked {
    digest: ValueDigest,
    due: Instant,
    token: u64,
}

static TRACKED: Mutex<Option<Tracked>> = Mutex::new(None);
static NEXT_TOKEN: AtomicU64 = AtomicU64::new(1);

/// The platform clipboard seam, so the expiry predicate can be tested without
/// touching the real OS clipboard.
trait ClipboardIo {
    fn read(&mut self) -> Result<Option<String>, String>;
    fn write(&mut self, text: &str) -> Result<(), String>;
    fn clear(&mut self) -> Result<(), String>;
}

struct SystemClipboard;

fn open() -> Result<arboard::Clipboard, String> {
    arboard::Clipboard::new().map_err(|_| "clipboard unavailable".to_string())
}

impl ClipboardIo for SystemClipboard {
    fn read(&mut self) -> Result<Option<String>, String> {
        let mut clipboard = open()?;
        match clipboard.get_text() {
            Ok(text) => Ok(Some(text)),
            Err(arboard::Error::ContentNotAvailable) => Ok(None),
            Err(_) => Err("clipboard read failed".to_string()),
        }
    }

    fn write(&mut self, text: &str) -> Result<(), String> {
        let mut clipboard = open()?;
        clipboard
            .set_text(text.to_string())
            .map_err(|_| "clipboard write failed".to_string())
    }

    fn clear(&mut self) -> Result<(), String> {
        let mut clipboard = open()?;
        clipboard
            .clear()
            .map_err(|_| "clipboard clear failed".to_string())
    }
}

/// True only when the clipboard still holds exactly the copied value. A read
/// failure or later user content is left alone by the callers.
fn matches_tracked(current: Option<&str>, tracked: &Tracked) -> bool {
    current
        .map(|value| digest(value) == tracked.digest)
        .unwrap_or(false)
}

/// Pure expiry step: consume the entry once due and clear only on a match.
fn expire_tracked_with(
    io: &mut dyn ClipboardIo,
    tracked: &mut Option<Tracked>,
    token: u64,
    now: Instant,
) -> bool {
    let entry = match *tracked {
        Some(entry) if entry.token == token && now >= entry.due => entry,
        _ => return false,
    };

    // The entry is consumed even when the clipboard changed or could not be
    // read, so a late logout/timer can never act on it again.
    *tracked = None;

    match io.read() {
        Ok(current) if matches_tracked(current.as_deref(), &entry) => io.clear().is_ok(),
        _ => false,
    }
}

/// Logout / close path: clear immediately if the tracked value is still there.
fn clear_tracked_with(io: &mut dyn ClipboardIo, tracked: &mut Option<Tracked>) -> bool {
    let entry = match tracked.take() {
        Some(entry) => entry,
        None => return false,
    };

    match io.read() {
        Ok(current) if matches_tracked(current.as_deref(), &entry) => io.clear().is_ok(),
        _ => false,
    }
}

/// Write `value` to the OS clipboard and arm the 30-second compare-and-clear.
pub(crate) fn copy_secret(value: &str) -> Result<(), String> {
    let mut io = SystemClipboard;
    io.write(value)?;

    let token = NEXT_TOKEN.fetch_add(1, Ordering::Relaxed);
    let entry = Tracked {
        digest: digest(value),
        due: Instant::now() + CLIPBOARD_EXPIRY,
        token,
    };

    match TRACKED.lock() {
        Ok(mut tracked) => *tracked = Some(entry),
        Err(_) => return Err("clipboard tracking unavailable".to_string()),
    }

    std::thread::spawn(move || {
        std::thread::sleep(CLIPBOARD_EXPIRY);
        let mut tracked = match TRACKED.lock() {
            Ok(tracked) => tracked,
            Err(_) => return,
        };
        let mut io = SystemClipboard;
        expire_tracked_with(&mut io, &mut tracked, token, Instant::now());
    });

    Ok(())
}

/// Clear the tracked secret now if it is still the clipboard content. Used by
/// logout and on window close. Returns whether a clear was performed.
pub(crate) fn clear_tracked_secret() -> bool {
    let mut tracked = match TRACKED.lock() {
        Ok(tracked) => tracked,
        Err(_) => return false,
    };
    let mut io = SystemClipboard;
    clear_tracked_with(&mut io, &mut tracked)
}

#[cfg(test)]
pub(crate) fn track_for_test(value: &str) {
    if let Ok(mut tracked) = TRACKED.lock() {
        *tracked = Some(Tracked {
            digest: digest(value),
            due: Instant::now() + CLIPBOARD_EXPIRY,
            token: 0,
        });
    }
}

#[cfg(test)]
pub(crate) fn is_tracking_for_test() -> bool {
    TRACKED
        .lock()
        .map(|tracked| tracked.is_some())
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Default)]
    struct FakeClipboard {
        text: Option<String>,
        cleared: bool,
    }

    impl FakeClipboard {
        fn with(text: &str) -> Self {
            Self {
                text: Some(text.to_string()),
                cleared: false,
            }
        }
    }

    impl ClipboardIo for FakeClipboard {
        fn read(&mut self) -> Result<Option<String>, String> {
            Ok(self.text.clone())
        }

        fn write(&mut self, text: &str) -> Result<(), String> {
            self.text = Some(text.to_string());
            Ok(())
        }

        fn clear(&mut self) -> Result<(), String> {
            self.text = None;
            self.cleared = true;
            Ok(())
        }
    }

    fn entry(value: &str, due: Instant) -> Tracked {
        Tracked {
            digest: digest(value),
            due,
            token: 7,
        }
    }

    /// rust:clipboard-expiry — the timer is the documented 30 seconds.
    #[test]
    fn rust_clipboard_expiry_is_thirty_seconds() {
        assert_eq!(CLIPBOARD_EXPIRY, Duration::from_secs(30));
    }

    /// rust:clipboard-expiry — an unchanged value is cleared at the deadline.
    #[test]
    fn rust_clipboard_expiry_clears_only_the_value_that_was_copied() {
        let now = Instant::now();
        let mut io = FakeClipboard::with("s3cret");
        let mut tracked = Some(entry("s3cret", now));

        assert!(expire_tracked_with(&mut io, &mut tracked, 7, now));
        assert!(io.cleared);
        assert_eq!(io.text, None);
        assert!(tracked.is_none());
    }

    /// rust:clipboard-expiry — later user content is never clobbered.
    #[test]
    fn rust_clipboard_expiry_leaves_replaced_content_alone() {
        let now = Instant::now();
        let mut io = FakeClipboard::with("something the user copied later");
        let mut tracked = Some(entry("s3cret", now));

        assert!(!expire_tracked_with(&mut io, &mut tracked, 7, now));
        assert!(!io.cleared);
        assert_eq!(io.text.as_deref(), Some("something the user copied later"));
        assert!(tracked.is_none());
    }

    /// rust:clipboard-expiry — an early timer (or a superseded copy token)
    /// does nothing.
    #[test]
    fn rust_clipboard_expiry_before_deadline_or_old_token_does_nothing() {
        let now = Instant::now();
        let mut io = FakeClipboard::with("s3cret");

        let mut early = Some(entry("s3cret", now + CLIPBOARD_EXPIRY));
        assert!(!expire_tracked_with(&mut io, &mut early, 7, now));
        assert!(!io.cleared);

        let mut superseded = Some(entry("s3cret", now));
        assert!(!expire_tracked_with(&mut io, &mut superseded, 8, now));
        assert!(!io.cleared);
        assert!(superseded.is_some());
    }

    /// rust:clipboard-expiry — a read failure leaves the clipboard alone.
    #[test]
    fn rust_clipboard_expiry_leaves_clipboard_alone_on_read_failure() {
        struct Unreadable;
        impl ClipboardIo for Unreadable {
            fn read(&mut self) -> Result<Option<String>, String> {
                Err("unavailable".into())
            }
            fn write(&mut self, _: &str) -> Result<(), String> {
                Ok(())
            }
            fn clear(&mut self) -> Result<(), String> {
                panic!("must not clear on a read failure")
            }
        }

        let now = Instant::now();
        let mut tracked = Some(entry("s3cret", now));
        assert!(!expire_tracked_with(&mut Unreadable, &mut tracked, 7, now));
    }

    /// rust:clipboard-expiry — logout clears a matching tracked value and
    /// leaves replaced content alone.
    #[test]
    fn rust_clipboard_expiry_logout_clear_matches_only_the_copied_value() {
        let mut io = FakeClipboard::with("s3cret");
        let mut tracked = Some(entry("s3cret", Instant::now() + CLIPBOARD_EXPIRY));
        assert!(clear_tracked_with(&mut io, &mut tracked));
        assert!(io.cleared);

        let mut io = FakeClipboard::with("later");
        let mut tracked = Some(entry("s3cret", Instant::now() + CLIPBOARD_EXPIRY));
        assert!(!clear_tracked_with(&mut io, &mut tracked));
        assert_eq!(io.text.as_deref(), Some("later"));
        assert!(tracked.is_none());
    }
}
