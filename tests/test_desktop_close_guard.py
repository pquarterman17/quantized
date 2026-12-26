"""The ``qz --desktop`` close guard: the pure state machine (the same tables as
src-tauri/src/close_guard_tests.rs, without the updater's intent) and its
pywebview wiring, with time and threads forced."""

from __future__ import annotations

import threading
from collections.abc import Callable
from typing import Any

import pytest

from quantized import desktop_close_guard as rules
from quantized.desktop_close_guard import (
    Ack,
    Action,
    CloseRequested,
    Decision,
    Guard,
    Override,
    PageGone,
    Phase,
    Sends,
    State,
    Tick,
    Unsent,
    held,
    step,
)
from quantized.desktop_pywebview import CloseGuard, ask_script

NOW = 100.0
DUE = NOW + rules.ACK_TIMEOUT

HELD = 4  # the number of the request the tables' holding states hold
NEXT = 5  # the next close request's number

DISARMED = State()
ARMED = State(Phase.ARMED)
ACKED = State(Phase.ACKNOWLEDGED, None, HELD)
CLOSING = State(Phase.CLOSING)
WAITING = State(Phase.ASKED, DUE, HELD)
SILENT = State(Phase.ASKED, None, HELD)

EVENTS = [
    Guard(True),
    Guard(False),
    PageGone(),
    CloseRequested(NOW, NEXT),
    Ack(),
    Decision(True, HELD),
    Decision(False, HELD),
    Tick(NOW),
    Override(True),
    Override(False),
]


def _row(state: State, want: list[tuple[State, Action]]) -> None:
    for event, expected in zip(EVENTS, want, strict=True):
        assert step(state, event) == expected, f"{state} + {event}"


def _same(state: State) -> tuple[State, Action]:
    return state, Action.NOTHING


GONE = (DISARMED, Action.NOTHING)
CLOSE = (CLOSING, Action.PROCEED)
STAY = (ARMED, Action.NOTHING)


def test_every_transition_from_disarmed() -> None:
    same = _same(DISARMED)
    _row(DISARMED, [STAY, same, same, CLOSE, same, same, same, same, same, same])


def test_every_transition_from_armed() -> None:
    same = _same(ARMED)
    ask = (State(Phase.ASKED, DUE, NEXT), Action.ASK)
    _row(ARMED, [same, GONE, GONE, ask, same, same, same, same, same, same])


def test_every_transition_while_waiting_for_the_acknowledgement() -> None:
    same = _same(WAITING)
    again = (State(Phase.ASKED, DUE, NEXT), Action.ASK)
    want = [same, GONE, GONE, again, _same(ACKED), CLOSE, STAY, same, same, same]
    _row(WAITING, want)


def test_every_transition_while_the_not_responding_question_is_up() -> None:
    same = _same(SILENT)
    _row(SILENT, [same, GONE, GONE, same, _same(ACKED), CLOSE, STAY, same, CLOSE, STAY])


def test_every_transition_from_acknowledged() -> None:
    same = _same(ACKED)
    ask = (State(Phase.ASKED, DUE, NEXT), Action.ASK)
    _row(ACKED, [same, GONE, GONE, ask, same, CLOSE, STAY, same, CLOSE, same])


def test_closing_is_terminal_and_lets_requests_through() -> None:
    same = _same(CLOSING)
    _row(CLOSING, [same, same, same, CLOSE, same, same, same, same, same, same])


def test_the_timeout_fires_at_the_deadline_and_not_before() -> None:
    state, _ = step(ARMED, CloseRequested(NOW, HELD))
    assert step(state, Tick(DUE - 0.001)) == (state, Action.NOTHING)
    assert step(state, Tick(DUE)) == (SILENT, Action.NOT_RESPONDING)
    assert step(SILENT, Tick(DUE)) == (SILENT, Action.NOTHING)  # once only


