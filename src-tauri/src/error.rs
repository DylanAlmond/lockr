use std::collections::BTreeMap;
use std::fmt;

use serde::Serialize;

/// The only parameter keys that may cross the IPC boundary. Values are safe
/// metadata only: identifiers, counts and bounded numbers. Never paths, UUIDs,
/// display names, parser/OS text, key lengths or secrets.
pub const ALLOWED_PARAM_KEYS: [&str; 6] = ["field", "kind", "min", "max", "value", "argument"];

/// One IPC-safe parameter value. The wire contract allows strings and numbers
/// only (`string | number`); booleans, arrays, objects and null never travel.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum ParamValue {
    String(String),
    Number(i64),
}

impl ParamValue {
    pub fn as_str(&self) -> Option<&str> {
        match self {
            ParamValue::String(value) => Some(value),
            ParamValue::Number(_) => None,
        }
    }

    pub fn as_i64(&self) -> Option<i64> {
        match self {
            ParamValue::Number(value) => Some(*value),
            ParamValue::String(_) => None,
        }
    }
}

impl From<String> for ParamValue {
    fn from(value: String) -> Self {
        ParamValue::String(value)
    }
}

impl From<&str> for ParamValue {
    fn from(value: &str) -> Self {
        ParamValue::String(value.to_string())
    }
}

impl From<i64> for ParamValue {
    fn from(value: i64) -> Self {
        ParamValue::Number(value)
    }
}

impl From<u64> for ParamValue {
    fn from(value: u64) -> Self {
        ParamValue::Number(value.min(i64::MAX as u64) as i64)
    }
}

impl From<i32> for ParamValue {
    fn from(value: i32) -> Self {
        ParamValue::Number(i64::from(value))
    }
}

impl From<u32> for ParamValue {
    fn from(value: u32) -> Self {
        ParamValue::Number(i64::from(value))
    }
}

impl From<usize> for ParamValue {
    fn from(value: usize) -> Self {
        ParamValue::Number(value.min(i64::MAX as usize) as i64)
    }
}

/// The wire error contract: a stable dot-namespaced code plus an allowlisted
/// params object. `params` is always present (empty when a code has no
/// parameters) and no prose field is ever emitted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ApiError {
    pub code: &'static str,
    pub params: BTreeMap<&'static str, ParamValue>,
}

impl ApiError {
    pub fn new(
        code: &'static str,
        params: impl IntoIterator<Item = (&'static str, ParamValue)>,
    ) -> Self {
        let map: BTreeMap<&'static str, ParamValue> = params.into_iter().collect();
        debug_assert!(
            map.keys().all(|key| ALLOWED_PARAM_KEYS.contains(key)),
            "non-allowlisted IPC error parameter key in {code}"
        );
        Self { code, params: map }
    }

    pub fn empty(code: &'static str) -> Self {
        Self {
            code,
            params: BTreeMap::new(),
        }
    }
}

/// Typed causes of a validation failure. Every variant maps to one stable code
/// with at most allowlisted params; no variant carries prose.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ValidationError {
    CardExpiryRange { min: i64, max: i64, value: i64 },
    NoSecretFields,
    UnknownSecretField { field: String },
    KindImmutable,
    AlreadyInVault,
    NoPassword,
    TextTooLong { field: String, max: usize },
    TooManyTags { max: usize },
    InvalidIcon,
    PasswordTooShort { min: usize },
    PasswordTooLong { max: usize },
    PasswordContext,
    PasswordTooWeak,
    VaultTombstoneExists,
}

