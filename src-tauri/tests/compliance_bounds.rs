//! Compliance checks for IPC input bounds (F-17 / ASVS 1.3.3, 2.2.1).
//!
//! The manager-level "no partial write" checks live next to the manager
//! (`src-tauri/src/vault_manager.rs` and `user_manager.rs`); these tests pin
//! the public validators, the G3 icon bounds and the renderer parity of the
//! named constants.

use lockr_lib::icon::{validate_icon, MAX_APP_RELATIVE_PATH_LENGTH, MAX_ICON_LENGTH};
use lockr_lib::validation;
use lockr_lib::{ItemFilter, NewItemData, SecretInput};

fn at(max: usize) -> String {
    "a".repeat(max)
}

fn over(max: usize) -> String {
    "a".repeat(max + 1)
}

fn note(title: Option<String>, body: String) -> NewItemData {
    NewItemData::Note(lockr_lib::NoteData { title, body })
}

fn account(username: String, email: Option<String>) -> NewItemData {
    NewItemData::Account(lockr_lib::AccountData { username, email })
}

fn card(cardholder: String, brand: Option<String>) -> NewItemData {
    NewItemData::Card(lockr_lib::CardData {
        cardholder_name: cardholder,
        expiry_month: 1,
        expiry_year: 2030,
        brand,
    })
}

