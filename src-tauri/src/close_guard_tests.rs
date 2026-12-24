use super::*;

use Action::{Ask, NotResponding, Nothing, Proceed};
use Intent::{Exit, Update};
use State::{Acknowledged, Armed, Asked, Closing, Disarmed};

fn close(intent: Intent, now: Instant) -> Event {
    Event::CloseRequested { intent, now }
}

fn asked(deadline: Option<Instant>, intent: Intent) -> State {
    Asked { deadline, intent }
}

/// Every event, at time `now`.
fn events(now: Instant) -> [Event; 10] {
    [
        Event::Guard { armed: true },
        Event::Guard { armed: false },
        Event::PageGone,
        close(Exit, now),
        Event::Ack,
        Event::Decision { close: true },
        Event::Decision { close: false },
        Event::Tick { now },
        Event::Override { close: true },
        Event::Override { close: false },
    ]
}

/// One row of the table: the (state, action) for each of `events(now)`.
fn check(state: State, now: Instant, want: [(State, Action); 10]) {
    for (event, want) in events(now).into_iter().zip(want) {
        assert_eq!(step(state, event), want, "{state:?} + {event:?}");
    }
}

#[test]
fn every_transition_from_disarmed() {
    let same = (Disarmed, Nothing);
    check(
        Disarmed,
        Instant::now(),
        [
            (Armed, Nothing),
            same,
            same,
            (Closing, Proceed(Exit)),
            same,
            same,
            same,
            same,
            same,
            same,
        ],
    );
}

#[test]
fn every_transition_from_armed() {
    let now = Instant::now();
    let same = (Armed, Nothing);
    let gone = (Disarmed, Nothing);
    check(
        Armed,
        now,
        [
            same,
            gone,
            gone,
            (asked(Some(now + ACK_TIMEOUT), Exit), Ask),
            same,
            same,
            same,
            same,
            same,
            same,
        ],
    );
}

#[test]
fn every_transition_while_waiting_for_the_acknowledgement() {
    let now = Instant::now();
    let deadline = Some(now + ACK_TIMEOUT);
    let state = asked(deadline, Exit);
    let same = (state, Nothing);
    let gone = (Disarmed, Nothing);
    check(
        state,
        now,
        [
            same,
            gone,
            gone,
            (state, Ask),
            (Acknowledged { intent: Exit }, Nothing),
            (Closing, Proceed(Exit)),
            (Armed, Nothing),
            same,
            same,
            same,
        ],
    );
}

#[test]
fn every_transition_while_the_not_responding_question_is_up() {
    let now = Instant::now();
    let state = asked(None, Exit);
    let same = (state, Nothing);
    let gone = (Disarmed, Nothing);
    check(
        state,
        now,
        [
            same,
            gone,
            gone,
            same,
            (Acknowledged { intent: Exit }, Nothing),
            (Closing, Proceed(Exit)),
            (Armed, Nothing),
            same,
            (Closing, Proceed(Exit)),
            (Armed, Nothing),
        ],
    );
}

#[test]
fn every_transition_from_acknowledged() {
    let now = Instant::now();
    let state = Acknowledged { intent: Exit };
    let same = (state, Nothing);
    let gone = (Disarmed, Nothing);
    check(
        state,
        now,
        [
            same,
            gone,
            gone,
            (asked(Some(now + ACK_TIMEOUT), Exit), Ask),
            same,
            (Closing, Proceed(Exit)),
            (Armed, Nothing),
            same,
            (Closing, Proceed(Exit)),
            same,
        ],
    );
}

#[test]
fn closing_is_terminal_and_lets_requests_through() {
    let same = (Closing, Nothing);
    check(
        Closing,
        Instant::now(),
        [
            same,
            same,
            same,
            (Closing, Proceed(Exit)),
            same,
            same,
            same,
            same,
            same,
            same,
        ],
    );
}

#[test]
fn the_timeout_fires_at_the_deadline_and_not_before() {
    let now = Instant::now();
    let (state, _) = step(Armed, close(Exit, now));
    let early = now + ACK_TIMEOUT - Duration::from_millis(1);
    assert_eq!(step(state, Event::Tick { now: early }), (state, Nothing));
    let due = now + ACK_TIMEOUT;
    assert_eq!(
        step(state, Event::Tick { now: due }),
        (asked(None, Exit), NotResponding)
    );
    // Once only.
    assert_eq!(
        step(asked(None, Exit), Event::Tick { now: due }),
        (asked(None, Exit), Nothing)
    );
}

#[test]
fn asking_again_does_not_postpone_the_timeout() {
    let now = Instant::now();
    let (first, _) = step(Armed, close(Exit, now));
    let (again, action) = step(first, close(Exit, now + Duration::from_secs(2)));
    assert_eq!((again, action), (first, Ask));
}

#[test]
fn an_older_timer_does_not_cut_a_later_question_short() {
    let now = Instant::now();
    let (state, _) = step(
        Acknowledged { intent: Exit },
        close(Exit, now + Duration::from_secs(10)),
    );
    let stale = Event::Tick {
        now: now + ACK_TIMEOUT,
    };
    assert_eq!(step(state, stale), (state, Nothing));
}

#[test]
fn an_update_stays_an_update_through_a_second_request() {
    let now = Instant::now();
    let (state, _) = step(Armed, close(Update, now));
    let (state, _) = step(state, close(Exit, now));
    let (state, _) = step(state, Event::Ack);
    let (state, _) = step(state, close(Exit, now));
    assert_eq!(
        step(state, Event::Decision { close: true }),
        (Closing, Proceed(Update))
    );
    let (state, _) = step(Armed, close(Exit, now));
    assert_eq!(
        step(state, close(Update, now)).0,
        asked(Some(now + ACK_TIMEOUT), Update)
    );
}

#[test]
fn a_disarmed_update_goes_straight_ahead() {
    assert_eq!(
        step(Disarmed, close(Update, Instant::now())),
        (Closing, Proceed(Update))
    );
}
