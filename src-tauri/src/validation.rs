//! IPC input length bounds (F-17 / ASVS 1.3.3, 2.2.1).
//!
//! The renderer shows `maxlength` hints from `src/util/limits.ts`, but the
//! trusted layer is authoritative: every caller-supplied string is checked
//! here before a command body reads or mutates anything. The constants are
//! named so the G12 validation/authz matrix can cite one table
//! (`docs/security/input-limits.md`) rather than repeating literals.
//!
//! Length is counted in UTF-16 code units, which is what HTML `maxlength`
//! and the renderer count. ASCII is one unit, so a boundary test can use
//! `"a".repeat(MAX)` and `"a".repeat(MAX + 1)` without surprises.

use crate::{ItemFilter, NewItemData, SecretInput, VaultError};

/// Item display name (`VaultItem::display_name`).
pub const MAX_DISPLAY_NAME_LENGTH: usize = 256;

/// One item tag (`VaultItem::tags` entry).
pub const MAX_TAG_LENGTH: usize = 64;

/// Number of tags on one item, or in one `ItemFilter`.
pub const MAX_TAGS_PER_ITEM: usize = 32;

/// Note title (`NoteData::title`).
pub const MAX_NOTE_TITLE_LENGTH: usize = 512;

/// Note body (`NoteData::body`).
pub const MAX_NOTE_BODY_LENGTH: usize = 100_000;

/// Account username (`AccountData::username`).
pub const MAX_ACCOUNT_USERNAME_LENGTH: usize = 256;

/// Email in account or identity data.
pub const MAX_EMAIL_LENGTH: usize = 320;

/// Cardholder name (`CardData::cardholder_name`).
pub const MAX_CARDHOLDER_NAME_LENGTH: usize = 256;

/// Card brand (`CardData::brand`).
pub const MAX_CARD_BRAND_LENGTH: usize = 64;

/// Identity full name (`IdentityData::full_name`).
pub const MAX_IDENTITY_FULL_NAME_LENGTH: usize = 256;

/// Identity phone number (`IdentityData::phone`).
pub const MAX_PHONE_LENGTH: usize = 64;

/// One identity address line.
pub const MAX_ADDRESS_LINE_LENGTH: usize = 512;

/// Identity city (`IdentityData::city`).
pub const MAX_CITY_LENGTH: usize = 128;

/// Identity postal code (`IdentityData::postal_code`).
pub const MAX_POSTAL_CODE_LENGTH: usize = 32;

/// Identity country (`IdentityData::country`).
pub const MAX_COUNTRY_LENGTH: usize = 128;

/// One secret value (`SecretField::value` / `SecretInput::value`).
pub const MAX_SECRET_VALUE_LENGTH: usize = 4_096;

/// Secret field key (`SecretField::key` / a command's `field_key`).
pub const MAX_FIELD_KEY_LENGTH: usize = 64;

/// A UUID argument as sent by the renderer. The canonical form is 36
/// characters; the larger bound accepts the parser's simple/braced forms
/// while still rejecting an unbounded scan.
pub const MAX_ID_LENGTH: usize = 64;

/// Vault name (`Vault::name`).
pub const MAX_VAULT_NAME_LENGTH: usize = 128;

/// Profile name (`User::name`).
pub const MAX_PROFILE_NAME_LENGTH: usize = 128;

/// Profile or vault colour (a hex string today, bounded as text).
pub const MAX_COLOR_LENGTH: usize = 32;

/// `ItemFilter::search_query`.
pub const MAX_SEARCH_QUERY_LENGTH: usize = 256;

/// Master password, for registration, login and re-authentication.
pub const MAX_MASTER_PASSWORD_LENGTH: usize = 1_024;

/// Number of UTF-16 code units, matching HTML `maxlength`.
pub fn length_in_utf16_units(value: &str) -> usize {
    value.encode_utf16().count()
}

/// Whether `value` fits `max` UTF-16 code units.
pub fn within_limit(value: &str, max: usize) -> bool {
    length_in_utf16_units(value) <= max
}

