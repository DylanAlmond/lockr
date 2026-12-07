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
