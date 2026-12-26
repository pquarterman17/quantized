use super::*;

use Action::{Ask, NotResponding, Nothing, Proceed};
use Intent::{Exit, Update};
use State::{Acknowledged, Armed, Asked, Closing, Disarmed};

/// The number of the request the tables' holding states hold.
const HELD: u64 = 4;
/// The next close request's number.
const NEXT: u64 = 5;

fn close(intent: Intent, now: Instant) -> Event {
    close_n(intent, now, NEXT)
}

fn close_n(intent: Intent, now: Instant, seq: u64) -> Event {
    Event::CloseRequested { intent, now, seq }
}

fn asked(deadline: Option<Instant>, intent: Intent) -> State {
    asked_n(deadline, intent, HELD)
}

fn asked_n(deadline: Option<Instant>, intent: Intent, seq: u64) -> State {
    Asked {
        deadline,
        intent,
        seq,
    }
}

fn acked(intent: Intent) -> State {
    Acknowledged { intent, seq: HELD }
}

fn decide(close: bool, seq: u64) -> Event {
    Event::Decision {
        close,
        seq: Some(seq),
    }
}

/// Every event, at time `now`.
fn events(now: Instant) -> [Event; 10] {
    [
        Event::Guard { armed: true },
        Event::Guard { armed: false },
        Event::PageGone,
        close(Exit, now),
        Event::Ack,
        decide(true, HELD),
        decide(false, HELD),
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
            (asked_n(Some(now + ACK_TIMEOUT), Exit, NEXT), Ask(NEXT)),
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
            (asked_n(deadline, Exit, NEXT), Ask(NEXT)),
            (acked(Exit), Nothing),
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
            (acked(Exit), Nothing),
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
    let state = acked(Exit);
    let same = (state, Nothing);
    let gone = (Disarmed, Nothing);
    check(
        state,
        now,
        [
            same,
            gone,
            gone,
            (asked_n(Some(now + ACK_TIMEOUT), Exit, NEXT), Ask(NEXT)),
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
    let (state, _) = step(Armed, close_n(Exit, now, HELD));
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
    let (again, action) = step(first, close_n(Exit, now + Duration::from_secs(2), NEXT + 1));
    let want = asked_n(Some(now + ACK_TIMEOUT), Exit, NEXT + 1);
    assert_eq!((again, action), (want, Ask(NEXT + 1)));
}

#[test]
fn an_older_timer_does_not_cut_a_later_question_short() {
    let now = Instant::now();
    let (state, _) = step(acked(Exit), close(Exit, now + Duration::from_secs(10)));
    let stale = Event::Tick {
        now: now + ACK_TIMEOUT,
    };
    assert_eq!(step(state, stale), (state, Nothing));
}

#[test]
fn an_update_stays_an_update_through_a_second_request() {
    let now = Instant::now();
    let (state, _) = step(Armed, close_n(Update, now, 1));
    let (state, _) = step(state, close_n(Exit, now, 2));
    let (state, _) = step(state, Event::Ack);
    let (state, _) = step(state, close_n(Exit, now, 3));
    assert_eq!(step(state, decide(true, 3)), (Closing, Proceed(Update)));
    let (state, _) = step(Armed, close_n(Exit, now, 1));
    assert_eq!(
        step(state, close_n(Update, now, 2)).0,
        asked_n(Some(now + ACK_TIMEOUT), Update, 2)
    );
}

#[test]
fn a_disarmed_update_goes_straight_ahead() {
    assert_eq!(
        step(Disarmed, close(Update, Instant::now())),
        (Closing, Proceed(Update))
    );
}

// -- numbered requests ---------------------------------------------------------
// A decision counts only when it echoes the newest request sent to the page.
// The same cases as tests/test_desktop_close_guard.py.

fn holding(now: Instant) -> [State; 3] {
    [
        asked(Some(now + ACK_TIMEOUT), Exit),
        asked(None, Exit),
        acked(Exit),
    ]
}

/// Press close: the request is sent to the page with its number.
fn press(state: State, seq: u64, now: Instant) -> State {
    let (state, action) = step(state, close_n(Exit, now, seq));
    assert_eq!(action, Ask(seq));
    state
}

#[test]
fn only_the_held_request_s_number_answers_it() {
    // Stale, never-sent and missing numbers: the window stays and the request
    // stays held, whichever way the decision points.
    for state in holding(Instant::now()) {
        for close in [true, false] {
            for seq in [Some(HELD - 1), Some(HELD + 1), Some(0), None] {
                let event = Event::Decision { close, seq };
                assert_eq!(
                    step(state, event),
                    (state, Nothing),
                    "{state:?} + {event:?}"
                );
            }
        }
    }
}

#[test]
fn request_then_keep_open_the_old_answer_does_not_cover_the_new_request() {
    // The user closes again while "keep open" for the first request is on its
    // way: the second request stays held for the page's second question.
    let now = Instant::now();
    let (held, _) = step(press(Armed, 1, now), Event::Ack);
    let held = press(held, 2, now);
    assert_eq!(step(held, decide(false, 1)), (held, Nothing));
    assert_eq!(step(held, decide(true, 1)), (held, Nothing));
    assert_eq!(step(held, decide(false, 2)), (Armed, Nothing));
    assert_eq!(step(held, decide(true, 2)), (Closing, Proceed(Exit)));
}

#[test]
fn keep_open_then_request_the_new_request_is_held_and_asked() {
    // The other order: "keep open" lands first, then the user closes again.
    let now = Instant::now();
    let (held, _) = step(press(Armed, 1, now), Event::Ack);
    assert_eq!(step(held, decide(false, 1)), (Armed, Nothing));
    let again = press(Armed, 2, now);
    assert_eq!(again, asked_n(Some(now + ACK_TIMEOUT), Exit, 2));
    assert_eq!(step(again, decide(true, 2)), (Closing, Proceed(Exit)));
}

#[test]
fn both_orders_end_holding_the_second_request() {
    let now = Instant::now();
    let events = [close_n(Exit, now, 2), decide(false, 1)];
    for order in [[0, 1], [1, 0]] {
        let (mut held, _) = step(press(Armed, 1, now), Event::Ack);
        for i in order {
            held = step(held, events[i]).0;
        }
        assert_eq!(held, asked_n(Some(now + ACK_TIMEOUT), Exit, 2), "{order:?}");
    }
}

#[test]
fn a_duplicate_decision_answers_nothing_twice() {
    let now = Instant::now();
    let (held, _) = step(press(Armed, 1, now), Event::Ack);
    assert_eq!(step(held, decide(false, 1)), (Armed, Nothing));
    assert_eq!(step(Armed, decide(false, 1)), (Armed, Nothing));
    assert_eq!(step(Armed, decide(true, 1)), (Armed, Nothing));
    let again = press(Armed, 2, now);
    assert_eq!(step(again, decide(true, 1)), (again, Nothing)); // the copy, late
    assert_eq!(step(Closing, decide(false, 1)), (Closing, Nothing));
}

#[test]
fn the_acknowledgement_keeps_the_number_and_a_repeat_in_the_wait_takes_a_new_one() {
    let now = Instant::now();
    let first = press(Armed, 1, now);
    let second = press(first, 2, now + Duration::from_secs(1));
    // The deadline is the first one's.
    assert_eq!(second, asked_n(Some(now + ACK_TIMEOUT), Exit, 2));
    assert_eq!(
        step(second, Event::Ack),
        (
            Acknowledged {
                intent: Exit,
                seq: 2
            },
            Nothing
        )
    );
}

#[test]
fn no_number_is_taken_while_the_not_responding_question_is_up() {
    // Nothing is sent to the page then, so the page's answer to the request it
    // has still counts, as before. The intent still merges.
    let now = Instant::now();
    let silent = asked(None, Exit);
    assert_eq!(step(silent, close(Exit, now)), (silent, Nothing));
    assert_eq!(
        step(silent, close(Update, now)),
        (asked(None, Update), Nothing)
    );
    assert_eq!(step(silent, decide(true, HELD)), (Closing, Proceed(Exit)));
}

// -- a request that did not reach the page ---------------------------------------
// The same cases as tests/test_desktop_close_guard.py.

fn unsent(seq: u64, previous: Option<u64>) -> Event {
    Event::Unsent { seq, previous }
}

#[test]
fn a_request_that_was_not_sent_gives_the_number_back() {
    // Phase and deadline stay: the page is no more alive than it was.
    let now = Instant::now();
    for state in holding(now) {
        let back = match state {
            Asked { deadline, .. } => asked_n(deadline, Exit, 2),
            _ => Acknowledged {
                intent: Exit,
                seq: 2,
            },
        };
        assert_eq!(step(state, unsent(HELD, Some(2))), (back, Nothing));
        // The page can answer the request it has, and only that one.
        assert_eq!(step(back, decide(true, HELD)), (back, Nothing));
        assert_eq!(step(back, decide(true, 2)), (Closing, Proceed(Exit)));
        assert_eq!(step(back, decide(false, 2)), (Armed, Nothing));
    }
}

#[test]
fn an_unsent_notice_for_another_request_changes_nothing() {
    let [waiting, silent, acknowledged] = holding(Instant::now());
    for state in [Disarmed, Armed, waiting, silent, acknowledged, Closing] {
        for event in [
            unsent(HELD - 1, Some(2)), // an older send: not the one held
            unsent(NEXT, Some(HELD)),
            unsent(NEXT, None),
        ] {
            assert_eq!(
                step(state, event),
                (state, Nothing),
                "{state:?} + {event:?}"
            );
        }
    }
}

#[test]
fn a_lost_request_with_none_before_it_leaves_no_number_to_answer() {
    // The page was sent nothing it could answer, so no decision is taken,
    // whatever number it names; the deadline and the native question stand.
    let now = Instant::now();
    for state in holding(now) {
        // Acknowledged: no deadline is running, so the user is asked at once.
        let (nothing, action) = match state {
            Asked { deadline, .. } => (asked_n(deadline, Exit, 0), Nothing),
            _ => (asked_n(None, Exit, 0), NotResponding),
        };
        assert_eq!(step(state, unsent(HELD, None)), (nothing, action));
        assert_eq!(held_seq(nothing), None);
        for close in [true, false] {
            for seq in [Some(HELD), Some(0), None] {
                let event = Event::Decision { close, seq };
                assert_eq!(step(nothing, event), (nothing, Nothing));
            }
        }
    }
    let due = now + ACK_TIMEOUT;
    assert_eq!(
        step(asked_n(Some(due), Exit, 0), Event::Tick { now: due }),
        (asked_n(None, Exit, 0), NotResponding)
    );
    assert_eq!(
        step(asked_n(None, Exit, 0), Event::Override { close: true }),
        (Closing, Proceed(Exit))
    );
}

#[test]
fn a_request_lost_after_a_lost_first_one_also_leaves_no_number() {
    let now = Instant::now();
    let mut sends = Sends::default();
    let state = press(Armed, 1, now);
    sends.sending(1, None);
    let state = step(state, sends.lost(1)).0;
    sends.sending(2, held_seq(state));
    let state = step(press(state, 2, now), sends.lost(2)).0;
    assert_eq!(state, asked_n(Some(now + ACK_TIMEOUT), Exit, 0));
}

#[test]
fn the_timeout_of_a_lost_repeat_is_the_one_it_had() {
    let now = Instant::now();
    let later = now + Duration::from_secs(1);
    let waiting = asked(Some(now + ACK_TIMEOUT), Exit);
    let lost = step(press(waiting, NEXT, later), unsent(NEXT, Some(HELD))).0;
    assert_eq!(lost, waiting);
    let again = step(press(acked(Exit), NEXT, later), unsent(NEXT, Some(HELD))).0;
    assert_eq!(again, asked(Some(later + ACK_TIMEOUT), Exit));
    let due = Event::Tick {
        now: later + ACK_TIMEOUT,
    };
    assert_eq!(step(again, due), (asked(None, Exit), NotResponding));
}

#[test]
fn a_lost_update_request_is_still_an_update_when_the_page_agrees() {
    // The second request was not delivered, but it was asked for: the page's
    // "close" to the question it has installs the update.
    let now = Instant::now();
    let (state, _) = step(press(Armed, 1, now), Event::Ack);
    let (state, _) = step(state, close_n(Update, now, 2));
    let (state, _) = step(state, unsent(2, Some(1)));
    assert_eq!(step(state, decide(true, 1)), (Closing, Proceed(Update)));
}

#[test]
fn held_is_the_number_only_while_a_request_is_held() {
    let [waiting, silent, acknowledged] = holding(Instant::now());
    assert_eq!(
        [Disarmed, Armed, waiting, silent, acknowledged, Closing].map(held_seq),
        [None, None, Some(HELD), Some(HELD), Some(HELD), None]
    );
}

#[test]
fn sends_name_the_request_to_go_back_to() {
    let mut sends = Sends::default();
    sends.sending(1, None);
    sends.arrived(1);
    sends.sending(2, Some(1));
    assert_eq!(sends.lost(2), unsent(2, Some(1)));
    assert_eq!(sends.lost(2), unsent(2, None)); // told once
    sends.sending(3, None);
    assert_eq!(sends.lost(3), unsent(3, None));
}

#[test]
fn sends_lost_in_either_order_go_back_past_each_other() {
    // Requests 2 and 3 both on their way, 1 delivered: whichever fails first,
    // the machine fed both notices ends holding 1.
    let due = Some(Instant::now() + ACK_TIMEOUT);
    for order in [[2, 3], [3, 2]] {
        let mut sends = Sends::default();
        sends.sending(2, Some(1));
        sends.sending(3, Some(2));
        let mut state = asked_n(due, Exit, 3);
        for seq in order {
            state = step(state, sends.lost(seq)).0;
        }
        assert_eq!(state, asked_n(due, Exit, 1), "{order:?}");
    }
}

#[test]
fn a_lost_send_goes_back_to_a_later_delivered_request_not_past_it() {
    let mut sends = Sends::default();
    sends.sending(2, Some(1));
    sends.sending(3, Some(2));
    sends.arrived(2);
    assert_eq!(sends.lost(3), unsent(3, Some(2)));
}

#[test]
fn an_acknowledgement_while_no_number_is_held_changes_nothing() {
    // It cannot be for a request the page can answer: the deadline keeps
    // running and the native question still comes.
    let due = Instant::now() + ACK_TIMEOUT;
    for deadline in [Some(due), None] {
        let nothing = asked_n(deadline, Exit, 0);
        assert_eq!(step(nothing, Event::Ack), (nothing, Nothing));
    }
    assert_eq!(
        step(asked_n(Some(due), Exit, 0), Event::Tick { now: due }),
        (asked_n(None, Exit, 0), NotResponding)
    );
}

#[test]
fn a_request_lost_after_a_stray_acknowledgement_asks_the_user_at_once() {
    let (acked, _) = step(press(Armed, 1, Instant::now()), Event::Ack);
    let silent = asked_n(None, Exit, 0);
    assert_eq!(step(acked, unsent(1, None)), (silent, NotResponding));
    assert_eq!(
        step(silent, Event::Override { close: true }),
        (Closing, Proceed(Exit))
    );
    assert_eq!(
        step(silent, Event::Override { close: false }),
        (Armed, Nothing)
    );
}
