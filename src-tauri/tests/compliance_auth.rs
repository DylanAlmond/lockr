//! Compliance checks for authentication behaviour that needs no running app.

use lockr_lib::logging::{SecurityEvent, SecurityLog, MAX_LOG_BYTES};
use lockr_lib::user_manager::UserManager;
use lockr_lib::{UserId, VaultError, VaultId};
use uuid::Uuid;

fn temp_dir() -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "lockr_compliance_auth_{}",
        Uuid::new_v4()
    ));
    std::fs::create_dir_all(&dir).expect("create temp dir");
    dir
}

/// rust:password-verbatim — the exact password string reaches the KDF: leading
/// and trailing spaces are preserved and a trimmed variant does not unlock.
#[test]
fn rust_password_verbatim_preserves_spaces() {
    let dir = temp_dir();
    let mut manager = UserManager::new(dir.clone()).expect("manager initializes");
    let password = "  Marmalade-Quartz-Falcon-91  ";

    let user = manager
        .register("Verbatim".into(), password)
        .expect("registration succeeds");

    let trimmed = manager.login(&user.id, "Marmalade-Quartz-Falcon-91");
    assert!(
        matches!(trimmed, Err(VaultError::AuthenticationFailed)),
        "a trimmed password unlocked the vault"
    );

    let exact = manager.login(&user.id, password);
    assert!(exact.is_ok(), "the exact password did not unlock the vault");

    std::fs::remove_dir_all(dir).ok();
}

/// rust:auth-logging — every event is one line naming only ids and classes
/// (F-27 / ASVS 16.3.1, 16.3.2, 16.3.4). The assertion is on the file the
/// module produces, not on its internals.
#[test]
fn rust_auth_logging_records_each_event_with_ids_and_classes() {
    let dir = temp_dir();
    let log = SecurityLog::new(dir.clone());
    let user: UserId = Uuid::new_v4();
    let vault: VaultId = Uuid::new_v4();

    log.record(SecurityEvent::LoginSuccess { user });
    log.record(SecurityEvent::LoginFailure { user });
    log.record(SecurityEvent::LoginLockout {
        retry_after_secs: 300,
    });
    log.record(SecurityEvent::Denied {
        user: Some(user),
        vault,
    });
    log.record(SecurityEvent::Error { class: "io_error" });

    let text = std::fs::read_to_string(log.path()).expect("the log file exists");
    let lines: Vec<&str> = text.lines().collect();
    assert_eq!(
        lines.len(),
        5,
        "rust:auth-logging: each event must be exactly one line"
    );

    for line in &lines {
        let stamp = line.split(' ').next().expect("a timestamp");
        assert!(
            stamp.len() == 20 && stamp.ends_with('Z') && stamp.contains('T'),
            "rust:auth-logging: not an RFC 3339 UTC second: {stamp}"
        );
    }

    assert_eq!(
        lines[0],
        format!("{} event=login_success user={user}", stamp_of(&lines[0])),
        "rust:auth-logging: unexpected login_success line"
    );
    assert_eq!(
        lines[1],
        format!("{} event=login_failure user={user}", stamp_of(&lines[1])),
        "rust:auth-logging: unexpected login_failure line"
    );
    assert_eq!(
        lines[2],
        format!("{} event=login_lockout retry_after_secs=300", stamp_of(&lines[2])),
        "rust:auth-logging: unexpected login_lockout line"
    );
    assert_eq!(
        lines[3],
        format!("{} event=denied user={user} vault={vault}", stamp_of(&lines[3])),
        "rust:auth-logging: unexpected denied line"
    );
    assert_eq!(
        lines[4],
        format!("{} event=error class=io_error", stamp_of(&lines[4])),
        "rust:auth-logging: unexpected error line"
    );

    std::fs::remove_dir_all(dir).ok();
}

fn stamp_of(line: &str) -> &str {
    line.split(' ').next().expect("a timestamp")
}

/// rust:auth-logging — the log is bounded: when one file reaches the limit it
/// rotates to `auth.log.1`, and a second rotation replaces that one rather
/// than growing without bound.
#[test]
fn rust_auth_logging_rotates_and_retains_one_previous_file() {
    let dir = temp_dir();
    let log = SecurityLog::new(dir.clone());

    std::fs::write(log.path(), "first-generation\n").expect("seed the log");
    // Grow the file to the rotation bound without going through the writer.
    use std::io::Write;
    let mut file = std::fs::OpenOptions::new()
        .append(true)
        .open(log.path())
        .expect("open the log");
    file.write_all(&vec![b'x'; MAX_LOG_BYTES as usize])
        .expect("inflate the log");
    drop(file);

    log.record(SecurityEvent::Error { class: "io_error" });
    let rotated = dir.join("auth.log.1");
    assert!(
        rotated.exists(),
        "rust:auth-logging: the full log was not rotated"
    );
    assert!(
        std::fs::read_to_string(&rotated)
            .expect("read the rotated log")
            .starts_with("first-generation\n"),
        "rust:auth-logging: rotation did not keep the previous generation"
    );
    assert_eq!(
        std::fs::read_to_string(log.path())
            .expect("read the live log")
            .lines()
            .count(),
        1,
        "rust:auth-logging: the live log did not start fresh after rotation"
    );

    // Second rotation: only the newest previous generation is kept.
    std::fs::write(log.path(), "second-generation\n").expect("seed the log");
    let mut file = std::fs::OpenOptions::new()
        .append(true)
        .open(log.path())
        .expect("open the log");
    file.write_all(&vec![b'x'; MAX_LOG_BYTES as usize])
        .expect("inflate the log");
    drop(file);
    log.record(SecurityEvent::LoginSuccess {
        user: Uuid::new_v4(),
    });

    assert!(
        std::fs::read_to_string(&rotated)
            .expect("read the rotated log")
            .starts_with("second-generation\n"),
        "rust:auth-logging: the retained generation is not the newest previous file"
    );

    std::fs::remove_dir_all(dir).ok();
}

/// rust:auth-logging — a log that cannot be written is swallowed. There is no
/// return value to ignore and no panic: failing to audit must not fail a
/// security decision (fail open on logging, fail closed on auth).
#[test]
fn rust_auth_logging_write_failure_is_swallowed() {
    let dir = temp_dir();
    let blocker = dir.join("blocked");
    std::fs::write(&blocker, "not a directory").expect("create the blocker file");
    let log = SecurityLog::new(blocker.join("nested"));

    log.record(SecurityEvent::Error { class: "io_error" });

    assert!(
        !log.path().exists(),
        "rust:auth-logging: the test did not actually make the log unwritable"
    );

    std::fs::remove_dir_all(dir).ok();
}