def test_asking_again_does_not_postpone_the_timeout() -> None:
    first, _ = step(ARMED, CloseRequested(NOW, HELD))
    again = State(Phase.ASKED, first.deadline, NEXT)
    assert step(first, CloseRequested(NOW + 2, NEXT)) == (again, Action.ASK)


def test_an_older_timer_does_not_cut_a_later_question_short() -> None:
    state, _ = step(ACKED, CloseRequested(NOW + 10, NEXT))
    assert step(state, Tick(DUE)) == (state, Action.NOTHING)


# -- numbered requests ---------------------------------------------------------
# A decision counts only when it echoes the newest request sent to the page.

HOLDING = [WAITING, SILENT, ACKED]


@pytest.mark.parametrize("state", HOLDING)
@pytest.mark.parametrize("close", [True, False])
@pytest.mark.parametrize("seq", [HELD - 1, HELD + 1, 0, None])
def test_only_the_held_request_s_number_answers_it(
    state: State, close: bool, seq: int | None
) -> None:
    """Stale, never-sent and missing numbers: the window stays and the request
    stays held, whichever way the decision points."""
    assert step(state, Decision(close, seq)) == (state, Action.NOTHING)


def _press(state: State, seq: int, now: float = NOW) -> State:
    state, action = step(state, CloseRequested(now, seq))
    assert action is Action.ASK
    return state


def test_request_then_keep_open_the_old_answer_does_not_cover_the_new_request() -> None:
    """The user closes again while "keep open" for the first request is on its
    way: the second request stays held for the page's second question."""
    held = step(_press(ARMED, 1), Ack())[0]
    held = _press(held, 2)
    assert step(held, Decision(False, 1)) == (held, Action.NOTHING)
    assert step(held, Decision(True, 1)) == (held, Action.NOTHING)
    assert step(held, Decision(False, 2)) == STAY
    assert step(held, Decision(True, 2)) == CLOSE


def test_keep_open_then_request_the_new_request_is_held_and_asked() -> None:
    """The other order: "keep open" lands first, then the user closes again."""
    held = step(_press(ARMED, 1), Ack())[0]
    assert step(held, Decision(False, 1)) == STAY
    again = _press(ARMED, 2)
    assert again == State(Phase.ASKED, DUE, 2)
    assert step(again, Decision(True, 2)) == CLOSE


@pytest.mark.parametrize("first", [True, False])
def test_both_orders_end_holding_the_second_request(first: bool) -> None:
    held = step(_press(ARMED, 1), Ack())[0]
    events: list[rules.Event] = [CloseRequested(NOW, 2), Decision(False, 1)]
    for event in events if first else reversed(events):
        held, _ = step(held, event)
    assert (held.phase, held.seq) == (Phase.ASKED, 2)


def test_a_duplicate_decision_answers_nothing_twice() -> None:
    held = step(_press(ARMED, 1), Ack())[0]
    assert step(held, Decision(False, 1)) == STAY
    assert step(ARMED, Decision(False, 1)) == _same(ARMED)
    assert step(ARMED, Decision(True, 1)) == _same(ARMED)
    again = _press(ARMED, 2)
    assert step(again, Decision(True, 1)) == _same(again)  # the copy, late
    assert step(CLOSING, Decision(False, 1)) == _same(CLOSING)


def test_the_acknowledgement_keeps_the_number_and_a_repeat_in_the_wait_takes_a_new_one() -> None:
    first = _press(ARMED, 1)
    second = _press(first, 2, NOW + 1)
    assert second == State(Phase.ASKED, DUE, 2)  # the deadline is the first one's
    assert step(second, Ack()) == (State(Phase.ACKNOWLEDGED, None, 2), Action.NOTHING)


def test_no_number_is_taken_while_the_not_responding_question_is_up() -> None:
    """Nothing is sent to the page then, so the page's answer to the request it
    has still counts, as before."""
    assert step(SILENT, CloseRequested(NOW, NEXT)) == _same(SILENT)
    assert step(SILENT, Decision(True, HELD)) == CLOSE


