//! Compliance checks for authentication behaviour that needs no running app.

use lockr_lib::user_manager::UserManager;
use lockr_lib::VaultError;
use uuid::Uuid;

fn temp_dir() -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "lockr_compliance_auth_{}",
        Uuid::new_v4()
    ));
    std::fs::create_dir_all(&dir).expect("create temp dir");
    dir
}

/// rust:password-verbatim — the exact password string reaches the KDF: leading
/// and trailing spaces are preserved and a trimmed variant does not unlock.
#[test]
fn rust_password_verbatim_preserves_spaces() {
    let dir = temp_dir();
    let mut manager = UserManager::new(dir.clone()).expect("manager initializes");
    let password = "  Marmalade-Quartz-Falcon-91  ";

    let user = manager
        .register("Verbatim".into(), password)
        .expect("registration succeeds");

    let trimmed = manager.login(&user.id, "Marmalade-Quartz-Falcon-91");
    assert!(
        matches!(trimmed, Err(VaultError::AuthenticationFailed)),
        "a trimmed password unlocked the vault"
    );

    let exact = manager.login(&user.id, password);
    assert!(exact.is_ok(), "the exact password did not unlock the vault");

    std::fs::remove_dir_all(dir).ok();
}
