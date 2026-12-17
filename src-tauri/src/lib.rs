mod clipboard;
mod commands;
mod crypto;
mod error;
pub mod icon;
pub mod logging;
pub mod login_throttle;
mod models;
pub mod password_policy;
pub mod search;
pub mod session;
pub mod user_manager;
pub mod validation;
mod vault_manager;

use std::sync::Mutex;

pub use error::{ApiError, ParamValue, ValidationError, VaultError, ALLOWED_PARAM_KEYS};
pub use models::*;
use tauri::Manager;

use crate::{
    commands::ManagerState, logging::SecurityLog, login_throttle::LoginThrottle,
    session::SessionClock, user_manager::UserManager, vault_manager::VaultManager,
};

/// The authoritative half of the session bound: a detached thread wakes every
/// `MONITOR_INTERVAL` and tears down an expired session. A renderer command is
/// not needed for expiry, which is what keeps a silent, unattended process from
/// leaving its vaults decrypted past either deadline.
fn spawn_expiry_monitor(handle: tauri::AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(crate::session::MONITOR_INTERVAL);
        expire_once(&handle.state::<Mutex<ManagerState>>());
    });
}

fn expire_once(state: &Mutex<ManagerState>) {
    if let Ok(mut state) = state.lock() {
        state.expire_if_due();
    }
}

/// Resolve the application data directory used by every manager.
///
/// #151: the native E2E harness gives each spec its own throwaway root. Setting
/// `APPDATA` is not enough on Windows, where Tauri resolves `app_data_dir()`
/// from the shell's known folder rather than the environment, so a debug build
/// honours `LOCKR_E2E_DATA_DIR` instead. Release builds compile this override
/// out; `static:wdio-e2e-data-dir` pins it to the debug-only gate.
#[cfg(debug_assertions)]
fn resolve_app_data_dir(app: &tauri::AppHandle) -> std::path::PathBuf {
    if let Some(dir) = std::env::var_os("LOCKR_E2E_DATA_DIR").filter(|dir| !dir.is_empty()) {
        return std::path::PathBuf::from(dir);
    }

    app.path()
        .app_data_dir()
        .expect("Failed to resolve app data dir")
}

#[cfg(not(debug_assertions))]
fn resolve_app_data_dir(app: &tauri::AppHandle) -> std::path::PathBuf {
    app.path()
        .app_data_dir()
        .expect("Failed to resolve app data dir")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // #150: embedded WebDriver server, debug-only. `init()` listens only when
    // TAURI_WEBDRIVER_PORT is set, and release builds compile this registration
    // out, so they cannot open the port.
    #[cfg(debug_assertions)]
    let builder = builder.plugin(tauri_plugin_wdio_webdriver::init());

    builder
        .setup(|app| {
            let app_data_dir = resolve_app_data_dir(app.handle());

            // Initialize both managers
            let vault_manager =
                VaultManager::new(app_data_dir.clone()).expect("Failed to initialize VaultManager");

            let user_manager =
                UserManager::new(app_data_dir.clone()).expect("Failed to initialize UserManager");
            let login_throttle = LoginThrottle::new(app_data_dir.clone());
            let security_log = SecurityLog::new(app_data_dir);

            // Bundle them into our shared state
            let app_state = ManagerState {
                vault_manager,
                user_manager,
                master_password: None,
                secret_key: None,
                session: SessionClock::new(),
                login_throttle,
                security_log,
            };

            app.manage(Mutex::new(app_state));

            spawn_expiry_monitor(app.handle().clone());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // User
            commands::get_users,
            commands::register_user,
            commands::login_user,
            commands::get_user,
            commands::get_user_by_id,
            commands::update_profile,
            commands::logout,
            commands::delete_user,
            // Vaults
            commands::list_vault_ids,
            commands::get_unlocked_vaults,
            commands::get_vault_by_id,
            commands::create_vault,
            commands::unlock_vault,
            commands::lock_vault,
            commands::update_vault,
            commands::delete_vault,
            // Items (the generic surface, all kinds)
            commands::add_item,
            commands::update_item,
            commands::delete_item,
            commands::move_item,
            commands::get_item_by_id,
            commands::get_all_items,
            commands::get_item_secret,
            commands::copy_item_secret,
            commands::update_item_secret,
            commands::get_item_password_strength,
            // Util
            commands::get_password_strength,
            commands::check_master_password,
            commands::get_login_throttle,
            commands::get_session_policy,
            commands::touch_session,
            commands::flush_vault,
            commands::flush_all,
            commands::set_autosave,
            commands::is_vault_dirty
        ])
        // R-S4: best effort on close. The process may exit without this
        // running, so it is a courtesy, not the primary 30-second control.
        .on_window_event(|_window, event| {
            if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                clipboard::clear_tracked_secret();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
