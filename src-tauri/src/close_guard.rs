// The unsaved-changes guard on the main window, as a pure state machine: the
// page decides, the shell enforces (plans/TAURI_NATIVE_BRIDGE_PLAN.md,
// "Unsaved changes on close"). The page arms it over the sidecar's pipe; a
// close asked for while armed is held until the page says what to do. A page
// that does not acknowledge in ACK_TIMEOUT gets a native "not responding"
// question, so it can never trap the user. close_flow.rs does the effects.

use std::time::{Duration, Instant};

/// How long the page has to acknowledge a close request.
pub const ACK_TIMEOUT: Duration = Duration::from_secs(3);

/// What the held-back request was for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Intent {
    /// The window's close button or tray Quit.
    Exit,
    /// Update & Restart: install the downloaded update.
    #[cfg_attr(not(target_os = "windows"), allow(dead_code))]
    Update,
}

impl Intent {
    /// Two requests in one question: installing also exits, so it wins.
    fn merge(self, other: Intent) -> Intent {
        if self == Intent::Update || other == Intent::Update {
            Intent::Update
        } else {
            Intent::Exit
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum State {
    /// Nothing to ask: close at once.
    #[default]
    Disarmed,
    /// The page wants to be asked.
    Armed,
    /// Asked, not yet acknowledged. No deadline: the "not responding"
    /// question is up.
    Asked {
        deadline: Option<Instant>,
        intent: Intent,
    },
    /// The page has the question; it may take as long as the user likes.
    Acknowledged { intent: Intent },
    /// Approved. Terminal.
    Closing,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    /// The page's `close_guard` notice.
    Guard { armed: bool },
    /// The page went away: a navigation or reload, or the server's pipe ended.
    PageGone,
    /// The user (or the updater) wants to close.
    CloseRequested { intent: Intent, now: Instant },
    /// The page's `close_ack` notice.
    Ack,
    /// The page's `close_decision` notice.
    Decision { close: bool },
    /// The acknowledgement timer fired.
    Tick { now: Instant },
    /// The user's answer to the "not responding" question.
    Override { close: bool },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Nothing,
    /// Go ahead with the request.
    Proceed(Intent),
    /// Keep the window and ask the page (again).
    Ask,
    /// Keep the window and ask the user natively.
    NotResponding,
}

/// The next state and what to do about it. A close request is held back by
/// every action but `Proceed`.
pub fn step(state: State, event: Event) -> (State, Action) {
    use Action::{Ask, NotResponding, Nothing, Proceed};
    use State::{Acknowledged, Armed, Asked, Closing, Disarmed};
    let same = (state, Nothing);
    let approve = |intent| (Closing, Proceed(intent));
    match (state, event) {
        (Closing, Event::CloseRequested { intent, .. }) => approve(intent),
        (Closing, _) => same,

        (Disarmed, Event::Guard { armed: true }) => (Armed, Nothing),
        (Disarmed, Event::CloseRequested { intent, .. }) => approve(intent),
        (Disarmed, _) => same,

        (_, Event::Guard { armed: false } | Event::PageGone) => (Disarmed, Nothing),
        (_, Event::Guard { armed: true }) => same,

        (Armed, Event::CloseRequested { intent, now }) => (
            Asked {
                deadline: Some(now + ACK_TIMEOUT),
                intent,
            },
            Ask,
        ),
        // Unasked, the page cannot close the app.
        (Armed, _) => same,

        (Asked { intent, .. }, Event::Ack) => (Acknowledged { intent }, Nothing),
        (Asked { intent, .. } | Acknowledged { intent }, Event::Decision { close }) => {
            if close {
                approve(intent)
            } else {
                (Armed, Nothing)
            }
        }
        // The deadline is kept: repeated requests must not postpone it.
        (
            Asked { deadline, intent },
            Event::CloseRequested {
                intent: again,
                now: _,
            },
        ) => (
            Asked {
                deadline,
                intent: intent.merge(again),
            },
            if deadline.is_some() { Ask } else { Nothing },
        ),
        (
            Asked {
                deadline: Some(deadline),
                intent,
            },
            Event::Tick { now },
        ) if now >= deadline => (
            Asked {
                deadline: None,
                intent,
            },
            NotResponding,
        ),
        (
            Asked {
                deadline: None,
                intent,
            },
            Event::Override { close },
        ) => {
            if close {
                approve(intent)
            } else {
                (Armed, Nothing)
            }
        }
        (Asked { .. }, _) => same,

        // Asked again: the page must acknowledge again, so one that froze
        // after its first acknowledgement cannot trap the user either.
        (Acknowledged { intent }, Event::CloseRequested { intent: again, now }) => (
            Asked {
                deadline: Some(now + ACK_TIMEOUT),
                intent: intent.merge(again),
            },
            Ask,
        ),
        // It answered late, but the user has already said "close anyway".
        (Acknowledged { intent }, Event::Override { close: true }) => approve(intent),
        (Acknowledged { .. }, _) => same,
    }
}

#[cfg(test)]
#[path = "close_guard_tests.rs"]
mod tests;
