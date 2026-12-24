// Where a pop-out window stands, so the page can open it there again (plans/MULTI_WINDOW_PLAN.md step 7).
//
// The page and the shell have no message channel, so two existing paths carry it:
//
//   shell to page  the shell writes `window.__qzFrame = {x, y, w, h, max}` into the pop-out's own document
//                  after it moves, resizes or changes scale. x, y: outer position in PHYSICAL pixels (the only
//                  unambiguous ones when screens differ in scaling). w, h: inner size in LOGICAL pixels.
//   page to shell  a pop-out with a stored place is opened with `left=0,top=0` (only a marker: WebView2
//                  reports Left and Top as unsigned numbers, so a screen left of or above the main one cannot
//                  be said there) and is built hidden. The page then sets its document title to
//                  `qz-place:x,y,w,h,max` once; the shell reads the title it already listens to, places the
//                  window on a screen that exists now, shows it and answers `window.__qzPlaced = true`.
//
// The window always becomes visible: a timer shows it when no place arrives.

use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use tauri::{
    AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow, WindowEvent,
};

pub const PLACE_PREFIX: &str = "qz-place:";
/// Logical pixels: the title bar's height, how much of its width must be on a screen to be grabbed, and what
/// the window's frame adds around the inner size.
const TITLE_H: f64 = 32.0;
const GRAB_W: f64 = 120.0;
const FRAME_W: f64 = 16.0;
const FRAME_H: f64 = 40.0;
/// Moves and resizes arrive in floods: one write per this long.
const COALESCE: Duration = Duration::from_millis(150);
/// A hidden window is shown after this long even when the page sent no place.
const SHOW_ANYWAY: Duration = Duration::from_secs(2);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Place {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
    pub max: bool,
}

/// A monitor's work area in physical pixels, and its scale factor.
#[derive(Clone, Copy, Debug)]
pub struct Screen {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
    pub scale: f64,
}

/// Where to put the window: all physical pixels, `w`, `h` the inner size.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Target {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
}

/// `qz-place:x,y,w,h,max`, whole numbers only; anything else is not a place.
pub fn parse_place(title: &str) -> Option<Place> {
    let mut n = title.strip_prefix(PLACE_PREFIX)?.split(',');
    let mut next = || n.next()?.parse::<i32>().ok();
    let (x, y, w, h, max) = (next()?, next()?, next()?, next()?, next()?);
    let pos = -100_000..=100_000;
    let size = 100..=20_000;
    if n.next().is_some()
        || !pos.contains(&x)
        || !pos.contains(&y)
        || !size.contains(&w)
        || !size.contains(&h)
        || !(0..=1).contains(&max)
    {
        return None;
    }
    Some(Place {
        x,
        y,
        w: w as u32,
        h: h as u32,
        max: max == 1,
    })
}

/// The script that hands the frame to the page: built from integers and booleans only.
pub fn frame_script(p: &Place) -> String {
    format!(
        "window.__qzFrame={{x:{},y:{},w:{},h:{},max:{}}};",
        p.x, p.y, p.w, p.h, p.max
    )
}

fn px(logical: f64, scale: f64) -> i32 {
    (logical * scale).round() as i32
}

/// Fit a stored place to the screens that exist now. Enough of the title bar must lie in a work area;
/// otherwise the window is centred on `main`. A size larger than the work area shrinks to it, and a shrunk
/// side starts at the work area's edge. `None` only without any screen.
pub fn clamp(p: &Place, screens: &[Screen], main: usize) -> Option<Target> {
    let grab = |s: &Screen| -> i64 {
        let w = px(p.w as f64, s.scale);
        let across = (p.x + w).min(s.x + s.w as i32) - p.x.max(s.x);
        let down = (p.y + px(TITLE_H, s.scale)).min(s.y + s.h as i32) - p.y.max(s.y);
        let enough = across >= px(GRAB_W, s.scale).min(w) && down >= px(TITLE_H / 2.0, s.scale);
        if enough {
            across as i64 * down as i64
        } else {
            0
        }
    };
    let on = screens
        .iter()
        .filter(|s| grab(s) > 0)
        .max_by_key(|s| grab(s));
    let s = on
        .or_else(|| screens.get(main))
        .or_else(|| screens.first())?;
    let room =
        |physical: u32, frame: f64| (physical as f64 / s.scale - frame).floor().max(1.0) as u32;
    let (max_w, max_h) = (room(s.w, FRAME_W), room(s.h, FRAME_H));
    let w = px(p.w.min(max_w) as f64, s.scale);
    let h = px(p.h.min(max_h) as f64, s.scale);
    let (x, y) = if on.is_some() {
        (
            if p.w > max_w { s.x } else { p.x },
            if p.h > max_h { s.y } else { p.y },
        )
    } else {
        (
            s.x + ((s.w as i32 - w - px(FRAME_W, s.scale)) / 2).max(0),
            s.y + ((s.h as i32 - h - px(FRAME_H, s.scale)) / 2).max(0),
        )
    };
    Some(Target {
        x,
        y,
        w: w as u32,
        h: h as u32,
    })
}

