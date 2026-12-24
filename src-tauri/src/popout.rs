// Desktop pop-out windows: the main page may open extra desktop windows (a
// plot or tool on a second monitor) with `window.open("")`. They show part of
// the SAME running app: a pop-out is an `about:blank` window that shares the
// opener's JavaScript realm and store, and the page renders into it. This
// module is only the shell side: which requests are accepted, how the window
// is built, and who closes it. Where it stands is popout_place.rs.
//
// Why a handler at all: Tauri refuses every `window.open` unless the window
// builder carries a new-window handler. Why code rather than config
// (`onNewWindow: allowTauriWindow`): a window made from config keeps Tauri's
// native drag-and-drop handler, which on Windows replaces the HTML5 drop
// target, so a file or grip dragged onto the pop-out never arrives. The
// handler below builds the window itself without that handler.

use tauri::webview::{NewWindowFeatures, NewWindowResponse, PageLoadEvent};
use tauri::window::Color;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry};

use crate::popout_place::Tracker;

/// Label of the one window that owns the server and the app's lifetime.
pub const MAIN_LABEL: &str = "main";
const POPOUT_PREFIX: &str = "popout-";
/// More than this is a bug or abuse, not a layout: refuse further requests.
const MAX_POPOUTS: usize = 16;
const BLANK: &str = "about:blank";

/// True for a window made by `window.open` (never for `main`).
pub fn is_popout_label(label: &str) -> bool {
    label.starts_with(POPOUT_PREFIX)
}

/// The request filter. Only the main window may open a window, only an empty
/// one (`about:blank`: the page fills it itself), and only up to the cap.
/// Everything else stays refused, exactly as before this module existed:
/// `window.open("https://...")` and `target=_blank` must not turn into in-app
/// windows that show arbitrary sites next to the app's own origin.
pub fn allow_new_window(requester: &str, url: &str, open_popouts: usize) -> bool {
    requester == MAIN_LABEL && url == BLANK && open_popouts < MAX_POPOUTS
}

/// The first unused `popout-N`.
pub fn next_label(taken: impl Fn(&str) -> bool) -> String {
    (0..)
        .map(|n| format!("{POPOUT_PREFIX}{n}"))
        .find(|l| !taken(l))
        .expect("an unused label")
}

fn popout_count(app: &AppHandle) -> usize {
    app.webview_windows()
        .keys()
        .filter(|l| is_popout_label(l))
        .count()
}

/// Close every pop-out. They are children of the main page: when it closes or
/// navigates (reload, project restore, "Retry workspace view") their opener
/// is gone and they would stay open and blank.
pub fn close_popouts(app: &AppHandle) {
    for (label, win) in app.webview_windows() {
        if is_popout_label(&label) {
            let _ = win.destroy();
        }
    }
}

/// `on_page_load` for the main window: a page that starts loading takes its
/// pop-outs with it. (The shell's own loading-page-to-app navigation happens
/// before any pop-out exists, so it closes nothing.)
pub fn on_main_page_load(app: &AppHandle, event: PageLoadEvent) {
    if event == PageLoadEvent::Started {
        close_popouts(app);
    }
}

/// Close the desktop window when its page closes itself (`window.close()`,
/// which is how "Bring back" ends a pop-out). wry answers that by destroying
/// only the web view inside the window, so the frame stayed open and blank.
#[cfg(target_os = "windows")]
fn close_with_page(window: &WebviewWindow) {
    use webview2_com::WindowCloseRequestedEventHandler;
    let frame = window.clone();
    let _ = window.with_webview(move |view| {
        let handler = WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
            // Not inside the web view's own callback: destroying the window
            // drops the web view that is still running this handler.
            let frame = frame.clone();
            std::thread::spawn(move || {
                let _ = frame.destroy();
            });
            Ok(())
        }));
        let mut token = 0;
        // SAFETY: COM calls on the live web view, on its own (main) thread.
        unsafe {
            if let Ok(page) = view.controller().CoreWebView2() {
                let _ = page.add_WindowCloseRequested(&handler, &mut token);
            }
        }
    });
}

