//! Icon value validation (F-09).
//!
//! An icon is vault- or profile-controlled data. It must never be allowed to
//! become a network fetch, so the stored value is restricted to:
//!
//! - `data:image/png;base64,...` or `data:image/webp;base64,...` whose bytes
//!   actually decode and match the declared image signature; or
//! - an app-root-relative path such as `/icons/github.png` (same origin).
//!
//! Everything else — schemes, remote hosts, protocol-relative URLs, UNC
//! paths, malformed base64 and non-image payloads — is rejected. Writes reject
//! an invalid value; loads sanitise it to `None` so a tampered or imported
//! vault cannot carry a remote URL into the renderer.

use base64::{engine::general_purpose::STANDARD as BASE64, Engine};

use crate::{ValidationError, VaultError};

/// PNG file signature (`\x89PNG\r\n\x1a\n`).
const PNG_MAGIC: &[u8] = &[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/// WebP files start with `RIFF`, four length bytes, then `WEBP`.
const RIFF_MAGIC: &[u8] = b"RIFF";
const WEBP_MAGIC: &[u8] = b"WEBP";

const PNG_DATA_PREFIX: &str = "data:image/png;base64,";
const WEBP_DATA_PREFIX: &str = "data:image/webp;base64,";

/// Upper bound for a stored icon string. A re-encoded 128x128 PNG is far
/// below this; the limit keeps a tampered vault from forcing unbounded base64
/// decoding.
pub const MAX_ICON_LENGTH: usize = 512 * 1024;

/// Upper bound for an app-relative icon path.
pub const MAX_APP_RELATIVE_PATH_LENGTH: usize = 1024;

fn invalid(_reason: &str) -> VaultError {
    VaultError::Validation(ValidationError::InvalidIcon)
}

/// Validate a stored icon value. `Ok(())` means it is safe to expose.
pub fn validate_icon(value: &str) -> Result<(), VaultError> {
    if value.is_empty() {
        return Err(invalid("empty value"));
    }
    if value.len() > MAX_ICON_LENGTH {
        return Err(invalid("value is too large"));
    }

    if let Some(payload) = value.strip_prefix(PNG_DATA_PREFIX) {
        return validate_data_url_payload(payload, true);
    }

    if let Some(payload) = value.strip_prefix(WEBP_DATA_PREFIX) {
        return validate_data_url_payload(payload, false);
    }

    if value.starts_with("data:") {
        return Err(invalid("only PNG and WebP data URLs are allowed"));
    }

    if is_safe_app_relative_path(value) {
        Ok(())
    } else {
        Err(invalid(
            "neither an image data URL nor an app-relative path",
        ))
    }
}

fn validate_data_url_payload(payload: &str, is_png: bool) -> Result<(), VaultError> {
    if payload.is_empty() {
        return Err(invalid("empty base64 payload"));
    }

    let bytes = BASE64
        .decode(payload)
        .map_err(|_| invalid("malformed base64"))?;

    let is_declared_image = if is_png {
        bytes.starts_with(PNG_MAGIC)
    } else {
        bytes.len() >= 12 && bytes.starts_with(RIFF_MAGIC) && &bytes[8..12] == WEBP_MAGIC
    };

    if is_declared_image {
        Ok(())
    } else {
        Err(invalid("payload is not the declared image format"))
    }
}

/// A path is app-relative only when it starts with a single `/`, has no empty,
/// `.` or `..` segments, and contains only conservative path characters. This
/// rejects protocol-relative `//host`, UNC `\\host`, Windows drive paths and
/// percent-encoded traversal.
fn is_safe_app_relative_path(value: &str) -> bool {
    if value.len() > MAX_APP_RELATIVE_PATH_LENGTH || !value.starts_with('/') {
        return false;
    }

    let rest = &value[1..];
    if rest.is_empty() {
        return false;
    }

    rest.split('/').all(|segment| {
        !segment.is_empty()
            && segment != "."
            && segment != ".."
            && segment
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    })
}

/// Sanitise a value loaded from disk or a safe-view boundary. Anything invalid
/// becomes `None`; an empty string also means "no icon".
pub fn sanitize_icon(value: Option<String>) -> Option<String> {
    value
        .filter(|v| !v.is_empty())
        .filter(|v| validate_icon(v).is_ok())
}

/// Validate an optional value on a write path. `None` and an empty string both
/// mean "no icon".
pub fn icon_for_write(value: Option<String>) -> Result<Option<String>, VaultError> {
    match value {
        Some(v) if v.is_empty() => Ok(None),
        Some(v) => {
            validate_icon(&v)?;
            Ok(Some(v))
        }
        None => Ok(None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_a_path_with_an_empty_segment() {
        assert!(!is_safe_app_relative_path("//host/x.png"));
        assert!(!is_safe_app_relative_path("/icons//x.png"));
    }

    #[test]
    fn rejects_backslashes_and_percent_escapes() {
        assert!(!is_safe_app_relative_path("/icons\\x.png"));
        assert!(!is_safe_app_relative_path("/icons/%2e%2e/x.png"));
    }
}
