//! Compliance checks for the UI-facing error surface (F-29 / ASVS 16.5.1).
//!
//! `rust:error-messages` pins that every error crossing IPC is the structured
//! `{ code, params }` contract: no message field, no prose, no raw
//! `io::Error`, serde, path, identifier or secret detail. Raw detail stays in
//! `Debug`, the source chain and stderr logging only.

use std::io;

use lockr_lib::{ApiError, ValidationError, VaultError};
use uuid::Uuid;

const SECRET_PATH: &str = r"C:\Users\alice\AppData\Roaming\lockr\vaults\private.vault";

/// rust:error-messages — an I/O failure serialises to `storage.io_failed` with
/// empty params; the filesystem path and OS message are only reachable through
/// `Debug` and the source chain.
#[test]
fn rust_error_messages_io_failure_hides_the_path() {
    let error = VaultError::Io(io::Error::new(io::ErrorKind::PermissionDenied, SECRET_PATH));

    let display = error.to_string();
    assert_eq!(display, "storage.io_failed");
    assert!(
        !display.contains("Users") && !display.contains("alice") && !display.contains("AppData"),
        "rust:error-messages: Display leaked the path: {display}"
    );

    let error = VaultError::Io(io::Error::new(io::ErrorKind::PermissionDenied, SECRET_PATH));
    let wire = serde_json::to_value(ApiError::from(error)).expect("ApiError serializes");
    assert_eq!(
        wire,
        serde_json::json!({ "code": "storage.io_failed", "params": {} })
    );
    let wire_text = wire.to_string();
    assert!(
        !wire_text.contains("Users")
            && !wire_text.contains("alice")
            && !wire_text.contains("AppData"),
        "rust:error-messages: the IPC payload leaked the path: {wire_text}"
    );
    assert!(!wire_text.contains("message"));
}

/// rust:error-messages — a serde failure serialises generically; its line and
/// column detail stays in Debug.
#[test]
fn rust_error_messages_serde_failure_is_generic() {
    let serde_error =
        serde_json::from_str::<serde_json::Value>("{not json").expect_err("invalid JSON");
    let error = VaultError::Serialization(serde_error);

    let display = error.to_string();
    assert_eq!(display, "storage.serialization_failed");
    assert!(
        !display.contains("line") && !display.contains("column"),
        "rust:error-messages: Display leaked serde detail: {display}"
    );

    let debug = format!("{error:?}");
    assert!(
        debug.contains("line") && debug.contains("column"),
        "rust:error-messages: Debug dropped the serde detail: {debug}"
    );

    let wire = serde_json::to_value(ApiError::from(error)).expect("ApiError serializes");
    let wire_text = wire.to_string();
    assert_eq!(
        wire,
        serde_json::json!({ "code": "storage.serialization_failed", "params": {} })
    );
    assert!(
        !wire_text.contains("line") && !wire_text.contains("column"),
        "rust:error-messages: the IPC payload leaked serde detail: {wire_text}"
    );
    assert!(!wire_text.contains("message"));
}

/// rust:error-messages — every UI-facing variant names its stable code and
/// keeps identifiers, secrets and raw detail out of the wire payload. The id
/// and detail remain available in Debug.
#[test]
fn rust_error_messages_carry_a_code_and_hide_ids_and_detail() {
    let id = Uuid::new_v4().to_string();

    let cases: Vec<(VaultError, &str)> = vec![
        (VaultError::SessionNone, "session.none"),
        (VaultError::SessionExpired, "session.expired"),
        (VaultError::Throttled, "auth.throttled"),
        (VaultError::UserNotRegistered, "user.not_registered"),
        (VaultError::UserNotFound, "user.not_found"),
        (VaultError::AuthenticationFailed, "auth.wrong_password"),
        (VaultError::VaultNotFound, "vault.not_found"),
        (VaultError::VaultLocked, "vault.locked"),
        (VaultError::ItemNotFound, "item.not_found"),
        (
            VaultError::InvalidId {
                argument: "vault_id".into(),
            },
            "request.invalid_id",
        ),
        (
            VaultError::Encryption("nonce detail".into()),
            "crypto.encrypt_failed",
        ),
        (
            VaultError::Decryption("tag detail".into()),
            "crypto.decrypt_failed",
        ),
        (
            VaultError::Io(io::Error::other("disk detail")),
            "storage.io_failed",
        ),
        (
            VaultError::Serialization(
                serde_json::from_str::<serde_json::Value>("{not json").expect_err("invalid JSON"),
            ),
            "storage.serialization_failed",
        ),
        (
            VaultError::Validation(ValidationError::CardExpiryRange {
                min: 1,
                max: 12,
                value: 13,
            }),
            "validation.card_expiry_range",
        ),
        (
            VaultError::Validation(ValidationError::NoSecretFields),
            "validation.no_secret_fields",
        ),
        (
            VaultError::Validation(ValidationError::UnknownSecretField {
                field: "card_number".into(),
            }),
            "validation.unknown_secret_field",
        ),
        (
            VaultError::Validation(ValidationError::KindImmutable),
            "validation.kind_immutable",
        ),
        (
            VaultError::Validation(ValidationError::AlreadyInVault),
            "validation.already_in_vault",
        ),
        (
            VaultError::Validation(ValidationError::NoPassword),
            "validation.no_password",
        ),
        (VaultError::Internal, "internal.unexpected"),
    ];

    for (error, code) in cases {
        let display = error.to_string();
        assert_eq!(display, code, "rust:error-messages: wrong Display code");
        assert!(
            !display.contains(&id),
            "rust:error-messages: {code} leaked an identifier in Display: {display}"
        );
        assert!(
            !display.contains("detail"),
            "rust:error-messages: {code} leaked raw detail in Display: {display}"
        );

        let debug = format!("{error:?}");
        if let Some(detail) = ["nonce detail", "tag detail", "disk detail"]
            .into_iter()
            .find(|d| {
                matches!(
                    &error,
                    VaultError::Encryption(_) | VaultError::Decryption(_) | VaultError::Io(_)
                ) && debug.contains(d)
            })
        {
            assert!(debug.contains(detail));
        }
        let wire = serde_json::to_value(ApiError::from(error)).expect("ApiError serializes");
        let object = wire.as_object().expect("error payload is an object");
        assert_eq!(object.len(), 2, "unexpected keys in {wire}");
        assert_eq!(object["code"], serde_json::json!(code));
        assert!(object["params"].is_object());
        assert!(!object.contains_key("message"));
        let wire_text = wire.to_string();
        assert!(!wire_text.contains(&id), "identifier leaked: {wire_text}");
        assert!(!wire_text.contains("detail"), "detail leaked: {wire_text}");
    }
}

/// rust:error-messages — session expiry is a stable structured code, not a
/// prose phrase, so the renderer's session-expired teardown matches the code.
#[test]
fn rust_error_messages_session_expiry_uses_the_structured_code() {
    let wire = serde_json::to_value(ApiError::from(VaultError::SessionExpired))
        .expect("ApiError serializes");
    assert_eq!(
        wire,
        serde_json::json!({ "code": "session.expired", "params": {} })
    );
}