impl ValidationError {
    pub fn code(&self) -> &'static str {
        match self {
            ValidationError::CardExpiryRange { .. } => "validation.card_expiry_range",
            ValidationError::NoSecretFields => "validation.no_secret_fields",
            ValidationError::UnknownSecretField { .. } => "validation.unknown_secret_field",
            ValidationError::KindImmutable => "validation.kind_immutable",
            ValidationError::AlreadyInVault => "validation.already_in_vault",
            ValidationError::NoPassword => "validation.no_password",
            ValidationError::TextTooLong { .. } => "validation.too_long",
            ValidationError::TooManyTags { .. } => "validation.too_many_tags",
            ValidationError::InvalidIcon => "validation.invalid_icon",
            ValidationError::PasswordTooShort { .. } => "validation.password_too_short",
            ValidationError::PasswordTooLong { .. } => "validation.password_too_long",
            ValidationError::PasswordContext => "validation.password_context",
            ValidationError::PasswordTooWeak => "validation.password_too_weak",
            ValidationError::VaultTombstoneExists => "validation.vault_tombstone_exists",
        }
    }

    pub fn params(&self) -> BTreeMap<&'static str, ParamValue> {
        match self {
            ValidationError::CardExpiryRange { min, max, value } => BTreeMap::from([
                ("min", ParamValue::Number(*min)),
                ("max", ParamValue::Number(*max)),
                ("value", ParamValue::Number(*value)),
            ]),
            ValidationError::UnknownSecretField { field } => {
                BTreeMap::from([("field", ParamValue::String(field.clone()))])
            }
            ValidationError::TextTooLong { field, max } => BTreeMap::from([
                ("field", ParamValue::String(field.clone())),
                ("max", ParamValue::Number(*max as i64)),
            ]),
            ValidationError::TooManyTags { max } => {
                BTreeMap::from([("max", ParamValue::Number(*max as i64))])
            }
            ValidationError::PasswordTooShort { min } => {
                BTreeMap::from([("min", ParamValue::Number(*min as i64))])
            }
            ValidationError::PasswordTooLong { max } => {
                BTreeMap::from([("max", ParamValue::Number(*max as i64))])
            }
            ValidationError::NoSecretFields
            | ValidationError::KindImmutable
            | ValidationError::AlreadyInVault
            | ValidationError::NoPassword
            | ValidationError::InvalidIcon
            | ValidationError::PasswordContext
            | ValidationError::PasswordTooWeak
            | ValidationError::VaultTombstoneExists => BTreeMap::new(),
        }
    }
}

/// Every error that can cross the IPC boundary.
///
/// Variants keep raw detail (paths, serde line/column, crypto detail) for
/// `Debug`, `source()` and stderr logging. The wire representation is always
/// the structured [`ApiError`]; `Display` carries only the stable code and is
/// for local logs, never IPC (F-29 / ASVS 16.5.1).
#[derive(Debug)]
pub enum VaultError {
    SessionNone,

    SessionExpired,

    Throttled,

    UserNotRegistered,

    UserNotFound,

    AuthenticationFailed,

    VaultNotFound,

    VaultLocked,

    ItemNotFound,

    Validation(ValidationError),

    Encryption(String),

    Decryption(String),

    Io(std::io::Error),

    Serialization(serde_json::Error),

    InvalidId { argument: String },

    Internal,
}

impl VaultError {
    /// Stable, machine-readable code for the renderer.
    pub fn code(&self) -> &'static str {
        match self {
            VaultError::SessionNone => "session.none",
            VaultError::SessionExpired => "session.expired",
            VaultError::Throttled => "auth.throttled",
            VaultError::UserNotRegistered => "user.not_registered",
            VaultError::UserNotFound => "user.not_found",
            VaultError::AuthenticationFailed => "auth.wrong_password",
            VaultError::VaultNotFound => "vault.not_found",
            VaultError::VaultLocked => "vault.locked",
            VaultError::ItemNotFound => "item.not_found",
            VaultError::Validation(error) => error.code(),
            VaultError::Encryption(_) => "crypto.encrypt_failed",
            VaultError::Decryption(_) => "crypto.decrypt_failed",
            VaultError::Io(_) => "storage.io_failed",
            VaultError::Serialization(_) => "storage.serialization_failed",
            VaultError::InvalidId { .. } => "request.invalid_id",
            VaultError::Internal => "internal.unexpected",
        }
    }

    /// Allowlisted params for the wire. Identifiers, paths, names and detail
    /// are deliberately never converted into params.
    pub fn params(&self) -> BTreeMap<&'static str, ParamValue> {
        match self {
            VaultError::Validation(error) => error.params(),
            VaultError::InvalidId { argument } => {
                BTreeMap::from([("argument", ParamValue::String(argument.clone()))])
            }
            VaultError::SessionNone
            | VaultError::SessionExpired
            | VaultError::Throttled
            | VaultError::UserNotRegistered
            | VaultError::UserNotFound
            | VaultError::AuthenticationFailed
            | VaultError::VaultNotFound
            | VaultError::VaultLocked
            | VaultError::ItemNotFound
            | VaultError::Encryption(_)
            | VaultError::Decryption(_)
            | VaultError::Io(_)
            | VaultError::Serialization(_)
            | VaultError::Internal => BTreeMap::new(),
        }
    }

    /// True for an I/O, serialization, crypto or internal failure — a control
    /// failure rather than an expected outcome (F-27 / 16.3.4). Expected
    /// outcomes (authentication, validation, ownership, lock, session, id)
    /// are not "unexpected errors".
    pub fn is_unexpected(&self) -> bool {
        matches!(
            self,
            VaultError::Encryption(_)
                | VaultError::Decryption(_)
                | VaultError::Io(_)
                | VaultError::Serialization(_)
                | VaultError::Internal
        )
    }

    /// Raw diagnostic detail for stderr logging only. Never serialized.
    fn log_detail(&self) -> Option<String> {
        match self {
            VaultError::Encryption(detail) | VaultError::Decryption(detail) => Some(detail.clone()),
            VaultError::Io(error) => Some(error.to_string()),
            VaultError::Serialization(error) => Some(error.to_string()),
            VaultError::Internal => Some("unexpected internal failure".to_string()),
            _ => None,
        }
    }
}

