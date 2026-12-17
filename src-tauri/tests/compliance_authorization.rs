//! Compliance checks for the ownership ACL and caller-settable fields.
//!
//! Command-body checks that need a populated `ManagerState` live in
//! `src-tauri/src/commands.rs` (in-module) because the `#[tauri::command]`
//! wrappers require a `tauri::State`, which cannot be constructed outside a
//! running app. This file pins the public ACL helper and the command surface
//! those in-module tests exercise.

use lockr_lib::user_manager::UserManager;
use lockr_lib::{VaultError, VaultId};
use uuid::Uuid;

fn temp_dir() -> std::path::PathBuf {
    let dir =
        std::env::temp_dir().join(format!("lockr_compliance_authorization_{}", Uuid::new_v4()));
    std::fs::create_dir_all(&dir).expect("create temp dir");
    dir
}

/// rust:ownership — the ACL helper resolves the active User's `vault_ids` and
/// rejects a vault owned by a different User.
#[test]
fn rust_ownership_resolves_the_active_users_acl() {
    let dir = temp_dir();
    let mut manager = UserManager::new(dir.clone()).expect("manager initializes");

    let alice = manager
        .register("Alice".into(), "Marmalade-Quartz-Falcon-91")
        .expect("alice registers");
    let alice_vault = Uuid::new_v4();
    manager
        .add_vault_to_user(alice_vault)
        .expect("alice's vault is recorded");

    manager
        .register("Bob".into(), "Copper-Meadow-Falcon-82")
        .expect("bob registers");
    let bob_vault: VaultId = Uuid::new_v4();
    manager
        .add_vault_to_user(bob_vault)
        .expect("bob's vault is recorded");

    assert_eq!(manager.active_vault_ids().unwrap(), vec![bob_vault]);
    assert!(manager.require_vault_ownership(bob_vault).is_ok());
    assert!(
        matches!(
            manager.require_vault_ownership(alice_vault),
            Err(VaultError::VaultNotFound)
        ),
        "a foreign vault passed the ownership check"
    );

    // The foreign User is still registered; the denial is about ownership,
    // not about the profile having disappeared.
    assert!(manager.is_user_registered(&alice.id));

    std::fs::remove_dir_all(dir).ok();
}

/// rust:update-allowlist — `update_item` accepts explicit named metadata
/// fields only. A caller cannot set an item's identity, timestamps or the
/// vault ACL through the update surface (no mass assignment).
#[test]
fn rust_update_allowlist_has_no_caller_settable_identity_fields() {
    const COMMANDS: &str = include_str!("../src/commands.rs");

    let start = COMMANDS
        .find("pub fn update_item(")
        .expect("update_item command exists");
    let tail = &COMMANDS[start..];
    let end = tail
        .find(") -> Result<SafeItem, ApiError>")
        .expect("update_item signature ends");
    let signature = &tail[..end];

    for banned in [
        "created_at",
        "updated_at",
        "vault_ids",
        "encrypted_secret_key",
    ] {
        assert!(
            !signature.contains(banned),
            "update_item accepts caller-settable {banned}: {signature}"
        );
    }
}