#[cfg(not(target_os = "windows"))]
fn close_with_page(_window: &WebviewWindow) {}

/// The new-window handler of the main window.
pub fn new_window_handler(
    app: AppHandle,
) -> impl Fn(Url, NewWindowFeatures) -> NewWindowResponse<Wry> + Send + 'static {
    move |url, features| {
        if !allow_new_window(MAIN_LABEL, url.as_str(), popout_count(&app)) {
            return NewWindowResponse::Deny;
        }
        let label = next_label(|l| app.get_webview_window(l).is_some());
        let blank = WebviewUrl::External(BLANK.parse().expect("about:blank parses"));
        // A position asked for is only the marker that a place follows (popout_place.rs):
        // the window stays hidden until it stands there.
        let hidden = features.position().is_some();
        let place = Tracker::new(hidden);
        let (on_title, on_load) = (place.clone(), place.clone());
        // Defaults first: `window_features` then applies the size and position
        // the page asked for, when it asked.
        let mut builder = WebviewWindowBuilder::new(&app, label, blank)
            .title("Quantized")
            .inner_size(960.0, 680.0)
            .min_inner_size(360.0, 240.0)
            // Same background as the main window, so a new window does not
            // flash white before the page paints.
            .background_color(Color(0x15, 0x13, 0x1b, 0xff))
            .window_features(features)
            .disable_drag_drop_handler()
            .visible(!hidden)
            // The page sets document.title; the OS title bar and taskbar follow.
            .on_document_title_changed(move |w, t| on_title.on_title(&w, &t))
            // A new window swaps its first blank document: write the frame into the new one.
            .on_page_load(move |w, load| {
                if load.event() == PageLoadEvent::Finished {
                    on_load.schedule(&w);
                }
            });
        if let Some(icon) = app.default_window_icon().cloned() {
            if let Ok(b) = builder.icon(icon) {
                builder = b;
            } else {
                return NewWindowResponse::Deny;
            }
        }
        match builder.build() {
            Ok(window) => {
                close_with_page(&window);
                place.watch(&window);
                NewWindowResponse::Create { window }
            }
            Err(_) => NewWindowResponse::Deny,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_main_may_open_an_empty_window() {
        assert!(allow_new_window("main", "about:blank", 0));
        assert!(!allow_new_window("popout-0", "about:blank", 0));
        assert!(!allow_new_window("anything", "about:blank", 0));
    }

    #[test]
    fn every_other_url_is_refused() {
        for url in [
            "https://example.com/",
            "http://127.0.0.1:8000/",
            "file:///C:/Windows/notepad.exe",
            "javascript:alert(1)",
            "data:text/html,<b>x</b>",
            "about:blank#x",
            "about:srcdoc",
            "",
        ] {
            assert!(!allow_new_window("main", url, 0), "{url}");
        }
    }

    #[test]
    fn the_number_of_pop_outs_is_capped() {
        assert!(allow_new_window("main", "about:blank", MAX_POPOUTS - 1));
        assert!(!allow_new_window("main", "about:blank", MAX_POPOUTS));
    }

    #[test]
    fn labels_are_distinct_from_main_and_reuse_gaps() {
        assert!(!is_popout_label(MAIN_LABEL));
        assert!(is_popout_label("popout-3"));
        assert_eq!(next_label(|_| false), "popout-0");
        assert_eq!(
            next_label(|l| l == "popout-0" || l == "popout-1"),
            "popout-2"
        );
        assert_eq!(
            next_label(|l| l == "popout-0" || l == "popout-2"),
            "popout-1"
        );
    }

    #[test]
    fn the_blank_url_parses_as_the_filter_sees_it() {
        let url: Url = BLANK.parse().unwrap();
        assert_eq!(url.as_str(), BLANK);
    }
}
