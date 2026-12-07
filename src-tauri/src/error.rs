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
    /// Stable, machine-readable code for the renderer.
    pub fn code(&self) -> &'static str {
        match self {
            VaultError::NotFound(_) => "vault_not_found",
            VaultError::ItemNotFound(_) => "item_not_found",
            VaultError::UserNotFound(_) => "user_not_found",
            VaultError::AuthenticationFailed => "authentication_failed",
            VaultError::VaultLocked => "vault_locked",
            VaultError::SessionExpired => "session_expired",
            VaultError::Encryption(_) => "encryption_failed",
            VaultError::Decryption(_) => "decryption_failed",
            VaultError::Io(_) => "io_error",
            VaultError::Serialization(_) => "serialization_error",
            VaultError::Validation(_) => "validation_error",
        }
    }

    /// The UI-safe message. Variant detail is deliberately not interpolated;
    /// validation text is the one exception because it is written for the User
    /// and names a field, never a value.
    pub fn message(&self) -> &str {
        match self {
            VaultError::NotFound(_) => "Vault not found",
            VaultError::ItemNotFound(_) => "Item not found",
            VaultError::UserNotFound(_) => "User not found",
            VaultError::AuthenticationFailed => "Wrong master password",
            VaultError::VaultLocked => "Vault is locked",
            VaultError::SessionExpired => "session expired",
            VaultError::Encryption(_) => "Could not encrypt data",
            VaultError::Decryption(_) => "Could not decrypt data",
            VaultError::Io(_) => "A filesystem error occurred",
            VaultError::Serialization(_) => "Stored data could not be read",
            VaultError::Validation(message) => message,
        }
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
