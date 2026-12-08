# Command matrix (seed)

Seed for G12 / F-16. It maps every application command to the capability that can call it and the
guards inside the command body. It is not the final validation matrix: G12 expands the validation
column into per-field rules from `input-limits.md` and the command bodies.

The allowlist lives in `src-tauri/build.rs` (`COMMANDS`) and is granted to the `default` capability
for the `main` window as `allow-*` permissions. Tauri 2.11's ACL runtime is the enforcement point
once the app manifest is present (framework citation; the manual denied invoke was not performed,
see `compliance-tests.md` §6). `static:command-scope` asserts that `COMMANDS`, `generate_handler!`
and `capabilities/default.json` agree.

**Scope:** Lockr has one `main` window, so that window is granted all 35 commands. The allowlist
does not reduce the current renderer's reach; it makes the surface explicit and fail-closed for a
command added without a grant. Narrower per-window surfaces would need new windows or
capabilities, which are out of scope for G11.

## Pre-login commands

These are reachable before a User logs in. They return safe views or static policy, and the
authentication commands own their throttle and teardown rules.

| Command | Capability / window | Session | Ownership | Validation / notes |
|---|---|---|---|---|
| `get_users` | `default` / `main` | pre-login | n/a | Returns `SafeUser` only; records a corrupt-profile class |
| `register_user` | `default` / `main` | pre-login | n/a | Password policy; ends any prior session before adoption |
| `login_user` | `default` / `main` | pre-login | n/a | Login throttle; prior-session teardown; session starts only on success |
| `get_user_by_id` | `default` / `main` | pre-login | n/a | UUID parse; returns `SafeUser` only |
| `get_password_strength` | `default` / `main` | pre-login | n/a | Bounded password input; no state |
| `check_master_password` | `default` / `main` | pre-login | n/a | Bounded name/password; policy evaluation only |
| `get_login_throttle` | `default` / `main` | pre-login | n/a | Read-only throttle view |
| `get_session_policy` | `default` / `main` | pre-login | n/a | Static policy; no state |

## Session and vault commands

`with_session` enforces the idle/absolute deadlines before the body runs. `vault_id` commands call
`owned_vault`, which resolves `active_user.vault_ids` before touching the unlocked map.

| Command | Capability / window | Session | Ownership | Validation / notes |
|---|---|---|---|---|
| `get_user` | `default` / `main` | required | active User | No input; `SafeUser` view |
| `update_profile` | `default` / `main` | required | active User | Bounded name/colour/icon; icon validator |
| `logout` | `default` / `main` | teardown | n/a | Flush, lock, zeroize; safe without a live session |
| `delete_user` | `default` / `main` | required | active User | Lock/zeroize before profile removal |
| `list_vault_ids` | `default` / `main` | required | active User | No input; returns only owned ids |
| `get_unlocked_vaults` | `default` / `main` | required | active User | No input; returns owned unlocked vaults |
| `create_vault` | `default` / `main` | required | active User | Bounded name/colour |
| `get_vault_by_id` | `default` / `main` | required | `vault_id` ACL | UUID parse; safe view |
| `unlock_vault` | `default` / `main` | required | `vault_id` ACL | UUID parse; unlock state member |
| `lock_vault` | `default` / `main` | required | optional `vault_id` ACL | `None` locks every vault |
| `update_vault` | `default` / `main` | required | `vault_id` ACL | Explicit fields; bounded values |
| `delete_vault` | `default` / `main` | required | `vault_id` ACL | Fresh master-password check; tombstone rename |
| `get_item_password_strength` | `default` / `main` | required | `vault_id` ACL | Bounded password |
| `flush_vault` | `default` / `main` | required | `vault_id` ACL | UUID parse |
| `flush_all` | `default` / `main` | required | active User | Flushes owned vaults |
| `set_autosave` | `default` / `main` | required | active User | Boolean only |
| `is_vault_dirty` | `default` / `main` | required | `vault_id` ACL | UUID parse |
| `touch_session` | `default` / `main` | required | active User | Throttled renderer activity report |

## Item and secret commands

| Command | Capability / window | Session | Ownership | Validation / notes |
|---|---|---|---|---|
| `add_item` | `default` / `main` | required | `vault_id` ACL | Kind-specific field validation; bounded strings |
| `update_item` | `default` / `main` | required | `vault_id` ACL | Explicit named fields; ids/timestamps not settable |
| `delete_item` | `default` / `main` | required | `vault_id` ACL | UUID parse for vault and item |
| `move_item` | `default` / `main` | required | source + target `vault_id` ACL | UUID parse for both vaults and item |
| `get_item_by_id` | `default` / `main` | required | resolves the item's vault, then ACL | UUID parse; safe view |
| `get_all_items` | `default` / `main` | required | filter ACL; results filtered to owned | Optional `vault_id` must be owned |
| `get_item_secret` | `default` / `main` | required | `vault_id` ACL | Item id and field key legal for the kind |
| `copy_item_secret` | `default` / `main` | required | `vault_id` ACL | Item/field validation; generic failure; core-owned clipboard |
| `update_item_secret` | `default` / `main` | required | `vault_id` ACL | Item/field validation; bounded value |

## Maintenance rule

Adding, removing or renaming a command is a four-file change:

1. `src-tauri/src/lib.rs` — `generate_handler!`.
2. `src-tauri/build.rs` — `COMMANDS`.
3. `src-tauri/capabilities/default.json` — the matching `allow-*` entry.
4. `docs/security/command-matrix.md` — the command row and its guards.

Then run `yarn test:compliance`. `static:command-scope` fails if the three code lists disagree, so
a forgotten entry is a red compliance run rather than a silent all-to-all surface.
