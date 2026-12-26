// The close guard's effects (close_guard.rs has the rules): ask the page, show
// the "not responding" question, and close or install once approved. The page
// is told with a script dispatching a DOM event. The script is constant but
// for the request's number, an integer formatted here; nothing from the page
// or a file is ever interpolated into evaluated script, and the page's answers
// arrive over the sidecar's pipe (shell_channel.rs), never through Tauri IPC.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Instant;

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

use crate::close_guard::{step, Action, Event, Intent, State, ACK_TIMEOUT};
use crate::popout::{self, MAIN_LABEL};
use crate::server_proc::quit;
use crate::shell_channel::Notice;

/// The script that asks the page about close request `seq`.
fn ask_script(seq: u64) -> String {
    format!("window.dispatchEvent(new CustomEvent('qz:close-requested',{{detail:{{seq:{seq}}}}}))")
}

/// The guard's state and the number of close requests so far (the last number
/// given out), under one lock so that numbers reach the state in order.
#[derive(Default)]
struct Held {
    state: State,
    requests: u64,
}

type Install = Box<dyn FnOnce() + Send>;

/// Managed state.
#[derive(Default)]
pub struct CloseGuard {
    held: Mutex<Held>,
    /// The "not responding" question is on screen.
    asking: AtomicBool,
    install: Mutex<Option<Install>>,
}

fn feed(app: &AppHandle, event: Event) -> Action {
    let guard = app.state::<CloseGuard>();
    let mut held = guard.held.lock().unwrap_or_else(|e| e.into_inner());
    let (next, action) = step(held.state, event);
    held.state = next;
    action
}

/// Feed a close request, numbered under the state's lock.
fn feed_request(app: &AppHandle, intent: Intent) -> Action {
    let guard = app.state::<CloseGuard>();
    let mut held = guard.held.lock().unwrap_or_else(|e| e.into_inner());
    held.requests += 1;
    let event = Event::CloseRequested {
        intent,
        now: Instant::now(),
        seq: held.requests,
    };
    let (next, action) = step(held.state, event);
    held.state = next;
    action
}

/// Ask to close. True: go ahead now. False: the request is held, and
/// `approve` runs if the page (or the user) says so.
pub fn request(app: &AppHandle, intent: Intent) -> bool {
    match feed_request(app, intent) {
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
            Notice::Decision { close, seq } => Event::Decision { close, seq },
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

/// What closing the main window does: pop-outs first, then the server, then
/// the app exits.
pub fn shut_down(app: &AppHandle) {
    popout::close_popouts(app);
    quit(app);
}

fn approve(app: &AppHandle, intent: Intent) {
    let app = app.clone();
    // Off the calling thread (it may be the one draining the server's pipe).
    std::thread::spawn(move || match intent {
        Intent::Exit => {
            let main = app.clone();
            let _ = app.run_on_main_thread(move || shut_down(&main));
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
        Action::Ask(seq) => ask_page(app, seq),
        Action::NotResponding => ask_user(app),
    }
}

fn ask_page(app: &AppHandle, seq: u64) {
    let Some(window) = app.get_webview_window(MAIN_LABEL) else {
        return;
    };
    // The question must be visible (tray Quit with the window minimized).
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
    let _ = window.eval(&ask_script(seq));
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
