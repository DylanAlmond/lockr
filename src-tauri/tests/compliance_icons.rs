//! Compliance checks for stored icon values (F-09).
//!
//! Each test names the checklist id it pins. These exercise the validator at
//! the single backend seam used by writes, loads and safe views.

use lockr_lib::icon::{normalize_icon, sanitize_icon, validate_icon};
use lockr_lib::VaultError;

const PNG_ICON: &str = "data:image/png;base64,iVBORw0KGgo=";
const WEBP_ICON: &str = "data:image/webp;base64,UklGRgAAAABXRUJQ";

fn assert_rejected(value: &str) {
    assert!(
        matches!(validate_icon(value), Err(VaultError::Validation(_))),
        "icon value was accepted but must be rejected: {value}"
    );
    assert_eq!(
        sanitize_icon(Some(value.to_string())),
        None,
        "sanitize_icon kept an unsafe value: {value}"
    );
}

/// rust:icon-scheme - only decodable PNG/WebP data URLs and app-relative paths
/// are accepted.
#[test]
fn rust_icon_scheme_accepts_only_documented_values() {
    for value in [PNG_ICON, WEBP_ICON, "/icons/github.png", "/assets/brand/logo.webp"] {
        assert!(
            validate_icon(value).is_ok(),
            "documented icon value was rejected: {value}"
        );
        assert_eq!(
            sanitize_icon(Some(value.to_string())).as_deref(),
            Some(value)
        );
    }
}

/// rust:icon-scheme - schemes, remote hosts, protocol-relative URLs, UNC
/// paths, malformed base64 and non-image payloads are rejected.
#[test]
fn rust_icon_scheme_rejects_unsafe_values() {
    for value in [
        "https://attacker.example/x.png",
        "http://attacker.example/x.png",
        "javascript:alert(1)",
        "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
        "//attacker.example/x.png",
        "\\\\attacker\\share\\x.png",
        "C:\\Users\\public\\x.png",
        "file:///etc/passwd",
        "/icons/../../secret.png",
        "/icons/%2e%2e/secret.png",
        "icons/github.png",
        "github",
        "",
        "data:image/png;base64,",
        "data:image/png;base64,not-base64!!!",
        // Decodes, but the bytes are not a PNG.
        "data:image/png;base64,aGVsbG8=",
        // Declared PNG, but the bytes are a WebP.
        "data:image/png;base64,UklGRgAAAABXRUJQ",
    ] {
        assert_rejected(value);
    }
}

/// rust:icon-scheme - a write accepts None or an empty string as "no icon" and
/// returns the validated value otherwise.
#[test]
fn rust_icon_scheme_normalizes_optional_values() {
    assert_eq!(normalize_icon(None).unwrap(), None);
    assert_eq!(normalize_icon(Some(String::new())).unwrap(), None);
    assert_eq!(
        normalize_icon(Some(PNG_ICON.to_string())).unwrap().as_deref(),
        Some(PNG_ICON)
    );
    assert!(normalize_icon(Some("https://attacker.example/x.png".to_string())).is_err());
}
