// macOS only (called under `cfg!`, compiled everywhere so it stays checked):
// the default menu's Quit (and Cmd+Q) terminates the app without a window
// CloseRequested, so it is replaced with one that asks the close guard.

use tauri::menu::{Menu, MenuItem, MenuItemKind};
use tauri::AppHandle;

use crate::close_flow;
use crate::close_guard::Intent;

const QUIT_ID: &str = "app-quit";

pub fn guard_quit(app: &AppHandle) -> tauri::Result<()> {
    let menu = Menu::default(app)?;
    // The first submenu is the application menu; Quit is its last item.
    if let Some(MenuItemKind::Submenu(first)) = menu.items()?.first() {
        first.remove_at(first.items()?.len().saturating_sub(1))?;
        first.append(&MenuItem::with_id(
            app,
            QUIT_ID,
            "Quit Quantized",
            true,
            Some("CmdOrCtrl+Q"),
        )?)?;
    }
    app.set_menu(menu)?;
    app.on_menu_event(|app, event| {
        if event.id().as_ref() == QUIT_ID && close_flow::request(app, Intent::Exit) {
            close_flow::shut_down(app);
        }
    });
    Ok(())
}
