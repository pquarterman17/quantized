// The in-app auto-update (Windows only; see RELEASE.md).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_updater::UpdaterExt;

use crate::close_flow;
use crate::server_proc::kill_server;

/// Background auto-update (Rust-driven): check GitHub Releases for a newer
/// SIGNED build; if one exists, ask the user, download it, let the page deal
/// with unsaved changes (close_flow.rs), then install + restart. Any failure
/// before that (offline, no update, bad/absent manifest) is silent — it must
/// never block or disrupt a normal launch.
///
/// WINDOWS ONLY: macOS/Linux builds are unsigned (a self-replaced bundle would
/// trip Gatekeeper) and .deb isn't an updater target, so those platforms use
/// the manual path (re-download the installer) instead.
pub async fn check_for_update(app: tauri::AppHandle) {
    // On Windows the installer is launched and the process exits from inside
    // install, with no run event: stop the server in the hook. The hook
    // replaces the plugin's own, hence cleanup_before_exit here.
    let exiting = app.clone();
    let hook_ran = Arc::new(AtomicBool::new(false));
    let hook_flag = hook_ran.clone();
    let Ok(updater) = app
        .updater_builder()
        .on_before_exit(move || {
            hook_flag.store(true, Ordering::SeqCst);
            kill_server(&exiting);
            exiting.cleanup_before_exit();
        })
        .build()
    else {
        return;
    };
    let update = match updater.check().await {
        Ok(Some(u)) => u,
        _ => return, // up to date, offline, or manifest unreachable → quiet
    };

    let msg = format!(
        "Quantized {} is available (you have {}).\n\n\
         Download and restart to update now?",
        update.version, update.current_version
    );
    let proceed = app
        .dialog()
        .message(msg)
        .title("Update available")
        .kind(MessageDialogKind::Info)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Update & Restart".to_string(),
            "Later".to_string(),
        ))
        .blocking_show();
    if !proceed {
        return;
    }

    // Download (and verify against the pubkey baked into tauri.conf.json)
    // while the app stays usable; ask about unsaved changes only then, right
    // before install, which exits the process itself.
    let Ok(bytes) = update.download(|_, _| {}, || {}).await else {
        return;
    };
    let restart = app.clone();
    close_flow::request_install(&app, move || {
        let installed = update.install(&bytes).is_ok();
        // The page has already let go (lock, autosave): start over even if
        // the installer failed to launch.
        if !installed || !hook_ran.load(Ordering::SeqCst) {
            kill_server(&restart);
        }
        restart.restart();
    });
}
