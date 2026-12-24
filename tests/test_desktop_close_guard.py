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
    State,
    Tick,
    step,
)
from quantized.desktop_pywebview import ASK_SCRIPT, CloseGuard

NOW = 100.0
DUE = NOW + rules.ACK_TIMEOUT

DISARMED = State()
ARMED = State(Phase.ARMED)
ACKED = State(Phase.ACKNOWLEDGED)
CLOSING = State(Phase.CLOSING)
WAITING = State(Phase.ASKED, DUE)
SILENT = State(Phase.ASKED, None)

EVENTS = [
    Guard(True),
    Guard(False),
    PageGone(),
    CloseRequested(NOW),
    Ack(),
    Decision(True),
    Decision(False),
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
    ask = (WAITING, Action.ASK)
    _row(ARMED, [same, GONE, GONE, ask, same, same, same, same, same, same])


def test_every_transition_while_waiting_for_the_acknowledgement() -> None:
    same = _same(WAITING)
    want = [same, GONE, GONE, (WAITING, Action.ASK), _same(ACKED), CLOSE, STAY, same, same, same]
    _row(WAITING, want)


def test_every_transition_while_the_not_responding_question_is_up() -> None:
    same = _same(SILENT)
    _row(SILENT, [same, GONE, GONE, same, _same(ACKED), CLOSE, STAY, same, CLOSE, STAY])


def test_every_transition_from_acknowledged() -> None:
    same = _same(ACKED)
    ask = (WAITING, Action.ASK)
    _row(ACKED, [same, GONE, GONE, ask, same, CLOSE, STAY, same, CLOSE, same])


def test_closing_is_terminal_and_lets_requests_through() -> None:
    same = _same(CLOSING)
    _row(CLOSING, [same, same, same, CLOSE, same, same, same, same, same, same])


def test_the_timeout_fires_at_the_deadline_and_not_before() -> None:
    state, _ = step(ARMED, CloseRequested(NOW))
    assert step(state, Tick(DUE - 0.001)) == (state, Action.NOTHING)
    assert step(state, Tick(DUE)) == (SILENT, Action.NOT_RESPONDING)
    assert step(SILENT, Tick(DUE)) == (SILENT, Action.NOTHING)  # once only


def test_asking_again_does_not_postpone_the_timeout() -> None:
    first, _ = step(ARMED, CloseRequested(NOW))
    assert step(first, CloseRequested(NOW + 2)) == (first, Action.ASK)


def test_an_older_timer_does_not_cut_a_later_question_short() -> None:
    state, _ = step(ACKED, CloseRequested(NOW + 10))
    assert step(state, Tick(DUE)) == (state, Action.NOTHING)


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
    assert rig.window.calls == ["show", f"js:{ASK_SCRIPT}"]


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
    rig.guard.close_decision(True)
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
    rig.guard.close_decision(False)
    rig.now = DUE
    rig.timers[0]()
    rig.run()
    assert rig.window.destroyed is False and rig.window.confirms == []


def test_an_unasked_decision_cannot_close_the_window() -> None:
    rig = Rig()
    rig.guard.close_guard(True)
    rig.guard.close_decision(True)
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
