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

use crate::{ItemFilter, NewItemData, SecretInput, ValidationError, VaultError};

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

/// Reject a string longer than `max`, naming the field identifier but never
/// the value.
pub fn text(value: &str, field: &str, max: usize) -> Result<(), VaultError> {
    if within_limit(value, max) {
        Ok(())
    } else {
        Err(VaultError::Validation(ValidationError::TextTooLong {
            field: field.to_string(),
            max,
        }))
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
        return Err(VaultError::Validation(ValidationError::TooManyTags {
            max: MAX_TAGS_PER_ITEM,
        }));
    }
    for tag in values {
        text(tag, "tag", MAX_TAG_LENGTH)?;
    }
    Ok(())
}

/// Bounds a vault name and colour before creation or update.
pub fn vault(name: &str, color: &str) -> Result<(), VaultError> {
    text(name, "vault_name", MAX_VAULT_NAME_LENGTH)?;
    text(color, "vault_colour", MAX_COLOR_LENGTH)
}

/// Bounds the profile fields the renderer may set.
pub fn profile(name: Option<&str>, color: Option<&str>) -> Result<(), VaultError> {
    optional_text(name, "profile_name", MAX_PROFILE_NAME_LENGTH)?;
    optional_text(color, "profile_colour", MAX_COLOR_LENGTH)
}

/// Bounds a secret field key before it is compared with the kind allowlist.
/// This keeps an unknown but huge key out of the validation error params.
pub fn field_key(value: &str) -> Result<(), VaultError> {
    text(value, "field_key", MAX_FIELD_KEY_LENGTH)
}

/// Bounds one secret value.
pub fn secret_value(value: &str) -> Result<(), VaultError> {
    text(value, "secret_value", MAX_SECRET_VALUE_LENGTH)
}

/// Bounds a UUID-shaped argument before `Uuid::parse_str` scans it.
pub fn uuid(value: &str) -> Result<(), VaultError> {
    text(value, "id", MAX_ID_LENGTH)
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
            text(&account.username, "username", MAX_ACCOUNT_USERNAME_LENGTH)?;
            optional_text(account.email.as_deref(), "email", MAX_EMAIL_LENGTH)?;
        }
        NewItemData::Note(note) => {
            optional_text(note.title.as_deref(), "note_title", MAX_NOTE_TITLE_LENGTH)?;
            text(&note.body, "note_body", MAX_NOTE_BODY_LENGTH)?;
        }
        NewItemData::Card(card) => {
            text(
                &card.cardholder_name,
                "cardholder_name",
                MAX_CARDHOLDER_NAME_LENGTH,
            )?;
            optional_text(card.brand.as_deref(), "card_brand", MAX_CARD_BRAND_LENGTH)?;
        }
        NewItemData::Identity(identity) => {
            text(
                &identity.full_name,
                "full_name",
                MAX_IDENTITY_FULL_NAME_LENGTH,
            )?;
            optional_text(identity.email.as_deref(), "email", MAX_EMAIL_LENGTH)?;
            optional_text(identity.phone.as_deref(), "phone", MAX_PHONE_LENGTH)?;
            optional_text(
                identity.address_line1.as_deref(),
                "address_line1",
                MAX_ADDRESS_LINE_LENGTH,
            )?;
            optional_text(
                identity.address_line2.as_deref(),
                "address_line2",
                MAX_ADDRESS_LINE_LENGTH,
            )?;
            optional_text(identity.city.as_deref(), "city", MAX_CITY_LENGTH)?;
            optional_text(
                identity.postal_code.as_deref(),
                "postal_code",
                MAX_POSTAL_CODE_LENGTH,
            )?;
            optional_text(identity.country.as_deref(), "country", MAX_COUNTRY_LENGTH)?;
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
    optional_text(display_name, "display_name", MAX_DISPLAY_NAME_LENGTH)?;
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
    optional_text(display_name, "display_name", MAX_DISPLAY_NAME_LENGTH)?;
    if let Some(tags) = tags {
        self::tags(tags)?;
    }
    optional_text(color, "colour", MAX_COLOR_LENGTH)?;
    if let Some(data) = data {
        new_item(data)?;
    }
    Ok(())
}

/// Bounds an item filter before it drives a search.
pub fn filter(filter: &ItemFilter) -> Result<(), VaultError> {
    optional_text(
        filter.search_query.as_deref(),
        "search_query",
        MAX_SEARCH_QUERY_LENGTH,
    )?;
    if let Some(tags) = &filter.tags {
        self::tags(tags)?;
    }
    Ok(())
}

/// Bounds a master password before it reaches a KDF or the policy evaluator.
pub fn master_password(value: &str) -> Result<(), VaultError> {
    text(value, "master_password", MAX_MASTER_PASSWORD_LENGTH)
}

/// Bounds a password-strength meter input. Item passwords share the secret
/// value bound, so the meter cannot be driven with an unbounded string.
pub fn password_input(value: &str) -> Result<(), VaultError> {
    secret_value(value)
}
