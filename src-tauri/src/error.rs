use std::fmt;

/// Every error that can cross the IPC boundary.
///
/// The variants keep their raw detail (paths, serde line/column, identifiers)
/// so `Debug` and the error source chain stay useful while diagnosing a
/// failure. `Display` is the UI-facing surface: it carries a stable code and a
/// generic message only, so no filesystem path, parser detail or identifier
/// reaches the renderer (F-29 / ASVS 16.5.1).
#[derive(Debug)]
pub enum VaultError {
    NotFound(String),

    ItemNotFound(String),

    UserNotFound(String),

    InvalidId(uuid::Error),

    AuthenticationFailed,

    VaultLocked,

    SessionExpired,

    Encryption(String),

    Decryption(String),

    Io(std::io::Error),

    Serialization(serde_json::Error),

    Validation(String),
}

impl VaultError {
    /// Stable code and UI-safe message for one variant. Keeping them in one
    /// match means a new variant cannot acquire a code without a message (or
    /// vice versa).
    fn parts(&self) -> (&'static str, &str) {
        match self {
            VaultError::NotFound(_) => ("vault_not_found", "Vault not found"),
            VaultError::ItemNotFound(_) => ("item_not_found", "Item not found"),
            VaultError::UserNotFound(_) => ("user_not_found", "User not found"),
            VaultError::InvalidId(_) => ("invalid_id", "Invalid id"),
            VaultError::AuthenticationFailed => {
                ("authentication_failed", "Wrong master password")
            }
            VaultError::VaultLocked => ("vault_locked", "Vault is locked"),
            VaultError::SessionExpired => ("session_expired", "session expired"),
            VaultError::Encryption(_) => ("encryption_failed", "Could not encrypt data"),
            VaultError::Decryption(_) => ("decryption_failed", "Could not decrypt data"),
            VaultError::Io(_) => ("io_error", "A filesystem error occurred"),
            VaultError::Serialization(_) => {
                ("serialization_error", "Stored data could not be read")
            }
            // Validation text is written for the User. It may name a field key
            // but never a secret value; the caller-supplied value is bounded
            // before any message is built (G7).
            VaultError::Validation(message) => ("validation_error", message.as_str()),
        }
    }

    /// Stable, machine-readable code for the renderer.
    pub fn code(&self) -> &'static str {
        self.parts().0
    }

    /// Codes that describe an unexpected failure - a control failure - rather
    /// than an expected outcome. Kept beside `parts()` so a new variant is
    /// classified where its code is defined, and both the variant-side and
    /// message-side checks read the same list.
    const UNEXPECTED_CODES: [&'static str; 4] = [
        "io_error",
        "serialization_error",
        "encryption_failed",
        "decryption_failed",
    ];

    /// True for an I/O, serialization or crypto failure. Authentication,
    /// validation, ownership, lock, session and id errors are expected
    /// outcomes, not "unexpected errors" (F-27 / 16.3.4).
    pub fn is_unexpected(&self) -> bool {
        Self::UNEXPECTED_CODES.contains(&self.code())
    }

    /// The class name for a coded command message (`<code>: <message>`), or
    /// `None` for an expected outcome or a message that is not in the coded
    /// form. Only the code before the first colon is considered, so the
    /// message body - which may name a field or an id - is never the class.
    pub fn unexpected_code(message: &str) -> Option<&'static str> {
        let code = message.split(':').next()?;
        Self::UNEXPECTED_CODES
            .iter()
            .copied()
            .find(|class| *class == code)
    }

    /// The UI-safe message. Variant detail is deliberately not interpolated;
    /// validation text is the one exception because it is written for the User.
    pub fn message(&self) -> &str {
        self.parts().1
    }
}

impl fmt::Display for VaultError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code(), self.message())
    }
}

impl std::error::Error for VaultError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            VaultError::Io(error) => Some(error),
            VaultError::Serialization(error) => Some(error),
            VaultError::InvalidId(error) => Some(error),
            _ => None,
        }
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

impl From<uuid::Error> for VaultError {
    fn from(error: uuid::Error) -> Self {
        VaultError::InvalidId(error)
    }
}

// Tauri requires errors returned from commands to be serializable.
// This converts any VaultError into the same code-and-message string Display
// produces, so the renderer never receives raw io/serde/path detail.
impl serde::Serialize for VaultError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(self.to_string().as_ref())
    }
}

#[cfg(test)]
mod tests {
    use super::VaultError;

    /// rust:auth-logging — the unexpected-class list covers control failures
    /// only, and the message-side lookup reads the same list as the
    /// variant-side check (F-27 / 16.3.4).
    #[test]
    fn unexpected_classes_cover_control_failures_only() {
        let io = VaultError::Io(std::io::Error::other("disk detail"));
        assert!(io.is_unexpected());
        assert_eq!(
            VaultError::unexpected_code(&io.to_string()),
            Some("io_error")
        );

        for expected in [
            VaultError::AuthenticationFailed,
            VaultError::VaultLocked,
            VaultError::SessionExpired,
            VaultError::NotFound("id".into()),
            VaultError::Validation("field".into()),
        ] {
            assert!(
                !expected.is_unexpected(),
                "{expected} was classified as an unexpected failure"
            );
            assert_eq!(
                VaultError::unexpected_code(&expected.to_string()),
                None,
                "the message-side lookup disagreed for {expected}"
            );
        }
    }
}