/// Whether `value` is too long for `max`.
pub fn exceeds_limit(value: &str, max: usize) -> bool {
    !within_limit(value, max)
}

/// Reject a string longer than `max`, naming the field but never the value.
pub fn text(value: &str, field: &str, max: usize) -> Result<(), VaultError> {
    if within_limit(value, max) {
        Ok(())
    } else {
        Err(VaultError::Validation(format!(
            "{field} must be at most {max} characters"
        )))
    }
}

/// Reject an optional string longer than `max`.
pub fn optional_text(value: Option<&str>, field: &str, max: usize) -> Result<(), VaultError> {
    match value {
        Some(value) => text(value, field, max),
        None => Ok(()),
    }
}

/// Bounds a tag list: count first, then each entry. An empty list is valid.
pub fn tags(values: &[String]) -> Result<(), VaultError> {
    if values.len() > MAX_TAGS_PER_ITEM {
        return Err(VaultError::Validation(format!(
            "An item may have at most {MAX_TAGS_PER_ITEM} tags"
        )));
    }
    for tag in values {
        text(tag, "Tag", MAX_TAG_LENGTH)?;
    }
    Ok(())
}

/// Bounds a vault name and colour before creation or update.
pub fn vault(name: &str, color: &str) -> Result<(), VaultError> {
    text(name, "Vault name", MAX_VAULT_NAME_LENGTH)?;
    text(color, "Vault colour", MAX_COLOR_LENGTH)
}

/// Bounds the profile fields the renderer may set.
pub fn profile(name: Option<&str>, color: Option<&str>) -> Result<(), VaultError> {
    optional_text(name, "Profile name", MAX_PROFILE_NAME_LENGTH)?;
    optional_text(color, "Profile colour", MAX_COLOR_LENGTH)
}

/// Bounds a secret field key before it is compared with the kind allowlist.
/// This keeps an unknown but huge key out of the validation error message.
pub fn field_key(value: &str) -> Result<(), VaultError> {
    text(value, "Secret field key", MAX_FIELD_KEY_LENGTH)
}

/// Bounds one secret value.
pub fn secret_value(value: &str) -> Result<(), VaultError> {
    text(value, "Secret value", MAX_SECRET_VALUE_LENGTH)
}

/// Bounds a UUID-shaped argument before `Uuid::parse_str` scans it.
pub fn uuid(value: &str) -> Result<(), VaultError> {
    text(value, "Id", MAX_ID_LENGTH)
}

/// Bounds one newly submitted secret field.
pub fn secret_input(input: &SecretInput) -> Result<(), VaultError> {
    field_key(&input.key)?;
    secret_value(&input.value)
}

/// Bounds every string in a kind payload. Each field class has its own
/// maximum, and the whole payload is checked before any item is mutated.
pub fn new_item(data: &NewItemData) -> Result<(), VaultError> {
    match data {
        NewItemData::Account(account) => {
            text(&account.username, "Username", MAX_ACCOUNT_USERNAME_LENGTH)?;
            optional_text(account.email.as_deref(), "Email", MAX_EMAIL_LENGTH)?;
        }
        NewItemData::Note(note) => {
            optional_text(note.title.as_deref(), "Note title", MAX_NOTE_TITLE_LENGTH)?;
            text(&note.body, "Note body", MAX_NOTE_BODY_LENGTH)?;
        }
        NewItemData::Card(card) => {
            text(
                &card.cardholder_name,
                "Cardholder name",
                MAX_CARDHOLDER_NAME_LENGTH,
            )?;
            optional_text(card.brand.as_deref(), "Card brand", MAX_CARD_BRAND_LENGTH)?;
        }
        NewItemData::Identity(identity) => {
            text(
                &identity.full_name,
                "Full name",
                MAX_IDENTITY_FULL_NAME_LENGTH,
            )?;
            optional_text(identity.email.as_deref(), "Email", MAX_EMAIL_LENGTH)?;
            optional_text(identity.phone.as_deref(), "Phone", MAX_PHONE_LENGTH)?;
            optional_text(
                identity.address_line1.as_deref(),
                "Address line 1",
                MAX_ADDRESS_LINE_LENGTH,
            )?;
            optional_text(
                identity.address_line2.as_deref(),
                "Address line 2",
                MAX_ADDRESS_LINE_LENGTH,
            )?;
            optional_text(identity.city.as_deref(), "City", MAX_CITY_LENGTH)?;
            optional_text(
                identity.postal_code.as_deref(),
                "Postal code",
                MAX_POSTAL_CODE_LENGTH,
            )?;
            optional_text(identity.country.as_deref(), "Country", MAX_COUNTRY_LENGTH)?;
        }
    }
    Ok(())
}

