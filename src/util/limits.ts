/**
 * Renderer mirrors of the trusted-layer input bounds in
 * `src-tauri/src/validation.rs`. The Rust constants are authoritative; these
 * values only drive HTML `maxlength` hints. `rust:command-bounds`
 * (`src-tauri/tests/compliance_bounds.rs`) fails if the two lists drift.
 *
 * Lengths are UTF-16 code units, matching HTML `maxlength`.
 */
export const MAX_DISPLAY_NAME_LENGTH = 256;
export const MAX_TAG_LENGTH = 64;
export const MAX_TAGS_PER_ITEM = 32;
export const MAX_NOTE_TITLE_LENGTH = 512;
export const MAX_NOTE_BODY_LENGTH = 100_000;
export const MAX_ACCOUNT_USERNAME_LENGTH = 256;
export const MAX_EMAIL_LENGTH = 320;
export const MAX_CARDHOLDER_NAME_LENGTH = 256;
export const MAX_CARD_BRAND_LENGTH = 64;
export const MAX_IDENTITY_FULL_NAME_LENGTH = 256;
export const MAX_PHONE_LENGTH = 64;
export const MAX_ADDRESS_LINE_LENGTH = 512;
export const MAX_CITY_LENGTH = 128;
export const MAX_POSTAL_CODE_LENGTH = 32;
export const MAX_COUNTRY_LENGTH = 128;
export const MAX_SECRET_VALUE_LENGTH = 4096;
export const MAX_FIELD_KEY_LENGTH = 64;
export const MAX_VAULT_NAME_LENGTH = 128;
export const MAX_PROFILE_NAME_LENGTH = 128;
export const MAX_COLOR_LENGTH = 32;
export const MAX_SEARCH_QUERY_LENGTH = 256;
export const MAX_MASTER_PASSWORD_LENGTH = 1024;

/**
 * Renderer-only: the largest value an AlertModal may ask the user to type.
 * Confirmation values are a note title (512), an item display name (256), an
 * item kind label (256) or a profile name (128). It never crosses IPC.
 */
export const MAX_CONFIRMATION_VALUE_LENGTH = 512;
