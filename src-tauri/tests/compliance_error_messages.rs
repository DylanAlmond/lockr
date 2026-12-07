//! Compliance checks for the UI-facing error surface (F-29 / ASVS 16.5.1).
//!
//! `rust:error-messages` pins that every error crossing IPC carries a stable
//! code and a generic message. Raw `io::Error`, serde and path detail stays in
//! `Debug` and the source chain, where it cannot reach the renderer.

use std::io;

use lockr_lib::VaultError;
use uuid::Uuid;

const SECRET_PATH: &str = r"C:\Users\alice\AppData\Roaming\lockr\vaults\private.vault";

/// rust:error-messages — an I/O failure serializes to a code and a generic
/// message; the filesystem path and OS message are only reachable through
/// `Debug` and the source chain.
#[test]
fn rust_error_messages_io_failure_hides_the_path() {
    let error = VaultError::Io(io::Error::new(
        io::ErrorKind::PermissionDenied,
        SECRET_PATH,
    ));

    let display = error.to_string();
    assert!(
        display.starts_with("io_error: "),
        "rust:error-messages: the code is missing from Display: {display}"
    );
    assert!(
        !display.contains("Users")
            && !display.contains("alice")
            && !display.contains("AppData"),
        "rust:error-messages: Display leaked the path: {display}"
    );

    let wire = serde_json::to_string(&error).expect("VaultError serializes");
    assert!(
        !wire.contains("Users") && !wire.contains("alice") && !wire.contains("AppData"),
        "rust:error-messages: the IPC string leaked the path: {wire}"
    );

    // The detail is not lost: it stays in Debug and in the error source.
    let debug = format!("{error:?}");
    assert!(
        debug.contains("alice") && debug.contains("private.vault"),
        "rust:error-messages: Debug dropped the path detail: {debug}"
    );
    assert!(
        std::error::Error::source(&error).is_some(),
        "rust:error-messages: the I/O source was dropped"
    );
}

/// rust:error-messages — a serde failure serializes generically; its line and
/// column detail stays in Debug.
#[test]
fn rust_error_messages_serde_failure_is_generic() {
    let serde_error =
        serde_json::from_str::<serde_json::Value>("{not json").expect_err("invalid JSON");
    let error = VaultError::Serialization(serde_error);

    let display = error.to_string();
    assert!(
        display.starts_with("serialization_error: "),
        "rust:error-messages: the code is missing from Display: {display}"
    );
    assert!(
        !display.contains("line") && !display.contains("column"),
        "rust:error-messages: Display leaked serde detail: {display}"
    );

    let wire = serde_json::to_string(&error).expect("VaultError serializes");
    assert!(
        !wire.contains("line") && !wire.contains("column"),
        "rust:error-messages: the IPC string leaked serde detail: {wire}"
    );

    let debug = format!("{error:?}");
    assert!(
        debug.contains("line") && debug.contains("column"),
        "rust:error-messages: Debug dropped the serde detail: {debug}"
    );
}

/// rust:error-messages — every UI-facing variant names its code and keeps
/// identifiers out of Display. The id remains available in Debug.
#[test]
fn rust_error_messages_carry_a_code_and_hide_ids() {
    let id = uuid::Uuid::new_v4().to_string();

    let cases: Vec<(VaultError, &str)> = vec![
        (VaultError::NotFound(id.clone()), "vault_not_found"),
        (VaultError::ItemNotFound(id.clone()), "item_not_found"),
        (VaultError::UserNotFound(id.clone()), "user_not_found"),
        (
            VaultError::InvalidId(Uuid::parse_str("not-a-uuid").expect_err("invalid UUID")),
            "invalid_id",
        ),
        (
            VaultError::AuthenticationFailed,
            "authentication_failed",
        ),
        (VaultError::VaultLocked, "vault_locked"),
        (VaultError::SessionExpired, "session_expired"),
        (VaultError::Encryption("nonce detail".into()), "encryption_failed"),
        (VaultError::Decryption("tag detail".into()), "decryption_failed"),
        (VaultError::Validation("wording".into()), "validation_error"),
    ];

    for (error, code) in cases {
        let display = error.to_string();
        assert!(
            display.starts_with(&format!("{code}: ")),
            "rust:error-messages: {code} did not lead its Display: {display}"
        );
        assert!(
            !display.contains(&id),
            "rust:error-messages: {code} leaked an identifier in Display: {display}"
        );
        assert!(
            !display.contains("detail"),
            "rust:error-messages: {code} leaked raw detail in Display: {display}"
        );

        let wire = serde_json::to_string(&error).expect("VaultError serializes");
        assert!(
            wire.starts_with(&format!("\"{code}: ")),
            "rust:error-messages: {code} did not lead the IPC string: {wire}"
        );
    }
}

/// rust:error-messages — the renderer still recognises expiry by substring, so
/// the generic message keeps the documented phrase.
#[test]
fn rust_error_messages_session_expiry_keeps_the_renderer_phrase() {
    let wire = serde_json::to_string(&VaultError::SessionExpired).expect("serializes");
    assert!(
        wire.contains("session expired"),
        "rust:error-messages: the renderer expiry phrase is gone: {wire}"
    );
}