impl From<VaultError> for ApiError {
    fn from(error: VaultError) -> Self {
        let api = ApiError::new(error.code(), error.params());
        if let Some(detail) = error.log_detail() {
            eprintln!("[error] {}: {}", api.code, detail);
        }
        api
    }
}

// VaultError is internal to the core, but serialising it still produces the
// same `{ code, params }` wire shape (without the logging side effect of
// `ApiError::from`) so an accidental direct serialisation cannot leak prose.
impl Serialize for VaultError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        ApiError::new(self.code(), self.params()).serialize(serializer)
    }
}

impl From<ValidationError> for VaultError {
    fn from(error: ValidationError) -> Self {
        VaultError::Validation(error)
    }
}

impl From<std::io::Error> for VaultError {
    fn from(error: std::io::Error) -> Self {
        VaultError::Io(error)
    }
}

impl From<serde_json::Error> for VaultError {
    fn from(error: serde_json::Error) -> Self {
        VaultError::Serialization(error)
    }
}

impl fmt::Display for VaultError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.code())
    }
}

impl std::error::Error for VaultError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            VaultError::Io(error) => Some(error),
            VaultError::Serialization(error) => Some(error),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn mapped(error: VaultError) -> (String, serde_json::Value) {
        let api = ApiError::from(error);
        let value = serde_json::to_value(&api).expect("ApiError serializes");
        (
            api.code.to_string(),
            value.get("params").cloned().expect("params always present"),
        )
    }

    /// rust:error-messages — every `VaultError` variant maps one-to-one to its
    /// documented stable code and allowlisted params.
    #[test]
    fn every_vault_error_variant_maps_to_expected_code_and_params() {
        let cases: Vec<(VaultError, &str, serde_json::Value)> = vec![
            (VaultError::SessionNone, "session.none", json!({})),
            (VaultError::SessionExpired, "session.expired", json!({})),
            (VaultError::Throttled, "auth.throttled", json!({})),
            (
                VaultError::UserNotRegistered,
                "user.not_registered",
                json!({}),
            ),
            (VaultError::UserNotFound, "user.not_found", json!({})),
            (
                VaultError::AuthenticationFailed,
                "auth.wrong_password",
                json!({}),
            ),
            (VaultError::VaultNotFound, "vault.not_found", json!({})),
            (VaultError::VaultLocked, "vault.locked", json!({})),
            (VaultError::ItemNotFound, "item.not_found", json!({})),
            (
                VaultError::Encryption("nonce detail".into()),
                "crypto.encrypt_failed",
                json!({}),
            ),
            (
                VaultError::Decryption("tag detail".into()),
                "crypto.decrypt_failed",
                json!({}),
            ),
            (
                VaultError::Io(std::io::Error::other("disk detail")),
                "storage.io_failed",
                json!({}),
            ),
            (
                VaultError::Serialization(
                    serde_json::from_str::<serde_json::Value>("{not json")
                        .expect_err("invalid JSON"),
                ),
                "storage.serialization_failed",
                json!({}),
            ),
            (
                VaultError::InvalidId {
                    argument: "vault_id".into(),
                },
                "request.invalid_id",
                json!({ "argument": "vault_id" }),
            ),
            (VaultError::Internal, "internal.unexpected", json!({})),
            (
                VaultError::Validation(ValidationError::CardExpiryRange {
                    min: 1,
                    max: 12,
                    value: 13,
                }),
                "validation.card_expiry_range",
                json!({ "min": 1, "max": 12, "value": 13 }),
            ),
            (
                VaultError::Validation(ValidationError::NoSecretFields),
                "validation.no_secret_fields",
                json!({}),
            ),
            (
                VaultError::Validation(ValidationError::UnknownSecretField {
                    field: "card_number".into(),
                }),
                "validation.unknown_secret_field",
                json!({ "field": "card_number" }),
            ),
            (
                VaultError::Validation(ValidationError::KindImmutable),
                "validation.kind_immutable",
                json!({}),
            ),
            (
                VaultError::Validation(ValidationError::AlreadyInVault),
                "validation.already_in_vault",
                json!({}),
            ),
            (
                VaultError::Validation(ValidationError::NoPassword),
                "validation.no_password",
                json!({}),
            ),
            (
                VaultError::Validation(ValidationError::TextTooLong {
                    field: "display_name".into(),
                    max: 256,
                }),
                "validation.too_long",
                json!({ "field": "display_name", "max": 256 }),
            ),
            (
                VaultError::Validation(ValidationError::TooManyTags { max: 32 }),
                "validation.too_many_tags",
                json!({ "max": 32 }),
            ),
            (
                VaultError::Validation(ValidationError::InvalidIcon),
                "validation.invalid_icon",
                json!({}),
            ),
            (
                VaultError::Validation(ValidationError::PasswordTooShort { min: 12 }),
                "validation.password_too_short",
                json!({ "min": 12 }),
            ),
            (
                VaultError::Validation(ValidationError::PasswordTooLong { max: 1024 }),
                "validation.password_too_long",
                json!({ "max": 1024 }),
            ),
            (
                VaultError::Validation(ValidationError::PasswordContext),
                "validation.password_context",
                json!({}),
            ),
            (
                VaultError::Validation(ValidationError::PasswordTooWeak),
                "validation.password_too_weak",
                json!({}),
            ),
            (
                VaultError::Validation(ValidationError::VaultTombstoneExists),
                "validation.vault_tombstone_exists",
                json!({}),
            ),
        ];

        for (error, expected_code, expected_params) in cases {
            assert_eq!(error.code(), expected_code, "unexpected code");
            let api = ApiError::from(error);
            let value = serde_json::to_value(&api).expect("ApiError serializes");
            assert_eq!(api.code, expected_code);
            assert_eq!(value["code"], json!(expected_code));
            assert_eq!(value["params"], expected_params);
        }
    }

    /// rust:error-messages — serialized errors have exactly `code` and
    /// `params`, params is always an object, and no `message` field exists.
    #[test]
    fn serialized_errors_have_only_code_and_always_present_params() {
        let api = ApiError::from(VaultError::Validation(ValidationError::CardExpiryRange {
            min: 1,
            max: 12,
            value: 13,
        }));
        let value = serde_json::to_value(&api).expect("serializes");
        let object = value.as_object().expect("error is an object");
        assert_eq!(object.len(), 2);
        assert!(object.contains_key("code"));
        assert!(object.contains_key("params"));
        assert!(!object.contains_key("message"));
        assert_eq!(
            object["params"],
            json!({ "min": 1, "max": 12, "value": 13 })
        );

        let empty =
            serde_json::to_value(ApiError::from(VaultError::VaultLocked)).expect("serializes");
        assert_eq!(empty, json!({ "code": "vault.locked", "params": {} }));
        assert!(!empty.as_object().unwrap().contains_key("message"));
    }

    /// rust:error-messages — every emitted param key is in the allowlist and
    /// every value is a string or number (never an object, array, bool or null).
    #[test]
    fn emitted_param_keys_are_allowlisted_and_values_are_scalar() {
        let errors = vec![
            VaultError::Validation(ValidationError::CardExpiryRange {
                min: 1,
                max: 12,
                value: 13,
            }),
            VaultError::Validation(ValidationError::UnknownSecretField {
                field: "password".into(),
            }),
            VaultError::Validation(ValidationError::TextTooLong {
                field: "note_body".into(),
                max: 100_000,
            }),
            VaultError::Validation(ValidationError::TooManyTags { max: 32 }),
            VaultError::Validation(ValidationError::PasswordTooShort { min: 12 }),
            VaultError::Validation(ValidationError::PasswordTooLong { max: 1024 }),
            VaultError::InvalidId {
                argument: "item_id".into(),
            },
        ];
        for error in errors {
            let api = ApiError::from(error);
            for (key, value) in &api.params {
                assert!(
                    ALLOWED_PARAM_KEYS.contains(key),
                    "non-allowlisted param key {key} for {}",
                    api.code
                );
                match value {
                    ParamValue::String(_) | ParamValue::Number(_) => {}
                }
            }
            let wire = serde_json::to_value(&api).expect("serializes");
            let params = wire["params"].as_object().expect("params object");
            for value in params.values() {
                assert!(
                    value.is_string() || value.is_number(),
                    "non-scalar param value {value:?} for {}",
                    api.code
                );
            }
        }
    }

    /// rust:error-messages — identifiers, paths, names and raw detail never
    /// appear on the wire; they remain available in `Debug`/`source()`.
    #[test]
    fn wire_errors_never_leak_detail_paths_ids_or_secrets() {
        let id = uuid::Uuid::new_v4().to_string();
        let secret_path = r"C:\Users\alice\AppData\Roaming\lockr\vaults\private.vault";
        let errors = vec![
            (
                VaultError::Io(std::io::Error::new(
                    std::io::ErrorKind::PermissionDenied,
                    secret_path,
                )),
                secret_path,
            ),
            (
                VaultError::Serialization(
                    serde_json::from_str::<serde_json::Value>("{not json")
                        .expect_err("invalid JSON"),
                ),
                "line 1",
            ),
            (
                VaultError::Encryption("nonce detail".into()),
                "nonce detail",
            ),
            (VaultError::Decryption("tag detail".into()), "tag detail"),
            (VaultError::VaultNotFound, &id),
            (VaultError::ItemNotFound, &id),
            (VaultError::UserNotRegistered, &id),
            (VaultError::UserNotFound, &id),
        ];

        for (error, secret) in errors {
            let debug = format!("{error:?}");
            let wire = serde_json::to_string(&ApiError::from(error)).expect("serializes");
            assert!(!wire.contains("Users"), "wire leaked a path: {wire}");
            assert!(!wire.contains("alice"), "wire leaked a name: {wire}");
            assert!(!wire.contains("AppData"), "wire leaked a path: {wire}");
            assert!(!wire.contains("detail"), "wire leaked raw detail: {wire}");
            assert!(!wire.contains(&id), "wire leaked an identifier: {wire}");
            assert!(
                !wire.contains("message"),
                "wire has a message field: {wire}"
            );
            assert!(!wire.contains(secret) || secret.is_empty());
            // The raw detail is intentionally still present in Debug.
            if secret == secret_path {
                assert!(debug.contains("alice") && debug.contains("private.vault"));
            } else if secret.ends_with("detail") {
                assert!(debug.contains(secret), "Debug lost detail: {debug}");
            } else if secret == "line 1" {
                assert!(debug.contains("line") && debug.contains("column"));
            }
        }
    }

    #[test]
    fn unexpected_failures_are_classified_consistently() {
        for unexpected in [
            VaultError::Encryption("encrypt detail".into()),
            VaultError::Decryption("decrypt detail".into()),
            VaultError::Io(std::io::Error::other("disk detail")),
            VaultError::Serialization(
                serde_json::from_str::<serde_json::Value>("{not json").expect_err("invalid JSON"),
            ),
            VaultError::Internal,
        ] {
            assert!(
                unexpected.is_unexpected(),
                "{} should be unexpected",
                unexpected.code()
            );
        }

        for expected in [
            VaultError::SessionNone,
            VaultError::SessionExpired,
            VaultError::Throttled,
            VaultError::UserNotRegistered,
            VaultError::UserNotFound,
            VaultError::AuthenticationFailed,
            VaultError::VaultNotFound,
            VaultError::VaultLocked,
            VaultError::ItemNotFound,
            VaultError::Validation(ValidationError::NoPassword),
            VaultError::InvalidId {
                argument: "vault_id".into(),
            },
        ] {
            assert!(
                !expected.is_unexpected(),
                "{} should not be unexpected",
                expected.code()
            );
        }
    }

    #[test]
    fn mapped_helper_parses_wire_shape() {
        let (code, params) = mapped(VaultError::InvalidId {
            argument: "vault_id".into(),
        });
        assert_eq!(code, "request.invalid_id");
        assert_eq!(params, json!({ "argument": "vault_id" }));
    }
}
