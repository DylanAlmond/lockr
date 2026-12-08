//! Compliance checks for the public model surface.
//!
//! Each test names the checklist id it pins. These are the model-level checks
//! that need no application state; stateful checks land with their group.

use chrono::Utc;
use lockr_lib::{
    SafeAccount, SafeCard, SafeIdentity, SafeItem, SafeNote, SafeUser, User, Vault,
    CURRENT_SCHEMA_VERSION,
};
use uuid::Uuid;

fn safe_account() -> SafeAccount {
    let now = Utc::now();
    SafeAccount {
        id: Uuid::new_v4(),
        vault_id: Uuid::new_v4(),
        display_name: Some("Example".into()),
        username: "alice".into(),
        email: Some("alice@example.com".into()),
        favourite: false,
        tags: vec!["work".into()],
        icon: None,
        color: "#112233".into(),
        created_at: now,
        updated_at: now,
    }
}

fn safe_card() -> SafeCard {
    let now = Utc::now();
    SafeCard {
        id: Uuid::new_v4(),
        vault_id: Uuid::new_v4(),
        display_name: Some("Example card".into()),
        favourite: false,
        tags: vec![],
        icon: None,
        color: "#112233".into(),
        created_at: now,
        updated_at: now,
        cardholder_name: "Alice Example".into(),
        brand: Some("Visa".into()),
        expiry_month: 12,
        expiry_year: 2030,
        card_number_last4: Some("1234".into()),
        secrets_present: vec!["card_number".into()],
    }
}

fn safe_note() -> SafeNote {
    let now = Utc::now();
    SafeNote {
        id: Uuid::new_v4(),
        vault_id: Uuid::new_v4(),
        display_name: Some("Example note".into()),
        favourite: false,
        tags: vec![],
        icon: None,
        color: "#112233".into(),
        created_at: now,
        updated_at: now,
        title: Some("Title".into()),
        body: "Body".into(),
    }
}

fn safe_identity() -> SafeIdentity {
    let now = Utc::now();
    SafeIdentity {
        id: Uuid::new_v4(),
        vault_id: Uuid::new_v4(),
        display_name: Some("Example identity".into()),
        favourite: false,
        tags: vec![],
        icon: None,
        color: "#112233".into(),
        created_at: now,
        updated_at: now,
        full_name: "Alice Example".into(),
        email: Some("alice@example.com".into()),
        phone: None,
        address_line1: None,
        address_line2: None,
        city: None,
        postal_code: None,
        country: None,
    }
}

/// rust:secret-surface — a safe view never carries a secret value or a
/// secret-valued key.
#[test]
fn rust_secret_surface_omits_secret_fields() {
    let banned = [
        "password",
        "card_number",
        "security_code",
        "pin",
        "secret",
        "secret_key",
        "encrypted_secret_key",
    ];

    let items = [
        SafeItem::Account(safe_account()),
        SafeItem::Card(safe_card()),
        SafeItem::Note(safe_note()),
        SafeItem::Identity(safe_identity()),
    ];

    for item in items {
        let value = serde_json::to_value(&item).expect("safe view serializes");
        let object = value.as_object().expect("safe view is a JSON object");
        for key in banned {
            assert!(
                !object.contains_key(key),
                "safe view carries the secret field {key}: {value}"
            );
        }
    }
}

/// rust:serde-targets — malformed vault JSON is rejected with a typed error,
/// never parsed into a lossy value.
#[test]
fn rust_serde_targets_rejects_malformed_vault() {
    let malformed = [
        "not json",
        r#"{"items":"not-a-list"}"#,
        r#"{"schema_version":"not-a-number"}"#,
    ];

    for input in malformed {
        let result = serde_json::from_str::<Vault>(input);
        assert!(result.is_err(), "malformed vault JSON was accepted: {input}");
    }
}

/// rust:format-version — a saved vault carries the current schema version.
#[test]
fn rust_format_version_is_serialized() {
    let vault = Vault {
        schema_version: CURRENT_SCHEMA_VERSION,
        id: Uuid::new_v4(),
        name: "Vault".into(),
        color: "#112233".into(),
        items: vec![],
        secrets: vec![],
    };

    let value = serde_json::to_value(&vault).expect("vault serializes");
    assert_eq!(
        value.get("schema_version").and_then(|value| value.as_u64()),
        Some(u64::from(CURRENT_SCHEMA_VERSION)),
        "serialized vault is missing schema_version"
    );
}

/// rust:secret-surface — a profile view never carries the encrypted secret
/// key (A2 offline-guessing material) or the vault ACL. Pre-login profile
/// reads (`get_users`, `get_user_by_id`) return this shape.
#[test]
fn rust_secret_surface_safe_user_omits_secret_material() {
    let user = User {
        id: Uuid::new_v4(),
        name: "Alice".into(),
        color: "#112233".into(),
        icon: Some("data:image/png;base64,AAAA".into()),
        encrypted_secret_key: "ciphertext".into(),
        vault_ids: vec![Uuid::new_v4()],
    };

    let safe = SafeUser::from(&user);
    let value = serde_json::to_value(&safe).expect("safe user serializes");
    let object = value.as_object().expect("safe user is a JSON object");

    for key in ["encrypted_secret_key", "vault_ids"] {
        assert!(
            !object.contains_key(key),
            "profile view carries protected field {key}: {value}"
        );
    }

    assert_eq!(
        object.len(),
        4,
        "profile view exposes fields beyond id/name/color/icon: {value}"
    );
}

/// rust:no-rotation — the User shape has no expiry or forced-rotation field.
#[test]
fn rust_no_rotation_fields() {
    let user = User {
        id: Uuid::new_v4(),
        name: "Alice".into(),
        color: "#112233".into(),
        icon: None,
        encrypted_secret_key: "ciphertext".into(),
        vault_ids: vec![Uuid::new_v4()],
    };

    let value = serde_json::to_value(&user).expect("user serializes");
    let object = value.as_object().expect("user is a JSON object");

    for key in [
        "expires",
        "expires_at",
        "expiry",
        "expiry_at",
        "rotation",
        "rotation_due",
        "password_changed_at",
    ] {
        assert!(!object.contains_key(key), "User carries a rotation field: {key}");
    }
}