@pytest.mark.parametrize("state", [WAITING, SILENT, ACKED])
def test_a_request_that_was_not_sent_gives_the_number_back(state: State) -> None:
    """Phase and deadline stay: the page is no more alive than it was."""
    back = State(state.phase, state.deadline, 2)
    assert step(state, Unsent(HELD, 2)) == (back, Action.NOTHING)
    # The page can answer the request it has, and only that one.
    assert step(back, Decision(True, HELD)) == _same(back)
    assert step(back, Decision(True, 2)) == (CLOSING, Action.PROCEED)
    assert step(back, Decision(False, 2)) == (ARMED, Action.NOTHING)


@pytest.mark.parametrize("state", [DISARMED, ARMED, WAITING, SILENT, ACKED, CLOSING])
def test_an_unsent_notice_for_another_request_changes_nothing(state: State) -> None:
    assert step(state, Unsent(HELD - 1, 2)) == _same(state)  # an older send: not the one held
    assert step(state, Unsent(NEXT, HELD)) == _same(state)
    assert step(state, Unsent(NEXT, None)) == _same(state)


@pytest.mark.parametrize("state", [WAITING, SILENT, ACKED])
def test_a_lost_request_with_none_before_it_leaves_no_number_to_answer(state: State) -> None:
    """The page was sent nothing it could answer, so no decision is taken,
    whatever number it names; the deadline and the native question stand."""
    if state is ACKED:  # no deadline is running: the user is asked at once
        nothing = State(Phase.ASKED, None, 0)
        assert step(state, Unsent(HELD, None)) == (nothing, Action.NOT_RESPONDING)
    else:
        nothing = State(state.phase, state.deadline, 0)
        assert step(state, Unsent(HELD, None)) == (nothing, Action.NOTHING)
    assert held(nothing) is None
    for close in (True, False):
        for seq in (HELD, 0, None):
            assert step(nothing, Decision(close, seq)) == _same(nothing)
    assert step(State(Phase.ASKED, DUE, 0), Tick(DUE))[1] is Action.NOT_RESPONDING
    assert step(State(Phase.ASKED, None, 0), Override(True)) == (CLOSING, Action.PROCEED)


def test_the_timeout_of_a_lost_repeat_is_the_one_it_had() -> None:
    lost = step(_press(WAITING, NEXT, NOW + 1), Unsent(NEXT, HELD))[0]
    assert lost == WAITING
    again = step(_press(ACKED, NEXT, NOW + 1), Unsent(NEXT, HELD))[0]
    assert again == State(Phase.ASKED, NOW + 1 + rules.ACK_TIMEOUT, HELD)
    assert step(again, Tick(NOW + 1 + rules.ACK_TIMEOUT))[1] is Action.NOT_RESPONDING


def test_held_is_the_number_only_while_a_request_is_held() -> None:
    assert [held(s) for s in (DISARMED, ARMED, WAITING, SILENT, ACKED, CLOSING)] == [
        None, None, HELD, HELD, HELD, None,
    ]  # fmt: skip


def test_sends_name_the_request_to_go_back_to() -> None:
    sends = Sends()
    sends.sending(1, None)
    sends.arrived(1)
    sends.sending(2, 1)
    assert sends.lost(2) == Unsent(2, 1)
    assert sends.lost(2) == Unsent(2, None)  # told once
    sends.sending(3, None)
    assert sends.lost(3) == Unsent(3, None)


def test_a_request_lost_after_a_lost_first_one_also_leaves_no_number() -> None:
    sends = Sends()
    state = _press(ARMED, 1)
    sends.sending(1, None)
    state = step(state, sends.lost(1))[0]
    sends.sending(2, held(state))
    state = step(_press(state, 2), sends.lost(2))[0]
    assert state == State(Phase.ASKED, DUE, 0)


@pytest.mark.parametrize("first", [2, 3])
def test_sends_lost_in_either_order_go_back_past_each_other(first: int) -> None:
    """Requests 2 and 3 both on their way, 1 delivered: whichever fails first,
    the machine fed both notices ends holding 1."""
    sends = Sends()
    sends.sending(2, 1)
    sends.sending(3, 2)
    state = State(Phase.ASKED, DUE, 3)
    for seq in (first, 5 - first):
        state = step(state, sends.lost(seq))[0]
    assert state == State(Phase.ASKED, DUE, 1)


