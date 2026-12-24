// The close guard's effects (close_guard.rs has the rules): ask the page, show
// the "not responding" question, and close or install once approved. The page
// is told with a constant script dispatching a DOM event; nothing is ever
// interpolated into evaluated script, and the page's answers arrive over the
// sidecar's pipe (shell_channel.rs), never through Tauri IPC.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Instant;

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

use crate::close_guard::{step, Action, Event, Intent, State, ACK_TIMEOUT};
use crate::popout::{self, MAIN_LABEL};
use crate::server_proc::kill_server;
use crate::shell_channel::Notice;

const ASK_SCRIPT: &str = "window.dispatchEvent(new CustomEvent('qz:close-requested'))";

type Install = Box<dyn FnOnce() + Send>;

/// Managed state.
#[derive(Default)]
pub struct CloseGuard {
    state: Mutex<State>,
    /// The "not responding" question is on screen.
    asking: AtomicBool,
    install: Mutex<Option<Install>>,
}

fn feed(app: &AppHandle, event: Event) -> Action {
    let guard = app.state::<CloseGuard>();
    let mut state = guard.state.lock().unwrap_or_else(|e| e.into_inner());
    let (next, action) = step(*state, event);
    *state = next;
    action
}

/// Ask to close. True: go ahead now. False: the request is held, and
/// `approve` runs if the page (or the user) says so.
pub fn request(app: &AppHandle, intent: Intent) -> bool {
    let event = Event::CloseRequested {
        intent,
        now: Instant::now(),
    };
    match feed(app, event) {
        Action::Proceed(_) => true,
        action => {
            perform(app, action);
            false
        }
    }
}

/// An event from the page, the pipe or a timer.
pub fn handle(app: &AppHandle, event: Event) {
    let action = feed(app, event);
    perform(app, action);
}

pub fn on_notice(app: &AppHandle, notice: Notice) {
    handle(
        app,
        match notice {
            Notice::Guard { armed } => Event::Guard { armed },
            Notice::Ack => Event::Ack,
            Notice::Decision { close } => Event::Decision { close },
            Notice::Gone => Event::PageGone,
        },
    );
}

/// Ask to install a downloaded update: `install` runs once closing is approved.
#[cfg(target_os = "windows")]
pub fn request_install(app: &AppHandle, install: impl FnOnce() + Send + 'static) {
    if let Ok(mut slot) = app.state::<CloseGuard>().install.lock() {
        *slot = Some(Box::new(install));
    }
    if request(app, Intent::Update) {
        approve(app, Intent::Update);
    }
}

/// What closing the main window does: pop-outs first, then the server.
pub fn shut_down(app: &AppHandle) {
    popout::close_popouts(app);
    kill_server(app);
}

fn approve(app: &AppHandle, intent: Intent) {
    let app = app.clone();
    // Off the calling thread (it may be the one draining the server's pipe).
    std::thread::spawn(move || match intent {
        Intent::Exit => {
            let main = app.clone();
            let _ = app.run_on_main_thread(move || {
                shut_down(&main);
                main.exit(0);
            });
        }
        Intent::Update => {
            let install = app
                .state::<CloseGuard>()
                .install
                .lock()
                .ok()
                .and_then(|mut slot| slot.take());
            if let Some(install) = install {
                install();
            }
        }
    });
}

fn perform(app: &AppHandle, action: Action) {
    match action {
        Action::Nothing => {}
        Action::Proceed(intent) => approve(app, intent),
        Action::Ask => ask_page(app),
        Action::NotResponding => ask_user(app),
    }
}

fn ask_page(app: &AppHandle) {
    let Some(window) = app.get_webview_window(MAIN_LABEL) else {
        return;
    };
    // The question must be visible (tray Quit with the window minimized).
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
    let _ = window.eval(ASK_SCRIPT);
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(ACK_TIMEOUT);
        handle(
            &app,
            Event::Tick {
                now: Instant::now(),
            },
        );
    });
}

fn ask_user(app: &AppHandle) {
    // One question at a time: an answer applies to whatever is pending then.
    if app
        .state::<CloseGuard>()
        .asking
        .swap(true, Ordering::SeqCst)
    {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let mut dialog = app
            .dialog()
            .message("Quantized is not responding. Close anyway?")
            .title("Quantized")
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(
                "Close anyway".to_string(),
                "Keep open".to_string(),
            ));
        if let Some(window) = app.get_webview_window(MAIN_LABEL) {
            dialog = dialog.parent(&window);
        }
        let close = dialog.blocking_show();
        app.state::<CloseGuard>()
            .asking
            .store(false, Ordering::SeqCst);
        handle(&app, Event::Override { close });
    });
}
