// The server process behind the window: how the shell starts it (bundled
// sidecar, or the repo venv in dev) and how it stops it.

use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

use tauri::Manager;

use crate::shell_channel::{Sidecar, SHUTDOWN_GRACE};

pub struct ServerProc(pub Mutex<Option<Sidecar>>);

pub fn repo_root() -> PathBuf {
    // src-tauri/ lives one level under the repo root
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("src-tauri has a parent")
        .to_path_buf()
}

#[cfg(target_os = "windows")]
const SIDECAR_EXE: &str = "qz-server.exe";
#[cfg(not(target_os = "windows"))]
const SIDECAR_EXE: &str = "qz-server";

/// The sidecar's arguments. `--port` is always explicit: it pins the server to
/// the port this shell will navigate to. Without it, a busy default port makes
/// the qz CLI fall back to an ephemeral port of ITS OWN choosing, and in
/// shell-channel mode its notice about that goes to devnull.
fn server_args(port: u16) -> [String; 5] {
    [
        "--no-browser",
        "--shell-channel",
        "stdio",
        "--port",
        &port.to_string(),
    ]
    .map(String::from)
}

/// The settings both ways of starting the server share.
fn start_server(mut cmd: Command, port: u16, token: &str) -> std::io::Result<Child> {
    cmd.args(server_args(port))
        .env("QZ_API_TOKEN", token)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped());
    // A release Windows shell has no console, so no stderr to hand down: give
    // the server the null device instead of an invalid handle.
    if cfg!(all(target_os = "windows", not(debug_assertions))) {
        cmd.stderr(Stdio::null());
    }
    hide_console(&mut cmd);
    cmd.spawn()
}

pub fn spawn_server(repo: &Path, port: u16, token: &str) -> std::io::Result<Child> {
    // 1) installed app: the PyInstaller sidecar ships as a resource next to
    //    the shell exe (<install>/qz-server/qz-server[.exe])
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for cand in [
                dir.join("qz-server").join(SIDECAR_EXE),
                dir.join("resources").join("qz-server").join(SIDECAR_EXE),
            ] {
                if cand.is_file() {
                    return start_server(Command::new(&cand), port, token);
                }
            }
        }
    }
    // 2) dev fallback: repo venv python directly (not the qz launcher) so
    //    kill() reaches uvicorn itself rather than orphaning a grandchild.
    #[cfg(target_os = "windows")]
    let python = repo.join(".venv").join("Scripts").join("python.exe");
    #[cfg(not(target_os = "windows"))]
    let python = repo.join(".venv").join("bin").join("python");
    let mut cmd = Command::new(python);
    cmd.args(["-m", "quantized"]).current_dir(repo);
    start_server(cmd, port, token)
}

#[cfg(target_os = "windows")]
fn hide_console(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(target_os = "windows"))]
fn hide_console(_cmd: &mut Command) {}

/// Stop the sidecar, gracefully first. Idempotent. The windows are hidden before the wait, so closing looks immediate.
pub fn kill_server(app: &tauri::AppHandle) {
    let sidecar = app
        .try_state::<ServerProc>()
        .and_then(|state| state.0.lock().ok().and_then(|mut guard| guard.take()));
    let Some(sidecar) = sidecar else {
        return;
    };
    for window in app.webview_windows().values() {
        let _ = window.hide();
    }
    sidecar.stop(SHUTDOWN_GRACE);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_sidecar_gets_the_shell_channel_and_an_explicit_port() {
        assert_eq!(
            server_args(49321),
            [
                "--no-browser",
                "--shell-channel",
                "stdio",
                "--port",
                "49321"
            ]
        );
    }
}