def test_a_lost_send_goes_back_to_a_later_delivered_request_not_past_it() -> None:
    sends = Sends()
    sends.sending(2, 1)
    sends.sending(3, 2)
    sends.arrived(2)
    assert sends.lost(3) == Unsent(3, 2)


# -- the wiring ----------------------------------------------------------------


class _Event:
    def __init__(self) -> None:
        self.handlers: list[Callable[[], Any]] = []

    def __iadd__(self, handler: Callable[[], Any]) -> _Event:
        self.handlers.append(handler)
        return self


class Window:
    """A pywebview window as far as the guard touches it."""

    def __init__(self) -> None:
        self.events = type("Events", (), {})()
        for name in ("closing", "minimized", "restored", "maximized"):
            setattr(self.events, name, _Event())
        self.calls: list[str] = []
        self.answer: bool = False  # the "not responding" question
        self.confirms: list[tuple[str, str]] = []
        self.destroyed = False

    def show(self) -> None:
        self.calls.append("show")

    def restore(self) -> None:
        self.calls.append("restore")

    def run_js(self, script: str) -> None:
        self.calls.append(f"js:{script}")

    def create_confirmation_dialog(self, title: str, message: str) -> bool:
        self.confirms.append((title, message))
        return self.answer

    def destroy(self) -> None:
        self.destroyed = True

    def close(self) -> bool:
        """The user presses the close button: True if the window closes."""
        return all(h() is not False for h in self.events.closing.handlers)


class Rig:
    def __init__(self) -> None:
        self.window = Window()
        self.queue: list[Callable[[], None]] = []
        self.timers: list[Callable[[], None]] = []
        self.now = NOW
        self.guard = CloseGuard(
            self.window,
            spawn=self.queue.append,
            later=lambda _s, fn: self.timers.append(fn),
            clock=lambda: self.now,
        )
        self.guard.install()

    def run(self) -> None:
        while self.queue:
            self.queue.pop(0)()


def test_an_unarmed_window_closes_at_once() -> None:
    rig = Rig()
    assert rig.window.close() is True
    assert rig.queue == [] and rig.window.calls == []


def test_an_armed_window_is_held_and_the_page_asked_off_the_ui_thread() -> None:
    rig = Rig()
    rig.guard.close_guard(True)
    assert rig.window.close() is False
    # Nothing ran on the calling (UI) thread: run_js would deadlock there.
    assert rig.window.calls == []
    rig.run()
    assert rig.window.calls == ["show", f"js:{ask_script(1)}"]


def test_a_minimized_window_is_restored_before_it_asks() -> None:
    rig = Rig()
    rig.guard.close_guard(True)
    rig.window.events.minimized.handlers[0]()
    rig.window.close()
    rig.run()
    assert rig.window.calls[:2] == ["restore", "show"]


def test_the_page_s_yes_destroys_the_window_which_then_lets_the_close_through() -> None:
    rig = Rig()
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.guard.close_ack()
    rig.guard.close_decision(True, 1)
    assert rig.window.destroyed is False  # not on the request's own thread
    rig.run()
    assert rig.window.destroyed is True
    assert rig.window.close() is True  # destroy() raises `closing` again


def test_the_page_s_no_keeps_the_window_and_a_late_timer_is_ignored() -> None:
    rig = Rig()
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.guard.close_ack()
    rig.guard.close_decision(False, 1)
    rig.now = DUE
    rig.timers[0]()
    rig.run()
    assert rig.window.destroyed is False and rig.window.confirms == []


def test_an_unasked_decision_cannot_close_the_window() -> None:
    rig = Rig()
    rig.guard.close_guard(True)
    rig.guard.close_decision(True, 1)
    rig.run()
    assert rig.window.destroyed is False


