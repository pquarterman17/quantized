// The unsaved-changes guard on the main window, as a pure state machine: the
// page decides, the shell enforces (plans/TAURI_NATIVE_BRIDGE_PLAN.md,
// "Unsaved changes on close"). The page arms it over the sidecar's pipe; a
// close asked for while armed is held until the page says what to do. A page
// that does not acknowledge in ACK_TIMEOUT gets a native "not responding"
// question, so it can never trap the user. close_flow.rs does the effects.
//
// Numbered requests: every request sent to the page carries a number the
// caller makes strictly increasing, and the page echoes the number of the
// request it is answering. A decision counts only when it echoes the newest
// request sent: one for an older request (the user closed again meanwhile),
// for a number never sent, or with no number at all is ignored, so the window
// stays and the newest request stays held. The acknowledgement is not
// numbered: it only says the page is alive.
//
// A request that did not reach the page: the number is taken when the request
// is decided, before it is sent, because the page may answer before the send
// returns. If the send then fails, the page's question (if it has one) still
// names the request before it, and the caller says so with `Unsent`: the guard
// goes back to holding that number (or, with none before it, no number at all:
// no decision is then taken), phase and deadline unchanged, so the "not
// responding" question comes when it would have. While no number is held, an
// acknowledgement changes nothing: it cannot be for a request the page can
// answer (a send that hung earlier got through late), and the deadline must
// keep running. If one was taken before the send failed, no deadline is left
// and the user is asked natively at once. `Sends` keeps, for each
// request on its way, the number to go back to.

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
    /// `seq`, here and below: the number of the newest request sent to the
    /// page. 0: the page was sent none it can answer (the only send failed).
    Asked {
        deadline: Option<Instant>,
        intent: Intent,
        seq: u64,
    },
    /// The page has the question; it may take as long as the user likes.
    Acknowledged { intent: Intent, seq: u64 },
    /// Approved. Terminal.
    Closing,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    /// The page's `close_guard` notice.
    Guard { armed: bool },
    /// The page went away: a navigation or reload, or the server's pipe ended.
    PageGone,
    /// The user (or the updater) wants to close. `seq` is greater than every
    /// number before it; it is sent to the page only with `Ask`.
    CloseRequested {
        intent: Intent,
        now: Instant,
        seq: u64,
    },
    /// The page's `close_ack` notice.
    Ack,
    /// The page's `close_decision` notice: its answer to request `seq`. None
    /// (not said) is refused.
    Decision { close: bool, seq: Option<u64> },
    /// The acknowledgement timer fired.
    Tick { now: Instant },
    /// The user's answer to the "not responding" question.
    Override { close: bool },
    /// The send of request `seq` failed: the page never got it. `previous` is
    /// the request held before it; None: there was none.
    Unsent { seq: u64, previous: Option<u64> },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Nothing,
    /// Go ahead with the request.
    Proceed(Intent),
    /// Keep the window and send the page the request with this number.
    Ask(u64),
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

        (Armed, Event::CloseRequested { intent, now, seq }) => (
            Asked {
                deadline: Some(now + ACK_TIMEOUT),
                intent,
                seq,
            },
            Ask(seq),
        ),
        // Unasked, the page cannot close the app.
        (Armed, _) => same,

        // Not while no number is held: the deadline must keep running.
        (Asked { seq: 0, .. }, Event::Ack) => same,
        (Asked { intent, seq, .. }, Event::Ack) => (Acknowledged { intent, seq }, Nothing),
        // Only the answer to the newest request sent. An older one must not
        // stand in for it: the user has closed again since.
        (
            Asked { intent, seq, .. } | Acknowledged { intent, seq },
            Event::Decision {
                close,
                seq: answered,
            },
        ) => {
            if seq == 0 || answered != Some(seq) {
                same
            } else if close {
                approve(intent)
            } else {
                (Armed, Nothing)
            }
        }
        // Back to the number the page can still answer; with none before it,
        // to no number. The deadline still runs.
        (
            Asked {
                deadline,
                intent,
                seq,
            },
            Event::Unsent {
                seq: lost,
                previous,
            },
        ) if seq == lost => (
            Asked {
                deadline,
                intent,
                seq: previous.unwrap_or(0),
            },
            Nothing,
        ),
        (
            Acknowledged { intent, seq },
            Event::Unsent {
                seq: lost,
                previous: Some(previous),
            },
        ) if seq == lost => (
            Acknowledged {
                intent,
                seq: previous,
            },
            Nothing,
        ),
        // Acknowledged for something else and nothing to answer: no deadline
        // is running, so only the native question is left.
        (
            Acknowledged { intent, seq },
            Event::Unsent {
                seq: lost,
                previous: None,
            },
        ) if seq == lost => (
            Asked {
                deadline: None,
                intent,
                seq: 0,
            },
            NotResponding,
        ),
        // Nothing is sent while the "not responding" question is up, so the
        // held number stands.
        (
            Asked {
                deadline: None,
                intent,
                seq,
            },
            Event::CloseRequested { intent: again, .. },
        ) => (
            Asked {
                deadline: None,
                intent: intent.merge(again),
                seq,
            },
            Nothing,
        ),
        // The deadline is kept: repeated requests must not postpone it.
        (
            Asked {
                deadline, intent, ..
            },
            Event::CloseRequested {
                intent: again,
                now: _,
                seq,
            },
        ) => (
            Asked {
                deadline,
                intent: intent.merge(again),
                seq,
            },
            Ask(seq),
        ),
        (
            Asked {
                deadline: Some(deadline),
                intent,
                seq,
            },
            Event::Tick { now },
        ) if now >= deadline => (
            Asked {
                deadline: None,
                intent,
                seq,
            },
            NotResponding,
        ),
        (
            Asked {
                deadline: None,
                intent,
                ..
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
        (
            Acknowledged { intent, .. },
            Event::CloseRequested {
                intent: again,
                now,
                seq,
            },
        ) => (
            Asked {
                deadline: Some(now + ACK_TIMEOUT),
                intent: intent.merge(again),
                seq,
            },
            Ask(seq),
        ),
        // It answered late, but the user has already said "close anyway".
        (Acknowledged { intent, .. }, Event::Override { close: true }) => approve(intent),
        (Acknowledged { .. }, _) => same,
    }
}

/// The number of the request `state` holds; None when it holds none.
pub fn held_seq(state: State) -> Option<u64> {
    match state {
        State::Asked { seq, .. } | State::Acknowledged { seq, .. } if seq != 0 => Some(seq),
        _ => None,
    }
}

/// The requests on their way to the page, each with the number that was held
/// when it was sent. Sends overlap and can fail in any order, so a failed one
/// is taken out of the chain: a later request then goes back past it.
#[derive(Debug, Default)]
pub struct Sends {
    before: Vec<(u64, Option<u64>)>,
}

impl Sends {
    pub fn sending(&mut self, seq: u64, before: Option<u64>) {
        self.before.push((seq, before));
    }

    pub fn arrived(&mut self, seq: u64) {
        self.before.retain(|(sent, _)| *sent != seq);
    }

    /// The event for a failed send of `seq`.
    pub fn lost(&mut self, seq: u64) -> Event {
        let at = self.before.iter().position(|(sent, _)| *sent == seq);
        let previous = at.and_then(|i| self.before.remove(i).1);
        for (_, before) in &mut self.before {
            if *before == Some(seq) {
                *before = previous;
            }
        }
        Event::Unsent { seq, previous }
    }
}

#[cfg(test)]
#[path = "close_guard_tests.rs"]
mod tests;
