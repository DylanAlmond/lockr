# Command matrix

F-16 / ASVS 2.1.1, 2.3.2 and 8.1.1. This is the written record of every application command, who can
call it, what it accepts, what it validates and what authorisation it applies. Before G12 the answer
lived only in the code, which is why F-12 and F-14 were not obvious.

It is the companion to `input-limits.md` (the G7 field maxima) and `../archive/security/1.2.0/findings.md` F-16.

## 1. Caller model

Lockr 1.3.0 has one window, `main`, one capability, `default`, and one renderer. Every one of the 35
commands is granted to that window, so the **caller is always the renderer in `main`**. The renderer
is treated as compromisable (threat model R1): it may invoke any command with any arguments. The
command body, not the UI, is the trust boundary.

The allowlist lives in `src-tauri/build.rs` (`COMMANDS`) and is granted to the `default` capability
in `src-tauri/capabilities/default.json` as bare `allow-*` permissions. Tauri 2.11's ACL runtime is
the enforcement point once the app manifest is present (framework citation; the manual denied
invoke was performed on 2026-12-08 and rejected, see `compliance-tests.md` §6). `static:command-scope` asserts that
`COMMANDS`, `generate_handler!` and the capability agree.

**Scope:** the single window is granted all 35 commands. The allowlist does not reduce today's
renderer-to-command blast radius; it makes the surface explicit and fail-closed for a command added
without a grant. Narrower per-window surfaces need new windows or capabilities, which are out of
scope for 1.3.0.

## 2. Enforcement layers

A command may be unauthenticated by design (the pre-login set); every other command passes the
layers below in order.

| Layer | What it enforces | Where |
|---|---|---|
| **Command allowlist** | Only the 35 listed commands are callable, and only from the granted `main` capability | `build.rs` `COMMANDS`; `capabilities/default.json`; `static:command-scope` |
| **Typed deserialisation** | Arguments are concrete serde types, not `serde_json::Value`; a wrong shape is rejected before the body runs | `#[tauri::command]` signatures; `static:command-validation` |
| **Session boundary** | Every authenticated command checks the idle (15 min) and absolute (8 h) deadlines through `with_session`; expiry tears the session down before returning `session expired` | `commands.rs` `with_session`/`require_session`; `session.rs` |
| **Authentication / teardown** | Login is throttled installation-wide; registration applies the master-password policy; login, registration and profile switch run the shared teardown before adopting new credentials | `login_throttle.rs`; `password_policy.rs`; `ManagerState::end_session` |
| **Ownership ACL** | Every vault/item/secret command proves `vault_id ∈ active_user.vault_ids` before touching the unlocked map; bulk reads are filtered and `get_item_by_id` resolves the item's vault first | `owned_vault`; `require_owned`; `UserManager::active_vault_ids`; `rust:ownership` |
| **Input bounds** | Every caller-supplied string has a named maximum in `validation.rs`, checked before any mutation; ids are bounded before parsing | `validation.rs`; `input-limits.md`; `rust:command-bounds` |
| **Kind / field rules** | Secret field keys are checked against the item kind; card expiry is 1–12; icons must be a decodable PNG/WebP data URL or an app-relative path; item kind cannot change | `allowed_secret_keys`; `vault_manager.rs`; `icon.rs`; `rust:secret-kind`; `rust:icon-scheme` |
| **Error surface / logging** | Errors cross IPC as `<code>: <generic message>`; denial and error classes are logged with ids/classes only; no path, id, secret or parser detail | `error.rs`; `logging.rs`; `rust:error-messages`; `rust:auth-logging` |

### 2.1 The access-control list

`User.vault_ids` in the profile JSON is the only ACL for vaults. A session has one active User; the
caller identity is that User, not an id supplied by the renderer. `UserManager::active_vault_ids`
reads the list for each authorised command, and `owned_vault` parses the supplied id and rejects it
unless the list contains it. A foreign vault and a missing vault return the same not-found error, so
the command is not an ownership oracle. A denial is logged as `denied user=… vault=…`.

No command accepts a caller-supplied user id for an authenticated operation. `get_user_by_id` is the
only user-id command and is pre-login by design; it returns `SafeUser` only (F-30).

## 3. Pre-login commands

Reachable before a User logs in. They return safe views or static policy, or own their authentication
rules. None touches the unlocked vault map.