@pytest.mark.parametrize("answer", [True, False])
def test_a_silent_page_gets_the_native_question(answer: bool) -> None:
    rig = Rig()
    rig.window.answer = answer
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.now = DUE
    rig.timers[0]()
    rig.run()
    assert rig.window.confirms == [("Quantized", "Quantized is not responding. Close anyway?")]
    assert rig.window.destroyed is answer


def test_the_timer_starts_even_when_run_js_fails() -> None:
    rig = Rig()

    def boom(_script: str) -> None:
        raise RuntimeError("page gone")

    rig.window.run_js = boom  # type: ignore[method-assign]
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.now = DUE
    rig.timers[0]()
    rig.run()
    assert len(rig.window.confirms) == 1


def test_a_hung_run_js_does_not_stop_the_timeout_and_only_one_question_shows() -> None:
    """The forced race: run_js has not returned when the timer fires, and a
    second close arrives while the question is still up."""
    rig = Rig()
    hung, release, asked = threading.Event(), threading.Event(), threading.Event()
    answered = threading.Event()

    def run_js(_script: str) -> None:
        hung.set()
        release.wait(5)

    def confirm(_title: str, _message: str) -> bool:
        rig.window.confirms.append((_title, _message))
        asked.set()
        answered.wait(5)
        return False

    rig.window.run_js = run_js  # type: ignore[method-assign]
    rig.window.create_confirmation_dialog = confirm  # type: ignore[method-assign]
    rig.guard.close_guard(True)
    rig.window.close()
    page = threading.Thread(target=rig.queue.pop(0))
    page.start()
    assert hung.wait(5)
    rig.now = DUE
    rig.timers[0]()
    question = threading.Thread(target=rig.queue.pop(0))
    question.start()
    assert asked.wait(5)
    assert rig.window.close() is False
    rig.run()
    answered.set()
    release.set()
    question.join(5)
    page.join(5)
    rig.run()
    assert len(rig.window.confirms) == 1
    assert rig.window.destroyed is False


def test_a_timer_that_fires_just_short_of_the_deadline_still_counts() -> None:
    """The forced coarse clock: the only timer wakes 1 ms "early"."""
    rig = Rig()
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.now = DUE - 0.001
    rig.timers[0]()
    rig.run()
    assert len(rig.window.confirms) == 1


def test_a_pywebview_without_run_js_gets_no_guard() -> None:
    window = Window()
    window.run_js = None  # type: ignore[assignment,method-assign]
    with pytest.raises(AttributeError):
        CloseGuard(window).install()
    assert window.events.closing.handlers == []


def _scripts(rig: Rig) -> list[str]:
    return [c[3:] for c in rig.window.calls if c.startswith("js:")]


def test_each_request_sent_to_the_page_has_the_next_number() -> None:
    rig = Rig()
    rig.guard.close_guard(True)
    for _ in range(3):
        assert rig.window.close() is False
        rig.run()
        rig.guard.close_ack()
    assert _scripts(rig) == [ask_script(1), ask_script(2), ask_script(3)]
    assert ask_script(3) == (
        "window.dispatchEvent(new CustomEvent('qz:close-requested',{detail:{seq:3}}))"
    )


def test_numbers_are_not_reused_after_the_guard_was_disarmed() -> None:
    """A decision left over from before must not match a later request."""
    rig = Rig()
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.guard.close_guard(False)
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    assert _scripts(rig)[-1] == ask_script(2)
    rig.guard.close_decision(True, 1)
    rig.run()
    assert rig.window.destroyed is False


@pytest.mark.parametrize("close_first", [True, False])
def test_closing_again_around_keep_open_leaves_the_second_request_to_answer(
    close_first: bool,
) -> None:
    """Both orders of the second close and the first request's "keep open": the
    old answer never closes or releases the second request, and its own does."""
    rig = Rig()
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.guard.close_ack()
    if close_first:
        assert rig.window.close() is False
        rig.guard.close_decision(False, 1)
    else:
        rig.guard.close_decision(False, 1)
        assert rig.window.close() is False
    rig.run()
    assert _scripts(rig) == [ask_script(1), ask_script(2)]
    rig.guard.close_decision(True, 1)  # an answer to the question that is gone
    rig.run()
    assert rig.window.destroyed is False
    rig.guard.close_decision(True, 2)
    rig.run()
    assert rig.window.destroyed is True


