use thiserror::Error;

#[derive(Error, Debug)]
pub enum VaultError {
    #[error("Vault not found")]
    NotFound(String),

    #[error("Item not found")]
    ItemNotFound(String),

    #[error("User not found")]
    UserNotFound(String),

    #[error("Wrong master password")]
    AuthenticationFailed,

    /// Blocked; the payload is a human-readable retry delay.
    #[error("Too many failed login attempts; try again in {0}")]
    TooManyAttempts(String),

    #[error("Vault is locked")]
    VaultLocked,

    #[error("Not authorised")]
    Unauthorised,

    /// The item has no value for the requested secret field. Distinct from a
    /// failed fetch, so 'not set' and 'fetch failed' are never conflated.
    #[error("This field has no value")]
    NoValue,

    #[error("Encryption failed")]
    Encryption(String),

    #[error("Decryption failed")]
    Decryption(String),

    /// The OS clipboard failed. The OS message stays in `Debug`; Display is
    /// what crosses IPC and is generic.
    #[error("Clipboard unavailable")]
    Clipboard(String),

    /// The path and OS message stay in `Debug`/`source`; Display is what
    /// crosses IPC and must not leak the filesystem layout.
    #[error("A filesystem operation failed")]
    Io(#[from] std::io::Error),

    #[error("The data format is invalid")]
    Serialization(#[from] serde_json::Error),

    #[error("Validation Error: {0}")]
    Validation(String),
}

impl VaultError {
    /// The class of an unexpected failure, for the operational log.
    ///
    /// `None` for errors the caller can act on (validation, authentication,
    /// not-found, lock, authorisation): those are expected and already
    /// surfaced to the UI.
    pub fn unexpected_class(&self) -> Option<&'static str> {
        match self {
            VaultError::Io(_) => Some("io"),
            VaultError::Serialization(_) => Some("serde"),
            VaultError::Encryption(_) => Some("encryption"),
            VaultError::Decryption(_) => Some("decryption"),
            _ => None,
        }
    }
}

// Tauri requires errors returned from commands to be serializable.
// This converts any VaultError into a generic, non-leaking string.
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
    use super::*;

    #[test]
    fn test_io_display_does_not_leak_the_path() {
        let error = VaultError::Io(std::io::Error::new(
            std::io::ErrorKind::NotFound,
            "C:\\Users\\alice\\lockr\\vaults\\secret.vault",
        ));

        let message = error.to_string();
        assert_eq!(message, "A filesystem operation failed");
        assert!(!message.contains("secret.vault"));
    }

    #[test]
    fn test_clipboard_display_is_generic_and_debug_keeps_the_os_detail() {
        let error = VaultError::Clipboard("os error 5: access denied".into());

        assert_eq!(error.to_string(), "Clipboard unavailable");
        assert!(
            format!("{error:?}").contains("access denied"),
            "the OS detail must stay in Debug"
        );
    }

    #[test]
    fn test_not_found_display_hides_the_identifier() {
        assert_eq!(
            VaultError::NotFound("0b4f4c2e-0000-0000-0000-000000000000".into()).to_string(),
            "Vault not found"
        );
        assert_eq!(
            VaultError::ItemNotFound("0b4f4c2e-0000-0000-0000-000000000000".into()).to_string(),
            "Item not found"
        );
        assert_eq!(
            VaultError::UserNotFound("0b4f4c2e-0000-0000-0000-000000000000".into()).to_string(),
            "User not found"
        );
    }
}