| Command | Caller / session | Authorisation | Input validation | Effects / notes |
|---|---|---|---|---|
| `get_users` | `default`/`main`; pre-login | None; every profile is offered to the picker | No arguments | Returns `SafeUser` only. A corrupt profile is skipped and the class `profile_parse` is logged |
| `register_user` | `default`/`main`; pre-login | None; creates a new profile | `name` ≤ 128 UTF-16; master-password policy: ≥ 12 **characters**, ≤ 1024 UTF-16, zxcvbn score ≥ 3 (of 4), not based on the name or product terms | Validates before the teardown, so a rejection leaves the current session intact. On success ends any prior session, creates the profile and its default vault, then starts the session. Returns the owned unlocked vaults |
| `login_user` | `default`/`main`; pre-login | None; the password is the verifier | `id` bounded to 64 and parsed as a UUID; `master_password` ≤ 1024 before Argon2 | Ends the prior session first. Installation-wide throttle: five consecutive failures within 15 min lock all profiles for 5 min, then 10, then the 15-min cap; success resets; a locked attempt never calls the verifier. Returns the owned unlocked vaults |
| `get_user_by_id` | `default`/`main`; pre-login | None; any profile may be read | `id` bounded to 64 and parsed as a UUID | Returns `SafeUser` only; `encrypted_secret_key` and `vault_ids` never cross IPC |
| `get_password_strength` | `default`/`main`; pre-login | None; no state | `password` ≤ 4096 UTF-16 | Returns the zxcvbn estimate; no value in the result |
| `check_master_password` | `default`/`main`; pre-login | None; advisory only | `name` and `password`; an oversize name is clamped to `""` for the advisory path, an oversize password (≤ 1024) is rejected without running zxcvbn | Returns rule identifiers, thresholds, stable strength/feedback codes and a structured policy error (`{ code, params }`); no prose crosses IPC. The enforcement point remains `register_user`/`UserManager::register` |
| `get_login_throttle` | `default`/`main`; pre-login | None; read-only | No arguments | Returns the installation-wide retry window (`locked`, `retryAfterSecs`) only; no profile ids, secrets or prose |
| `get_session_policy` | `default`/`main`; pre-login | None; static policy | No arguments | Returns 900 s idle / 28 800 s absolute; the renderer keeps no fallback copy |

## 4. Session and vault commands

`with_session` enforces both deadlines before the body runs. Every `vault_id` command calls
`owned_vault`, which parses the id and resolves `active_user.vault_ids` before touching the unlocked
map.