def test_a_decision_without_a_number_is_refused() -> None:
    rig = Rig()
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.guard.close_ack()
    rig.guard.close_decision(True, None)
    rig.guard.close_decision(False, None)
    rig.run()
    assert rig.window.destroyed is False
    rig.guard.close_decision(True, 1)  # still held: "keep open" was refused too
    rig.run()
    assert rig.window.destroyed is True


def test_a_silent_page_still_gets_the_native_question_for_a_numbered_repeat() -> None:
    """The frozen-page path is unchanged: asked again after an acknowledgement,
    a page that says nothing gets the question, and "close anyway" closes."""
    rig = Rig()
    rig.window.answer = True
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.guard.close_ack()
    rig.now = NOW + 10
    rig.window.close()
    rig.run()
    rig.now = NOW + 10 + rules.ACK_TIMEOUT
    rig.timers[-1]()
    rig.run()
    assert len(rig.window.confirms) == 1 and rig.window.destroyed is True


# -- a request that did not reach the page ---------------------------------------


def _boom(_script: str) -> None:
    raise RuntimeError("eval failed")


def _held_then_lost(rig: Rig, *, acknowledged: bool) -> None:
    """Request 1 reaches the page; request 2 is pressed and its script fails."""
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    if acknowledged:
        rig.guard.close_ack()
    rig.window.run_js = _boom  # type: ignore[method-assign]
    rig.now = NOW + 1
    assert rig.window.close() is False
    rig.run()


@pytest.mark.parametrize("acknowledged", [True, False])
def test_a_request_the_page_never_got_leaves_its_question_answerable(acknowledged: bool) -> None:
    """The page's question still names request 1: "Don't save" there has
    already left the page, so the shell must not be holding a number it never
    delivered."""
    rig = Rig()
    _held_then_lost(rig, acknowledged=acknowledged)
    if not acknowledged:
        rig.guard.close_ack()  # the first request's, still on its way
    assert rig.guard._state.seq == 1
    rig.guard.close_decision(True, 2)  # never delivered: nobody can mean it
    rig.run()
    assert rig.window.destroyed is False
    rig.guard.close_decision(True, 1)
    rig.run()
    assert rig.window.destroyed is True
    assert rig.window.confirms == []


def test_keep_open_for_the_question_the_page_has_is_taken_after_a_lost_repeat() -> None:
    rig = Rig()
    _held_then_lost(rig, acknowledged=False)
    rig.guard.close_ack()
    rig.guard.close_decision(False, 1)
    rig.run()
    assert rig.guard._state == ARMED
    rig.now = DUE
    for timer in rig.timers:
        timer()
    rig.run()
    assert rig.window.confirms == [] and rig.window.destroyed is False


def test_a_lost_repeat_in_the_wait_still_brings_the_question_at_the_first_deadline() -> None:
    """Frozen page, as before the numbers: nothing is acknowledged, and the
    native question comes when the FIRST request's time is up."""
    rig = Rig()
    _held_then_lost(rig, acknowledged=False)
    assert rig.guard._state == State(Phase.ASKED, DUE, 1)
    rig.now = DUE
    rig.timers[0]()
    rig.run()
    assert len(rig.window.confirms) == 1


def test_a_lost_repeat_after_the_acknowledgement_must_be_acknowledged_like_any_repeat() -> None:
    """As before the numbers: asked again, the page gets three seconds from
    that press; a page that says nothing gets the native question then."""
    rig = Rig()
    rig.window.answer = True
    _held_then_lost(rig, acknowledged=True)
    assert rig.guard._state == State(Phase.ASKED, NOW + 1 + rules.ACK_TIMEOUT, 1)
    rig.now = NOW + 1 + rules.ACK_TIMEOUT
    rig.timers[-1]()
    rig.run()
    assert len(rig.window.confirms) == 1 and rig.window.destroyed is True