fn identity_with(field: &str, value: Option<String>) -> NewItemData {
    let mut data = lockr_lib::IdentityData {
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

fn filter(query: Option<String>, tags: Option<Vec<String>>) -> ItemFilter {
    ItemFilter {
        vault_id: None,
        favourite_only: None,
        tags,
        search_query: query,
    }
}

/// rust:command-bounds - every public field class accepts the boundary and
/// rejects one UTF-16 unit over it.
#[test]
fn rust_command_bounds_rejects_one_unit_over_each_limit() {
    assert!(validation::text(
        &at(validation::MAX_DISPLAY_NAME_LENGTH),
        "Display name",
        validation::MAX_DISPLAY_NAME_LENGTH
    )
    .is_ok());
    assert!(validation::text(
        &over(validation::MAX_DISPLAY_NAME_LENGTH),
        "Display name",
        validation::MAX_DISPLAY_NAME_LENGTH
    )
    .is_err());

    // A non-BMP character counts as two UTF-16 units, as HTML does.
    assert_eq!(validation::length_in_utf16_units("😀"), 2);
    assert!(!validation::within_limit("😀", 1));
    assert!(validation::within_limit("😀", 2));

    let valid_note = note(None, "body".into());
    assert!(validation::item_create(
        Some(&at(validation::MAX_DISPLAY_NAME_LENGTH)),
        &valid_note,
        None
    )
    .is_ok());
    assert!(validation::item_create(
        Some(&over(validation::MAX_DISPLAY_NAME_LENGTH)),
        &valid_note,
        None
    )
    .is_err());

    assert!(validation::new_item(&note(
        Some(at(validation::MAX_NOTE_TITLE_LENGTH)),
        "body".into()
    ))
    .is_ok());
    assert!(validation::new_item(&note(
        Some(over(validation::MAX_NOTE_TITLE_LENGTH)),
        "body".into()
    ))
    .is_err());
    assert!(validation::new_item(&note(None, at(validation::MAX_NOTE_BODY_LENGTH))).is_ok());
    assert!(validation::new_item(&note(None, over(validation::MAX_NOTE_BODY_LENGTH))).is_err());

    assert!(
        validation::new_item(&account(at(validation::MAX_ACCOUNT_USERNAME_LENGTH), None)).is_ok()
    );
    assert!(validation::new_item(&account(
        over(validation::MAX_ACCOUNT_USERNAME_LENGTH),
        None
    ))
    .is_err());
    assert!(validation::new_item(&account(
        "alice".into(),
        Some(at(validation::MAX_EMAIL_LENGTH))
    ))
    .is_ok());
    assert!(validation::new_item(&account(
        "alice".into(),
        Some(over(validation::MAX_EMAIL_LENGTH))
    ))
    .is_err());

    assert!(validation::new_item(&card(at(validation::MAX_CARDHOLDER_NAME_LENGTH), None)).is_ok());
    assert!(
        validation::new_item(&card(over(validation::MAX_CARDHOLDER_NAME_LENGTH), None)).is_err()
    );
    assert!(validation::new_item(&card(
        "Alice".into(),
        Some(at(validation::MAX_CARD_BRAND_LENGTH))
    ))
    .is_ok());
    assert!(validation::new_item(&card(
        "Alice".into(),
        Some(over(validation::MAX_CARD_BRAND_LENGTH))
    ))
    .is_err());

    for (field, max) in [
        ("full_name", validation::MAX_IDENTITY_FULL_NAME_LENGTH),
        ("email", validation::MAX_EMAIL_LENGTH),
        ("phone", validation::MAX_PHONE_LENGTH),
        ("address_line1", validation::MAX_ADDRESS_LINE_LENGTH),
        ("address_line2", validation::MAX_ADDRESS_LINE_LENGTH),
        ("city", validation::MAX_CITY_LENGTH),
        ("postal_code", validation::MAX_POSTAL_CODE_LENGTH),
        ("country", validation::MAX_COUNTRY_LENGTH),
    ] {
        assert!(
            validation::new_item(&identity_with(field, Some(at(max)))).is_ok(),
            "identity {field} at the limit was rejected"
        );
        assert!(
            validation::new_item(&identity_with(field, Some(over(max)))).is_err(),
            "identity {field} one over the limit was accepted"
        );
    }

    assert!(validation::item_update(
        Some(&at(validation::MAX_DISPLAY_NAME_LENGTH)),
        None,
        None,
        None
    )
    .is_ok());
    assert!(validation::item_update(
        Some(&over(validation::MAX_DISPLAY_NAME_LENGTH)),
        None,
        None,
        None
    )
    .is_err());
    assert!(
        validation::item_update(None, Some(&[at(validation::MAX_TAG_LENGTH)]), None, None).is_ok()
    );
    assert!(
        validation::item_update(None, Some(&[over(validation::MAX_TAG_LENGTH)]), None, None)
            .is_err()
    );
    assert!(validation::item_update(
        None,
        Some(&vec!["tag".to_string(); validation::MAX_TAGS_PER_ITEM]),
        None,
        None
    )
    .is_ok());
    assert!(validation::item_update(
        None,
        Some(&vec!["tag".to_string(); validation::MAX_TAGS_PER_ITEM + 1]),
        None,
        None
    )
    .is_err());
    assert!(
        validation::item_update(None, None, Some(&at(validation::MAX_COLOR_LENGTH)), None).is_ok()
    );
    assert!(
        validation::item_update(None, None, Some(&over(validation::MAX_COLOR_LENGTH)), None)
            .is_err()
    );
    assert!(validation::item_update(None, None, None, Some(&valid_note)).is_ok());

    assert!(validation::secret_value(&at(validation::MAX_SECRET_VALUE_LENGTH)).is_ok());
    assert!(validation::secret_value(&over(validation::MAX_SECRET_VALUE_LENGTH)).is_err());
    assert!(validation::field_key(&at(validation::MAX_FIELD_KEY_LENGTH)).is_ok());
    assert!(validation::field_key(&over(validation::MAX_FIELD_KEY_LENGTH)).is_err());

    let valid_secret = SecretInput {
        key: "password".into(),
        value: at(validation::MAX_SECRET_VALUE_LENGTH),
    };
    let oversize_secret = SecretInput {
        key: "password".into(),
        value: over(validation::MAX_SECRET_VALUE_LENGTH),
    };
    assert!(validation::secret_input(&valid_secret).is_ok());
    assert!(validation::secret_input(&oversize_secret).is_err());

    assert!(validation::vault(&at(validation::MAX_VAULT_NAME_LENGTH), "#6240BF").is_ok());
    assert!(validation::vault(&over(validation::MAX_VAULT_NAME_LENGTH), "#6240BF").is_err());
    assert!(validation::vault("Vault", &at(validation::MAX_COLOR_LENGTH)).is_ok());
    assert!(validation::vault("Vault", &over(validation::MAX_COLOR_LENGTH)).is_err());
    assert!(validation::profile(Some(&at(validation::MAX_PROFILE_NAME_LENGTH)), None).is_ok());
    assert!(validation::profile(Some(&over(validation::MAX_PROFILE_NAME_LENGTH)), None).is_err());
    assert!(validation::profile(None, Some(&at(validation::MAX_COLOR_LENGTH))).is_ok());
    assert!(validation::profile(None, Some(&over(validation::MAX_COLOR_LENGTH))).is_err());

    assert!(validation::master_password(&at(validation::MAX_MASTER_PASSWORD_LENGTH)).is_ok());
    assert!(validation::master_password(&over(validation::MAX_MASTER_PASSWORD_LENGTH)).is_err());
    assert!(validation::password_input(&at(validation::MAX_SECRET_VALUE_LENGTH)).is_ok());
    assert!(validation::password_input(&over(validation::MAX_SECRET_VALUE_LENGTH)).is_err());
    assert!(validation::uuid(&at(validation::MAX_ID_LENGTH)).is_ok());
    assert!(validation::uuid(&over(validation::MAX_ID_LENGTH)).is_err());

    assert!(
        validation::filter(&filter(Some(at(validation::MAX_SEARCH_QUERY_LENGTH)), None)).is_ok()
    );
    assert!(validation::filter(&filter(
        Some(over(validation::MAX_SEARCH_QUERY_LENGTH)),
        None
    ))
    .is_err());
    assert!(validation::filter(&filter(
        None,
        Some(vec!["tag".into(); validation::MAX_TAGS_PER_ITEM])
    ))
    .is_ok());
    assert!(validation::filter(&filter(
        None,
        Some(vec!["tag".into(); validation::MAX_TAGS_PER_ITEM + 1])
    ))
    .is_err());

    // G3's icon validator is the bound for the only URL-shaped field. Its
    // limits are byte counts, not UTF-16 units.
    let icon_path_at_limit = format!("/{}", "a".repeat(MAX_APP_RELATIVE_PATH_LENGTH - 1));
    assert!(validate_icon(&icon_path_at_limit).is_ok());
    let icon_path_over = format!("/{}", "a".repeat(MAX_APP_RELATIVE_PATH_LENGTH));
    assert!(validate_icon(&icon_path_over).is_err());
    let icon_data_over = format!("data:image/png;base64,{}", "A".repeat(MAX_ICON_LENGTH));
    assert!(validate_icon(&icon_data_over).is_err());
}

/// rust:command-bounds - the renderer `maxlength` hint mirrors the trusted
/// constants. A drift fails this test instead of silently disagreeing.
#[test]
fn rust_command_bounds_match_renderer_limits() {
    const RENDERER_LIMITS: &str = include_str!("../../src/util/limits.ts");

    fn renderer_limit(name: &str) -> usize {
        let prefix = format!("export const {name} = ");
        RENDERER_LIMITS
            .lines()
            .find_map(|line| {
                line.trim()
                    .strip_prefix(prefix.as_str())
                    .and_then(|rest| rest.trim_end_matches(';').replace('_', "").parse().ok())
            })
            .unwrap_or_else(|| panic!("renderer limit {name} is missing or not a number"))
    }

    let pairs = [
        (
            "MAX_DISPLAY_NAME_LENGTH",
            validation::MAX_DISPLAY_NAME_LENGTH,
        ),
        ("MAX_TAG_LENGTH", validation::MAX_TAG_LENGTH),
        ("MAX_TAGS_PER_ITEM", validation::MAX_TAGS_PER_ITEM),
        ("MAX_NOTE_TITLE_LENGTH", validation::MAX_NOTE_TITLE_LENGTH),
        ("MAX_NOTE_BODY_LENGTH", validation::MAX_NOTE_BODY_LENGTH),
        (
            "MAX_ACCOUNT_USERNAME_LENGTH",
            validation::MAX_ACCOUNT_USERNAME_LENGTH,
        ),
        ("MAX_EMAIL_LENGTH", validation::MAX_EMAIL_LENGTH),
        (
            "MAX_CARDHOLDER_NAME_LENGTH",
            validation::MAX_CARDHOLDER_NAME_LENGTH,
        ),
        ("MAX_CARD_BRAND_LENGTH", validation::MAX_CARD_BRAND_LENGTH),
        (
            "MAX_IDENTITY_FULL_NAME_LENGTH",
            validation::MAX_IDENTITY_FULL_NAME_LENGTH,
        ),
        ("MAX_PHONE_LENGTH", validation::MAX_PHONE_LENGTH),
        (
            "MAX_ADDRESS_LINE_LENGTH",
            validation::MAX_ADDRESS_LINE_LENGTH,
        ),
        ("MAX_CITY_LENGTH", validation::MAX_CITY_LENGTH),
        ("MAX_POSTAL_CODE_LENGTH", validation::MAX_POSTAL_CODE_LENGTH),
        ("MAX_COUNTRY_LENGTH", validation::MAX_COUNTRY_LENGTH),
        (
            "MAX_SECRET_VALUE_LENGTH",
            validation::MAX_SECRET_VALUE_LENGTH,
        ),
        ("MAX_FIELD_KEY_LENGTH", validation::MAX_FIELD_KEY_LENGTH),
        ("MAX_VAULT_NAME_LENGTH", validation::MAX_VAULT_NAME_LENGTH),
        (
            "MAX_PROFILE_NAME_LENGTH",
            validation::MAX_PROFILE_NAME_LENGTH,
        ),
        ("MAX_COLOR_LENGTH", validation::MAX_COLOR_LENGTH),
        (
            "MAX_SEARCH_QUERY_LENGTH",
            validation::MAX_SEARCH_QUERY_LENGTH,
        ),
        (
            "MAX_MASTER_PASSWORD_LENGTH",
            validation::MAX_MASTER_PASSWORD_LENGTH,
        ),
    ];

    for (name, expected) in pairs {
        assert_eq!(
            renderer_limit(name),
            expected,
            "renderer limit {name} disagrees with src-tauri/src/validation.rs"
        );
    }
}