| Command | Caller / session | Authorisation | Input validation | Effects / notes |
|---|---|---|---|---|
| `get_user` | `default`/`main`; session required | Active User only | No arguments | Returns `SafeUser`; no profile id argument |
| `update_profile` | `default`/`main`; session required | Active User only | `name` ≤ 128 UTF-16, `color` ≤ 32, `icon` passes the icon validator (PNG/WebP data URL ≤ 512 KiB, or an app-relative path ≤ 1024 bytes) | Writes the profile only after all supplied fields validate; a rejected icon writes nothing |
| `logout` | `default`/`main`; no live session needed | Idempotent teardown | No arguments | Flushes the active User's dirty vaults, locks every vault, zeroizes the cached password and key, clears the active User and the session clock, and clears a still-matching clipboard secret |
| `delete_user` | `default`/`main`; session required | Active User only | No arguments | Clears credentials, session and tracked clipboard first, then removes the active profile file. It does **not** delete the User's vault files or unlock anything first |
| `list_vault_ids` | `default`/`main`; session required | Active User only | No arguments | Returns only the active User's `vault_ids` (the ACL) |
| `get_unlocked_vaults` | `default`/`main`; session required | Active User only | No arguments | Returns safe views for unlocked vaults, filtered to the active User's ACL |
| `create_vault` | `default`/`main`; session required | Active User only; fails if no active User | `name` ≤ 128 UTF-16; `color` ≤ 32 | Creates the encrypted file, derives the vault key, adds the vault to the active User's ACL. No caller-supplied owner |
| `get_vault_by_id` | `default`/`main`; session required | `vault_id` must be in the ACL | `vault_id` bounded to 64 and parsed | Returns a `SafeVault`; a foreign or missing vault is the same not-found error |
| `unlock_vault` | `default`/`main`; session required | `vault_id` must be in the ACL | `vault_id` bounded and parsed | Uses the cached master password and secret key; returns a `SafeVault` |
| `lock_vault` | `default`/`main`; session required | Optional `vault_id` must be in the ACL | `vault_id` bounded and parsed when present | `None` locks every vault; locking one does not end the session |
| `update_vault` | `default`/`main`; session required | `vault_id` must be in the ACL | `vault_id` bounded and parsed; `name` ≤ 128, `color` ≤ 32 | Explicit fields only; validates before mutation; autosave/flush rules apply |
| `delete_vault` | `default`/`main`; session required | `vault_id` must be in the ACL **and** the active User's master password re-verified | `vault_id` bounded and parsed; `master_password` ≤ 1024 and verified fresh without mutating the session | Renames the encrypted file to `<id>.vault.deleted` (no unlink, ADR-0002) and removes the id from the ACL. Every failure is one generic message |
| `get_item_password_strength` | `default`/`main`; session required | `vault_id` must be in the ACL | `vault_id` bounded and parsed; `item_id` bounded and parsed; the stored password field is ≤ 4096 | Returns an entropy estimate; no value or field content |
| `flush_vault` | `default`/`main`; session required | `vault_id` must be in the ACL | `vault_id` bounded and parsed | Writes the vault if dirty; atomic temp + fsync + rename |
| `flush_all` | `default`/`main`; session required | Active User only | No arguments | Flushes dirty vaults from the active User's ACL |
| `set_autosave` | `default`/`main`; session required | Active User only | `enabled` is a boolean | Changes only the manager's autosave flag |
| `is_vault_dirty` | `default`/`main`; session required | `vault_id` must be in the ACL | `vault_id` bounded and parsed | Read-only dirty flag |
| `touch_session` | `default`/`main`; session required | Active User only | No arguments | Records renderer interaction as activity; an expired session is not revived (`session expired`) |

## 5. Item and secret commands

All require a live session. The vault id is parsed and checked against the ACL before any item is
looked up. Item ids are bounded and parsed. The item kind cannot be changed by an update.

| Command | Caller / session | Authorisation | Input validation | Effects / notes |
|---|---|---|---|---|
| `add_item` | `default`/`main`; session required | `vault_id` must be in the ACL | `display_name` optional ≤ 256 UTF-16; `icon` passes the icon validator; `data` is a tagged `Account`/`Note`/`Card`/`Identity` payload with per-kind text maxima; card `expiry_month` 1–12; each secret key ≤ 64 and must be legal for the kind (account: `password`; card: `card_number`, `security_code`, `pin`; note/identity: none); each secret value ≤ 4096 | Bounds the whole payload before the kind match or any mutation. A secret-less kind with a secret input is rejected. Returns a `SafeItem` |
| `update_item` | `default`/`main`; session required | `vault_id` must be in the ACL | `vault_id` and `item_id` bounded and parsed; `display_name` ≤ 256; `icon` validator; `favourite` boolean; `tags` ≤ 32 entries each ≤ 64; `color` ≤ 32; `data` optional and must match the current kind | Explicit named fields only. Ids, timestamps, `vault_id` and the ACL are not caller-settable. Validates every supplied field before mutating any; a kind change is rejected. Returns a `SafeItem` |
| `delete_item` | `default`/`main`; session required | `vault_id` must be in the ACL | `vault_id` and `item_id` bounded and parsed | Deletes the item and its secret entry, then autosaves/flushes per policy |
| `move_item` | `default`/`main`; session required | Source **and** target `vault_id` must be in the ACL | Source `vault_id`, `item_id` and `target_vault_id` bounded and parsed | Both vaults must be unlocked; source and target must differ; the move is one mutation with a fresh item id and a remapped secret entry. Returns a `SafeItem` |
| `get_item_by_id` | `default`/`main`; session required | Resolves the item's vault first, then requires that vault in the ACL | `item_id` bounded and parsed | A foreign item returns the same not-found error as a missing one; a denial is logged. Returns a `SafeItem` |
| `get_all_items` | `default`/`main`; session required | Optional `filter.vault_id` must be in the ACL; results are filtered to the ACL | `filter.vault_id` is a typed `Uuid`; `tags` ≤ 32 each ≤ 64; `search_query` ≤ 256; booleans as typed | Reads across unlocked vaults; retain step drops any item whose vault is not owned. A denied vault filter is logged |
| `get_item_secret` | `default`/`main`; session required | `vault_id` must be in the ACL | `vault_id` and `item_id` bounded and parsed; `field_key` ≤ 64 and must be legal for the item kind | The only secret read. Returns `Option<String>` (the value) for an explicit reveal; no logging of the value |
| `copy_item_secret` | `default`/`main`; session required | `vault_id` must be in the ACL | Same as `get_item_secret` | Reads the value in Rust, writes the OS clipboard and returns only `()`; every failure is one generic message. The value never crosses IPC. The 30-second compare-and-clear and logout clear are core-owned |
| `update_item_secret` | `default`/`main`; session required | `vault_id` must be in the ACL | `vault_id` and `item_id` bounded and parsed; `field_key` ≤ 64 and legal for the kind; `value` optional and, when present, ≤ 4096 | Validates the kind and field key before touching the store; no partial write. `None` removes the field |