@pytest.mark.parametrize("order", [(0, 1), (1, 0)])
def test_two_lost_requests_in_either_order_fall_back_to_the_one_delivered(
    order: tuple[int, int],
) -> None:
    """Each request is sent from its own thread, so two failures can come back
    in either order: the shell ends holding the last number the page has."""
    rig = Rig()
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.guard.close_ack()
    rig.window.run_js = _boom  # type: ignore[method-assign]
    assert rig.window.close() is False
    assert rig.window.close() is False
    sends = [rig.queue.pop(0), rig.queue.pop(0)]
    assert rig.guard._state.seq == 3
    for i in order:
        sends[i]()
    assert rig.guard._state.seq == 1
    rig.guard.close_decision(True, 1)
    rig.run()
    assert rig.window.destroyed is True


def test_a_lost_first_request_cannot_be_answered_and_the_question_comes_at_the_deadline() -> None:
    """Nothing was held before it, so there is no number to put back."""
    rig = Rig()
    rig.window.run_js = _boom  # type: ignore[method-assign]
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    assert rig.guard._state == State(Phase.ASKED, DUE, 0)
    rig.guard.close_decision(True, 1)  # not from the page: it never got request 1
    rig.run()
    assert rig.window.destroyed is False
    rig.now = DUE
    rig.timers[0]()
    rig.run()
    assert len(rig.window.confirms) == 1


def test_a_request_delivered_after_a_lost_one_is_the_one_held() -> None:
    rig = Rig()
    _held_then_lost(rig, acknowledged=True)
    del rig.window.run_js  # the instance's failing one: back to the class's
    assert rig.window.close() is False
    rig.run()
    assert rig.guard._state.seq == 3
    rig.guard.close_decision(True, 1)
    rig.run()
    assert rig.window.destroyed is False
    rig.guard.close_decision(True, 3)
    rig.run()
    assert rig.window.destroyed is True


# -- an acknowledgement while no number is held ----------------------------------


@pytest.mark.parametrize("deadline", [DUE, None])
def test_an_acknowledgement_while_no_number_is_held_changes_nothing(deadline: float | None) -> None:
    """It cannot be for a request the page can answer: the deadline keeps
    running and the native question still comes."""
    nothing = State(Phase.ASKED, deadline, 0)
    assert step(nothing, Ack()) == _same(nothing)
    if deadline is not None:
        assert step(nothing, Tick(DUE)) == (State(Phase.ASKED, None, 0), Action.NOT_RESPONDING)


def test_a_request_lost_after_a_stray_acknowledgement_asks_the_user_at_once() -> None:
    """Acknowledged, so no deadline is running, and now there is no number the
    page can answer: only the native question is left."""
    acked = step(_press(ARMED, 1), Ack())[0]
    assert acked == State(Phase.ACKNOWLEDGED, None, 1)
    silent = State(Phase.ASKED, None, 0)
    assert step(acked, Unsent(1, None)) == (silent, Action.NOT_RESPONDING)
    assert step(silent, Override(True)) == (CLOSING, Action.PROCEED)
    assert step(silent, Override(False)) == (ARMED, Action.NOTHING)


