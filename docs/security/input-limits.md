# IPC input limits

F-17 / ASVS 1.3.3, 2.2.1. The trusted layer (`src-tauri/src/validation.rs`) enforces every
caller-supplied string length before a command body reads or mutates anything. The renderer mirrors
the same named constants in `src/util/limits.ts` for `maxlength` hints only; a direct `invoke` is
still checked in Rust.

Text lengths are counted in UTF-16 code units, which is what HTML `maxlength` and the renderer
count. The G3 icon limits are byte lengths (`str::len`) because they bound decoded payload size.
`rust:command-bounds` (`src-tauri/tests/compliance_bounds.rs`) accepts each limit and rejects one
unit over it, and fails if the form-facing renderer constants drift from the Rust ones.

## Limits table

This is the per-field maximum table G12 cites in the validation/authz matrix.

| Constant | Limit | Field class | Enforced at |
|---|---|---|---|
| `MAX_DISPLAY_NAME_LENGTH` | 256 | Item display name | `add_item`, `update_item` |
| `MAX_TAG_LENGTH` | 64 | One item or filter tag | `add_item` (none), `update_item`, `get_all_items` |
| `MAX_TAGS_PER_ITEM` | 32 | Tag count on an item or filter | `update_item`, `get_all_items` |
| `MAX_NOTE_TITLE_LENGTH` | 512 | Note title | `add_item`, `update_item` |
| `MAX_NOTE_BODY_LENGTH` | 100000 | Note body | `add_item`, `update_item` |
| `MAX_ACCOUNT_USERNAME_LENGTH` | 256 | Account username | `add_item`, `update_item` |
| `MAX_EMAIL_LENGTH` | 320 | Account or identity email | `add_item`, `update_item` |
| `MAX_CARDHOLDER_NAME_LENGTH` | 256 | Cardholder name | `add_item`, `update_item` |
| `MAX_CARD_BRAND_LENGTH` | 64 | Card brand | `add_item`, `update_item` |
| `MAX_IDENTITY_FULL_NAME_LENGTH` | 256 | Identity full name | `add_item`, `update_item` |
| `MAX_PHONE_LENGTH` | 64 | Identity phone | `add_item`, `update_item` |
| `MAX_ADDRESS_LINE_LENGTH` | 512 | One identity address line | `add_item`, `update_item` |
| `MAX_CITY_LENGTH` | 128 | Identity city | `add_item`, `update_item` |
| `MAX_POSTAL_CODE_LENGTH` | 32 | Identity postal code | `add_item`, `update_item` |
| `MAX_COUNTRY_LENGTH` | 128 | Identity country | `add_item`, `update_item` |
| `MAX_SECRET_VALUE_LENGTH` | 4096 | One secret value; password-meter input | `add_item`, `update_item_secret`, `get_item_password_strength`, `get_password_strength` |
| `MAX_FIELD_KEY_LENGTH` | 64 | Secret field key | `add_item`, `get_item_secret`, `copy_item_secret`, `update_item_secret` |
| `MAX_ID_LENGTH` | 64 | UUID-shaped vault/item/user/argument | every command that parses an id (`parse_uuid`) |
| `MAX_VAULT_NAME_LENGTH` | 128 | Vault name | `create_vault`, `update_vault` |
| `MAX_PROFILE_NAME_LENGTH` | 128 | Profile name | `register_user`, `update_profile` |
| `MAX_COLOR_LENGTH` | 32 | Profile or vault colour | `create_vault`, `update_vault`, `update_profile` |
| `MAX_SEARCH_QUERY_LENGTH` | 256 | Item filter search string | `get_all_items` |
| `MAX_MASTER_PASSWORD_LENGTH` | 1024 | Master password | `register_user`, `login_user`, `delete_vault`, `check_master_password` |
| `icon::MAX_ICON_LENGTH` | 524288 | Stored icon value (existing G3 bound) | `icon::icon_for_write` |
| `icon::MAX_APP_RELATIVE_PATH_LENGTH` | 1024 | App-relative icon path (existing G3 bound) | `icon::validate_icon` |

## URLs

There is no caller-supplied item URL field in the current schema. Icon values are the only
URL-shaped input: G3's validator accepts only a decodable PNG/WebP data URL or an app-relative path
and bounds the whole value with `MAX_ICON_LENGTH` before decoding. A future URL field must add a
constant to this table and a check in `validation.rs`.

## Enforcement notes

- **No partial write.** `add_item`, `update_item`, `update_item_secret`, `create_vault`,
  `update_vault` and `update_profile` validate the complete supplied payload before the mutable
  borrow, so a rejected value writes nothing and does not mark a vault dirty.
- **Unknown field keys stay small.** The field key is length-checked before the kind allowlist
  lookup, so an unknown but huge key cannot be echoed back in the validation error.
- **Credentials.** Registration applies the master-password policy, which now carries a maximum
  rule. Login and re-authentication reject an oversize candidate with the generic wrong-password
  error before Argon2 runs. The pre-auth evaluator returns a rejected evaluation without running
  zxcvbn when the candidate is over the limit. A profile created before G7 with a master password
  over 1024 characters would fail closed at login; no such profile is known, and the minimum-length
  rule remains a character count so existing short-passphrase behaviour is unchanged.
- **Renderer.** `maxlength` on the shared `ItemField`, note textareas, tag input, vault/profile
  forms and the auth views uses the constants in `src/util/limits.ts`. The backend remains
  authoritative.