## 6. Field limits

The authoritative table is `input-limits.md`. Reproduced here so the matrix is self-contained:

| Constant | Limit | Applies to |
|---|---|---|
| `MAX_DISPLAY_NAME_LENGTH` | 256 | Item display name |
| `MAX_TAG_LENGTH` | 64 | One tag |
| `MAX_TAGS_PER_ITEM` | 32 | Tag count |
| `MAX_NOTE_TITLE_LENGTH` | 512 | Note title |
| `MAX_NOTE_BODY_LENGTH` | 100000 | Note body |
| `MAX_ACCOUNT_USERNAME_LENGTH` | 256 | Account username |
| `MAX_EMAIL_LENGTH` | 320 | Account/identity email |
| `MAX_CARDHOLDER_NAME_LENGTH` | 256 | Cardholder name |
| `MAX_CARD_BRAND_LENGTH` | 64 | Card brand |
| `MAX_IDENTITY_FULL_NAME_LENGTH` | 256 | Identity full name |
| `MAX_PHONE_LENGTH` | 64 | Identity phone |
| `MAX_ADDRESS_LINE_LENGTH` | 512 | One address line |
| `MAX_CITY_LENGTH` | 128 | City |
| `MAX_POSTAL_CODE_LENGTH` | 32 | Postal code |
| `MAX_COUNTRY_LENGTH` | 128 | Country |
| `MAX_SECRET_VALUE_LENGTH` | 4096 | One secret value; password-meter input |
| `MAX_FIELD_KEY_LENGTH` | 64 | Secret field key |
| `MAX_ID_LENGTH` | 64 | Any UUID-shaped argument |
| `MAX_VAULT_NAME_LENGTH` | 128 | Vault name |
| `MAX_PROFILE_NAME_LENGTH` | 128 | Profile name |
| `MAX_COLOR_LENGTH` | 32 | Profile/vault colour |
| `MAX_SEARCH_QUERY_LENGTH` | 256 | Item filter search string |
| `MAX_MASTER_PASSWORD_LENGTH` | 1024 | Master password |
| `icon::MAX_ICON_LENGTH` | 524288 | Stored icon value (bytes) |
| `icon::MAX_APP_RELATIVE_PATH_LENGTH` | 1024 | App-relative icon path (bytes) |

Text lengths are UTF-16 code units unless the row says bytes. The renderer mirrors the form-facing
values in `src/util/limits.ts` as `maxlength` hints; the Rust check is authoritative.

## 7. Maintenance rule

Adding, removing or renaming a command is a four-file change:

1. `src-tauri/src/lib.rs` — `generate_handler!`.
2. `src-tauri/build.rs` — `COMMANDS`.
3. `src-tauri/capabilities/default.json` — the matching `allow-*` entry.
4. `docs/security/command-matrix.md` — the command row and its guards.

Then run `yarn test:compliance`. `static:command-scope` fails if the three code lists disagree, so a
forgotten entry is a red compliance run rather than a silent all-to-all surface. A new command that
takes a string or an id must also add its bound to `validation.rs`, `input-limits.md` and, for a
form, `src/util/limits.ts`. A bound change also updates §6 here, because the matrix reproduces the
authoritative table to stay self-contained.