#[derive(Default)]
struct State {
    /// Built hidden and not yet placed: nothing is written, or the default place would replace the stored one.
    waiting: bool,
    placed: bool,
    queued: bool,
    /// The last frame while neither maximised nor minimised.
    normal: Option<Place>,
}

/// One per pop-out.
#[derive(Clone, Default)]
pub struct Tracker(Arc<Mutex<State>>);

impl Tracker {
    pub fn new(hidden: bool) -> Self {
        let t = Self::default();
        t.state().waiting = hidden;
        t
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Follow the built window, and make sure a hidden one is shown.
    pub fn watch(&self, window: &WebviewWindow) {
        let (tracker, win) = (self.clone(), window.clone());
        window.on_window_event(move |event| {
            if matches!(
                event,
                WindowEvent::Moved(_)
                    | WindowEvent::Resized(_)
                    | WindowEvent::ScaleFactorChanged { .. }
                    | WindowEvent::Focused(_)
            ) {
                tracker.schedule(&win);
            }
        });
        if self.state().waiting {
            let tracker = self.clone();
            later(window, SHOW_ANYWAY, move |win| {
                if std::mem::take(&mut tracker.state().waiting) {
                    let _ = win.show();
                    let _ = win.set_focus();
                    tracker.schedule(&win);
                }
            });
        }
        self.schedule(window);
    }

    /// The pop-out's title changed: a place from the page, or a real title for the OS.
    pub fn on_title(&self, window: &WebviewWindow, title: &str) {
        if !title.starts_with(PLACE_PREFIX) {
            let _ = window.set_title(title);
            self.schedule(window);
            return;
        }
        let Some(place) = parse_place(title) else {
            return;
        };
        if std::mem::replace(&mut self.state().placed, true) {
            return; // once per window
        }
        let tracker = self.clone();
        // Not inside the web view's own callback: moving the window resizes that web view.
        later(window, Duration::ZERO, move |win| {
            tracker.place(&win, place)
        });
    }

    fn place(&self, window: &WebviewWindow, place: Place) {
        let screen = |m: &Monitor| Screen {
            x: m.work_area().position.x,
            y: m.work_area().position.y,
            w: m.work_area().size.width,
            h: m.work_area().size.height,
            scale: m.scale_factor(),
        };
        let monitors = window.available_monitors().unwrap_or_default();
        let main_at = window
            .app_handle()
            .get_webview_window(crate::popout::MAIN_LABEL)
            .and_then(|m| m.current_monitor().ok().flatten())
            .and_then(|m| monitors.iter().position(|n| n.position() == m.position()))
            .unwrap_or(0);
        let screens: Vec<Screen> = monitors.iter().map(screen).collect();
        if let Some(t) = clamp(&place, &screens, main_at) {
            let at = PhysicalPosition::new(t.x, t.y);
            // Position first (the window takes that screen's scale), then the size, then the position again:
            // a change of scale on the way may have moved it.
            let _ = window.set_position(at);
            let _ = window.set_size(PhysicalSize::new(t.w, t.h));
            let _ = window.set_position(at);
        }
        self.state().waiting = false;
        let _ = window.show();
        if place.max {
            // The rectangle set above is what Restore goes back to.
            self.state().normal = read(window);
            let _ = window.maximize();
        }
        let _ = window.set_focus();
        let _ = window.eval("window.__qzPlaced=true;");
        self.schedule(window);
    }

    /// Write the frame a moment from now; further calls until then are covered by that write.
    pub fn schedule(&self, window: &WebviewWindow) {
        if std::mem::replace(&mut self.state().queued, true) {
            return;
        }
        let tracker = self.clone();
        later(window, COALESCE, move |win| tracker.write(&win));
    }

    fn write(&self, window: &WebviewWindow) {
        let waiting = {
            let mut state = self.state();
            state.queued = false;
            state.waiting
        };
        if waiting || window.is_minimized().unwrap_or(true) {
            return;
        }
        let max = window.is_maximized().unwrap_or(false);
        let frame = if max {
            self.state().normal.map(|p| Place { max: true, ..p })
        } else {
            let now = read(window);
            self.state().normal = now;
            now
        };
        if let Some(p) = frame {
            let _ = window.eval(frame_script(&p));
        }
    }
}

fn read(window: &WebviewWindow) -> Option<Place> {
    let at = window.outer_position().ok()?;
    let size = window.inner_size().ok()?;
    let scale = window.scale_factor().ok()?;
    Some(Place {
        x: at.x,
        y: at.y,
        w: (size.width as f64 / scale).round() as u32,
        h: (size.height as f64 / scale).round() as u32,
        max: false,
    })
}

/// Run `f` on the main thread after `wait`, when the window still exists.
fn later(window: &WebviewWindow, wait: Duration, f: impl FnOnce(WebviewWindow) + Send + 'static) {
    let app: AppHandle = window.app_handle().clone();
    let label = window.label().to_string();
    std::thread::spawn(move || {
        std::thread::sleep(wait);
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(window) = handle.get_webview_window(&label) {
                f(window);
            }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The owner's desk: 2560x1440 at 100 % (primary), a 4K screen to its left at 150 %; taskbars below.
    const PRIMARY: Screen = Screen {
        x: 0,
        y: 0,
        w: 2560,
        h: 1392,
        scale: 1.0,
    };
    const LEFT: Screen = Screen {
        x: -3840,
        y: 0,
        w: 3840,
        h: 2088,
        scale: 1.5,
    };

    fn place(x: i32, y: i32, w: u32, h: u32) -> Place {
        Place {
            x,
            y,
            w,
            h,
            max: false,
        }
    }

    fn fit(p: Place, screens: &[Screen]) -> Target {
        clamp(&p, screens, 0).unwrap()
    }

    fn target(x: i32, y: i32, w: u32, h: u32) -> Target {
        Target { x, y, w, h }
    }

    #[test]
    fn a_place_on_either_screen_is_kept_and_sized_at_that_screens_scale() {
        let both = [PRIMARY, LEFT];
        assert_eq!(
            fit(place(-3000, 100, 960, 680), &both),
            target(-3000, 100, 1440, 1020)
        );
        assert_eq!(
            fit(place(400, 200, 960, 680), &both),
            target(400, 200, 960, 680)
        );
    }

    #[test]
    fn a_missing_monitor_centres_the_window_on_the_main_one() {
        assert_eq!(
            fit(place(-3000, 100, 960, 680), &[PRIMARY]),
            target(792, 336, 960, 680)
        );
        // `main` may be the second screen.
        let t = clamp(&place(9000, 0, 960, 680), &[PRIMARY, LEFT], 1).unwrap();
        assert_eq!((t.w, t.h), (1440, 1020));
        assert!(t.x >= LEFT.x && t.x + 1440 <= 0, "{t:?}");
        assert!(clamp(&place(0, 0, 960, 680), &[], 0).is_none());
    }

    #[test]
    fn partly_off_screen_is_kept_only_while_the_title_bar_can_be_grabbed() {
        let both = [PRIMARY, LEFT];
        // 200 px of title bar still on the primary screen's right edge: kept.
        assert_eq!(fit(place(2360, 50, 960, 680), &both).x, 2360);
        // 40 px: centred instead.
        assert_eq!(fit(place(2520, 50, 960, 680), &both).x, 792);
        // Title bar above the top, or below the work area: centred.
        assert_eq!(
            fit(place(100, -100, 960, 680), &both),
            target(792, 336, 960, 680)
        );
        assert_eq!(
            fit(place(100, 1390, 960, 680), &both),
            target(792, 336, 960, 680)
        );
        // Straddling the two screens: kept, sized for the one holding more of the title bar.
        assert_eq!(
            fit(place(-1300, 100, 960, 680), &both),
            target(-1300, 100, 1440, 1020)
        );
    }

    #[test]
    fn a_size_larger_than_the_work_area_shrinks_to_it() {
        assert_eq!(
            fit(place(300, 100, 4000, 3000), &[PRIMARY, LEFT]),
            target(0, 0, 2544, 1352)
        );
        let t = fit(place(-3800, 100, 4000, 680), &[PRIMARY, LEFT]);
        assert_eq!(t, target(-3840, 100, 3816, 1020));
    }

    #[test]
    fn the_title_protocol_takes_whole_numbers_only() {
        assert_eq!(
            parse_place("qz-place:-3000,100,960,680,1"),
            Some(Place {
                x: -3000,
                y: 100,
                w: 960,
                h: 680,
                max: true
            })
        );
        for bad in [
            "Curve fit",
            "qz-place:",
            "qz-place:1,2,960,680",
            "qz-place:1,2,960,680,0,9",
            "qz-place:1.5,2,960,680,0",
            "qz-place:1,2,-960,680,0",
            "qz-place:1,2,960,999999,0",
            "qz-place:999999,2,960,680,0",
            "qz-place:1,2,960,680,2",
            "qz-place:1,2,960,680,x",
        ] {
            assert_eq!(parse_place(bad), None, "{bad}");
        }
    }

    #[test]
    fn the_script_carries_only_numbers_and_booleans() {
        assert_eq!(
            frame_script(&place(-3840, 0, 960, 680)),
            "window.__qzFrame={x:-3840,y:0,w:960,h:680,max:false};"
        );
    }
}