/// Bounds an item creation payload, including its initial secret fields.
pub fn item_create(
    display_name: Option<&str>,
    data: &NewItemData,
    secrets: Option<&[SecretInput]>,
) -> Result<(), VaultError> {
    optional_text(display_name, "Display name", MAX_DISPLAY_NAME_LENGTH)?;
    new_item(data)?;
    if let Some(secrets) = secrets {
        for input in secrets {
            secret_input(input)?;
        }
    }
    Ok(())
}

/// Bounds an item update payload. `None` means "leave unchanged".
pub fn item_update(
    display_name: Option<&str>,
    tags: Option<&[String]>,
    color: Option<&str>,
    data: Option<&NewItemData>,
) -> Result<(), VaultError> {
    optional_text(display_name, "Display name", MAX_DISPLAY_NAME_LENGTH)?;
    if let Some(tags) = tags {
        self::tags(tags)?;
    }
    optional_text(color, "Colour", MAX_COLOR_LENGTH)?;
    if let Some(data) = data {
        new_item(data)?;
    }
    Ok(())
}

/// Bounds an item filter before it drives a search.
pub fn filter(filter: &ItemFilter) -> Result<(), VaultError> {
    optional_text(
        filter.search_query.as_deref(),
        "Search query",
        MAX_SEARCH_QUERY_LENGTH,
    )?;
    if let Some(tags) = &filter.tags {
        self::tags(tags)?;
    }
    Ok(())
}

/// Bounds a master password before it reaches a KDF or the policy evaluator.
pub fn master_password(value: &str) -> Result<(), VaultError> {
    text(value, "Master password", MAX_MASTER_PASSWORD_LENGTH)
}