def test_a_late_send_s_acknowledgement_does_not_hide_a_lost_request() -> None:
    """Request 1's send hangs past the deadline and the user says "Keep open";
    request 2's send fails with nothing held before it; then the hung send of 1
    reaches the page, which acknowledges and answers 1. The shell holds no
    number: the answer is not taken, and the native question still comes."""
    rig = Rig()
    hung, release = threading.Event(), threading.Event()
    delivered: list[str] = []

    def run_js(script: str) -> None:
        if "seq:1}" in script:
            hung.set()
            assert release.wait(5)
            delivered.append(script)
            return
        raise RuntimeError("eval failed")

    rig.window.run_js = run_js  # type: ignore[method-assign]
    rig.guard.close_guard(True)
    rig.window.close()
    first = threading.Thread(target=rig.queue.pop(0))
    first.start()
    assert hung.wait(5)
    rig.now = DUE
    rig.timers[0]()
    rig.run()  # the native question: "Keep open"
    assert rig.guard._state == ARMED and len(rig.window.confirms) == 1
    rig.window.close()
    rig.run()  # request 2 is lost
    waiting = State(Phase.ASKED, DUE + rules.ACK_TIMEOUT, 0)
    assert rig.guard._state == waiting
    release.set()  # the hung send of request 1 gets through
    first.join(5)
    assert delivered == [ask_script(1)]
    rig.guard.close_ack()
    assert rig.guard._state == waiting
    rig.guard.close_decision(True, 1)
    rig.run()
    assert rig.window.destroyed is False
    rig.window.answer = True
    rig.now = DUE + rules.ACK_TIMEOUT
    rig.timers[-1]()
    rig.run()
    assert len(rig.window.confirms) == 2 and rig.window.destroyed is True


def test_a_request_lost_after_a_stray_acknowledgement_gets_the_native_question() -> None:
    rig = Rig()
    rig.window.answer = True
    rig.guard.close_guard(True)
    rig.window.close()  # its send is still on its way
    rig.guard.close_ack()  # not for it: the page has not got it
    rig.window.run_js = _boom  # type: ignore[method-assign]
    rig.run()
    assert len(rig.window.confirms) == 1 and rig.window.destroyed is True


# -- a lost send is recorded and stepped as one ----------------------------------


class _GapLock:
    """The guard's lock, with a hook that runs once just after a release:
    another thread getting in between two critical sections, forced."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.after_release: Callable[[], None] | None = None

    def __enter__(self) -> None:
        self._lock.acquire()

    def __exit__(self, *_exc: object) -> None:
        self._lock.release()
        hook, self.after_release = self.after_release, None
        if hook is not None:
            hook()


def test_two_sends_failing_into_each_other_fall_back_to_the_one_delivered() -> None:
    """Request 1 delivered; 2 and 3 on their way. Send 3 fails, and send 2
    fails completely the moment thread 3 first lets go of the lock. Reading
    the ledger and stepping must be one critical section, or the shell ends
    holding the lost number 2 and ignores the page's answer naming 1."""
    rig = Rig()
    rig.guard.close_guard(True)
    rig.window.close()
    rig.run()
    rig.guard.close_ack()
    rig.window.close()
    rig.window.close()
    second, third = rig.queue.pop(0), rig.queue.pop(0)
    rig.window.run_js = _boom  # type: ignore[method-assign]
    gap = _GapLock()
    rig.guard._lock = gap  # type: ignore[assignment]
    gap.after_release = second
    third()
    assert rig.guard._state.seq == 1
    rig.guard.close_decision(True, 1)
    rig.run()
    assert rig.window.destroyed is True


def test_a_press_landing_as_the_first_send_fails_does_not_bring_its_number_back() -> None:
    """Request 1's send fails with nothing held before it, and a press lands
    the moment that thread first lets go of the lock; its send fails too. The
    page was sent nothing: the shell must hold no number, not the lost 1."""
    rig = Rig()
    rig.window.run_js = _boom  # type: ignore[method-assign]
    rig.guard.close_guard(True)
    rig.window.close()
    first = rig.queue.pop(0)
    gap = _GapLock()
    rig.guard._lock = gap  # type: ignore[assignment]
    gap.after_release = lambda: _press_held(rig)
    first()
    rig.run()  # the second send fails as well
    assert rig.guard._state == State(Phase.ASKED, DUE, 0)
    rig.guard.close_decision(True, 1)
    rig.guard.close_decision(True, 2)
    rig.run()
    assert rig.window.destroyed is False


def _press_held(rig: Rig) -> None:
    assert rig.window.close() is False
