/// The application command allowlist (F-05).
///
/// Tauri 2.11's ACL runtime is the enforcement point once this manifest is
/// present: a command not granted by a capability's `allow-*` permission is
/// denied before it reaches the handler (framework citation; the manual denied
/// invoke was not performed). Keep this list in sync with `generate_handler!`
/// in `src/lib.rs`; `static:command-scope` fails `yarn test:compliance` if the
/// lists disagree.
const COMMANDS: &[&str] = &[
    // User
    "get_users",
    "register_user",
    "login_user",
    "get_user",
    "get_user_by_id",
    "update_profile",
    "logout",
    "delete_user",
    // Vaults
    "list_vault_ids",
    "get_unlocked_vaults",
    "get_vault_by_id",
    "create_vault",
    "unlock_vault",
    "lock_vault",
    "update_vault",
    "delete_vault",
    // Items (the generic surface, all kinds)
    "add_item",
    "update_item",
    "delete_item",
    "move_item",
    "get_item_by_id",
    "get_all_items",
    "get_item_secret",
    "copy_item_secret",
    "update_item_secret",
    "get_item_password_strength",
    // Util
    "get_password_strength",
    "check_master_password",
    "get_login_throttle",
    "get_session_policy",
    "touch_session",
    "flush_vault",
    "flush_all",
    "set_autosave",
    "is_vault_dirty",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri-build");
}