/// Bounds a password-strength meter input. Item passwords share the secret
/// value bound, so the meter cannot be driven with an unbounded string.
pub fn password_input(value: &str) -> Result<(), VaultError> {
    secret_value(value)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(max: usize) -> String {
        "a".repeat(max)
    }

    fn over(max: usize) -> String {
        "a".repeat(max + 1)
    }

    fn note(title: Option<String>, body: String) -> NewItemData {
        NewItemData::Note(crate::NoteData { title, body })
    }

    fn account(username: String, email: Option<String>) -> NewItemData {
        NewItemData::Account(crate::AccountData { username, email })
    }

    fn card(cardholder: String, brand: Option<String>) -> NewItemData {
        NewItemData::Card(crate::CardData {
            cardholder_name: cardholder,
            expiry_month: 1,
            expiry_year: 2030,
            brand,
        })
    }

    fn identity_with(field: &str, value: Option<String>) -> NewItemData {
        let mut data = crate::IdentityData {
            full_name: "Alice".into(),
            email: None,
            phone: None,
            address_line1: None,
            address_line2: None,
            city: None,
            postal_code: None,
            country: None,
        };
        match field {
            "full_name" => data.full_name = value.unwrap_or_default(),
            "email" => data.email = value,
            "phone" => data.phone = value,
            "address_line1" => data.address_line1 = value,
            "address_line2" => data.address_line2 = value,
            "city" => data.city = value,
            "postal_code" => data.postal_code = value,
            "country" => data.country = value,
            other => panic!("unknown identity field {other}"),
        }
        NewItemData::Identity(data)
    }

    fn filter_(query: Option<String>, tags: Option<Vec<String>>) -> Result<(), VaultError> {
        filter(&ItemFilter {
            vault_id: None,
            favourite_only: None,
            tags,
            search_query: query,
        })
    }

    /// rust:command-bounds - the generic helper accepts the limit and rejects
    /// one UTF-16 unit over it.
    #[test]
    fn text_accepts_the_boundary_and_rejects_one_unit_over() {
        assert!(text(
            &at(MAX_DISPLAY_NAME_LENGTH),
            "Display name",
            MAX_DISPLAY_NAME_LENGTH
        )
        .is_ok());
        assert!(text(
            &over(MAX_DISPLAY_NAME_LENGTH),
            "Display name",
            MAX_DISPLAY_NAME_LENGTH
        )
        .is_err());

        // A non-BMP character counts as two UTF-16 units, as HTML does.
        assert_eq!(length_in_utf16_units("😀"), 2);
        assert!(!within_limit("😀", 1));
        assert!(within_limit("😀", 2));
    }

    /// rust:command-bounds - the display name and every kind field class are
    /// bounded at creation.
    #[test]
    fn new_item_bounds_each_field_class() {
        let valid_note = note(None, "body".into());
        assert!(item_create(Some(&at(MAX_DISPLAY_NAME_LENGTH)), &valid_note, None).is_ok());
        assert!(item_create(Some(&over(MAX_DISPLAY_NAME_LENGTH)), &valid_note, None).is_err());

        assert!(new_item(&note(Some(at(MAX_NOTE_TITLE_LENGTH)), "body".into())).is_ok());
        assert!(new_item(&note(Some(over(MAX_NOTE_TITLE_LENGTH)), "body".into())).is_err());
        assert!(new_item(&note(None, at(MAX_NOTE_BODY_LENGTH))).is_ok());
        assert!(new_item(&note(None, over(MAX_NOTE_BODY_LENGTH))).is_err());

        assert!(new_item(&account(at(MAX_ACCOUNT_USERNAME_LENGTH), None)).is_ok());
        assert!(new_item(&account(over(MAX_ACCOUNT_USERNAME_LENGTH), None)).is_err());
        assert!(new_item(&account("alice".into(), Some(at(MAX_EMAIL_LENGTH)))).is_ok());
        assert!(new_item(&account("alice".into(), Some(over(MAX_EMAIL_LENGTH)))).is_err());

        assert!(new_item(&card(at(MAX_CARDHOLDER_NAME_LENGTH), None)).is_ok());
        assert!(new_item(&card(over(MAX_CARDHOLDER_NAME_LENGTH), None)).is_err());
        assert!(new_item(&card("Alice".into(), Some(at(MAX_CARD_BRAND_LENGTH)))).is_ok());
        assert!(new_item(&card("Alice".into(), Some(over(MAX_CARD_BRAND_LENGTH)))).is_err());

        for (field, max) in [
            ("full_name", MAX_IDENTITY_FULL_NAME_LENGTH),
            ("email", MAX_EMAIL_LENGTH),
            ("phone", MAX_PHONE_LENGTH),
            ("address_line1", MAX_ADDRESS_LINE_LENGTH),
            ("address_line2", MAX_ADDRESS_LINE_LENGTH),
            ("city", MAX_CITY_LENGTH),
            ("postal_code", MAX_POSTAL_CODE_LENGTH),
            ("country", MAX_COUNTRY_LENGTH),
        ] {
            assert!(
                new_item(&identity_with(field, Some(at(max)))).is_ok(),
                "identity {field} at the limit was rejected"
            );
            assert!(
                new_item(&identity_with(field, Some(over(max)))).is_err(),
                "identity {field} one over the limit was accepted"
            );
        }
    }

    /// rust:command-bounds - update metadata (display name, tags, colour) is
    /// bounded, and a tag list is also bounded by count.
    #[test]
    fn item_update_bounds_metadata_and_tags() {
        let valid_note = note(None, "body".into());

        assert!(item_update(Some(&at(MAX_DISPLAY_NAME_LENGTH)), None, None, None).is_ok());
        assert!(item_update(Some(&over(MAX_DISPLAY_NAME_LENGTH)), None, None, None).is_err());
        assert!(item_update(None, Some(&[at(MAX_TAG_LENGTH)]), None, None).is_ok());
        assert!(item_update(None, Some(&[over(MAX_TAG_LENGTH)]), None, None).is_err());
        assert!(item_update(
            None,
            Some(&vec!["tag".to_string(); MAX_TAGS_PER_ITEM]),
            None,
            None
        )
        .is_ok());
        assert!(item_update(
            None,
            Some(&vec!["tag".to_string(); MAX_TAGS_PER_ITEM + 1]),
            None,
            None
        )
        .is_err());
        assert!(item_update(None, None, Some(&at(MAX_COLOR_LENGTH)), None).is_ok());
        assert!(item_update(None, None, Some(&over(MAX_COLOR_LENGTH)), None).is_err());
        assert!(item_update(None, None, None, Some(&valid_note)).is_ok());
    }

    /// rust:command-bounds - secret values and keys are bounded before the
    /// allowlist lookup, so the error text stays small.
    #[test]
    fn secret_fields_are_bounded() {
        assert!(secret_value(&at(MAX_SECRET_VALUE_LENGTH)).is_ok());
        assert!(secret_value(&over(MAX_SECRET_VALUE_LENGTH)).is_err());
        assert!(field_key(&at(MAX_FIELD_KEY_LENGTH)).is_ok());
        assert!(field_key(&over(MAX_FIELD_KEY_LENGTH)).is_err());

        let valid = SecretInput {
            key: "password".into(),
            value: at(MAX_SECRET_VALUE_LENGTH),
        };
        let invalid = SecretInput {
            key: "password".into(),
            value: over(MAX_SECRET_VALUE_LENGTH),
        };
        assert!(secret_input(&valid).is_ok());
        assert!(secret_input(&invalid).is_err());
    }

    /// rust:command-bounds - vault and profile fields share the same gate.
    #[test]
    fn vault_and_profile_fields_are_bounded() {
        assert!(vault(&at(MAX_VAULT_NAME_LENGTH), "#6240BF").is_ok());
        assert!(vault(&over(MAX_VAULT_NAME_LENGTH), "#6240BF").is_err());
        assert!(vault("Vault", &at(MAX_COLOR_LENGTH)).is_ok());
        assert!(vault("Vault", &over(MAX_COLOR_LENGTH)).is_err());

        assert!(profile(Some(&at(MAX_PROFILE_NAME_LENGTH)), None).is_ok());
        assert!(profile(Some(&over(MAX_PROFILE_NAME_LENGTH)), None).is_err());
        assert!(profile(None, Some(&at(MAX_COLOR_LENGTH))).is_ok());
        assert!(profile(None, Some(&over(MAX_COLOR_LENGTH))).is_err());
    }

    /// rust:command-bounds - the master password, the password-meter input and
    /// the filter's search string and tags are bounded.
    #[test]
    fn credentials_and_filters_are_bounded() {
        assert!(master_password(&at(MAX_MASTER_PASSWORD_LENGTH)).is_ok());
        assert!(master_password(&over(MAX_MASTER_PASSWORD_LENGTH)).is_err());
        assert!(password_input(&at(MAX_SECRET_VALUE_LENGTH)).is_ok());
        assert!(password_input(&over(MAX_SECRET_VALUE_LENGTH)).is_err());
        assert!(uuid(&at(MAX_ID_LENGTH)).is_ok());
        assert!(uuid(&over(MAX_ID_LENGTH)).is_err());

        assert!(filter_(Some(at(MAX_SEARCH_QUERY_LENGTH)), None).is_ok());
        assert!(filter_(Some(over(MAX_SEARCH_QUERY_LENGTH)), None).is_err());
        assert!(filter_(None, Some(vec!["tag".into(); MAX_TAGS_PER_ITEM])).is_ok());
        assert!(filter_(None, Some(vec!["tag".into(); MAX_TAGS_PER_ITEM + 1])).is_err());
    }
}
