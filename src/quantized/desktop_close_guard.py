"""The unsaved-changes guard of the ``qz --desktop`` window, as a pure state
machine: the page decides, the shell enforces
(plans/TAURI_NATIVE_BRIDGE_PLAN.md, "Unsaved changes on close").

Mirrors ``src-tauri/src/close_guard.rs``, with two differences: there is no
updater here, so a held request is always a close; and pywebview has no
navigation-start event, so nothing sends :class:`PageGone`. A page that was
replaced and never armed again gets the "not responding" question.

The page arms the guard; a close asked for while armed is held until the page
says what to do. A page that does not acknowledge in :data:`ACK_TIMEOUT` gets a
native question, so it can never trap the user. ``desktop_pywebview`` does the
effects.

**Numbered requests.** Every request sent to the page carries a number the
caller makes strictly increasing; the page echoes the number of the request it
is answering. A decision counts only when it echoes the newest request sent:
one for an older request (the user closed again meanwhile), for a number never
sent, or with no number at all is ignored, so the window stays and the newest
request stays held. The acknowledgement is not numbered: it only says the page
is alive.

Pure: no threads, clock or window in here.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

__all__ = [
    "ACK_TIMEOUT",
    "Ack",
    "Action",
    "CloseRequested",
    "Decision",
    "Event",
    "Guard",
    "Override",
    "PageGone",
    "Phase",
    "State",
    "Tick",
    "step",
]

ACK_TIMEOUT = 3.0  # seconds the page has to acknowledge a close request


class Phase(Enum):
    DISARMED = "disarmed"  # nothing to ask: close at once
    ARMED = "armed"  # the page wants to be asked
    ASKED = "asked"  # asked, not yet acknowledged
    ACKNOWLEDGED = "acknowledged"  # it may take as long as the user likes
    CLOSING = "closing"  # approved; terminal


@dataclass(frozen=True)
class State:
    phase: Phase = Phase.DISARMED
    # ASKED only. None: the "not responding" question is up.
    deadline: float | None = None
    # ASKED and ACKNOWLEDGED: the number of the newest request sent to the page.
    seq: int = 0


@dataclass(frozen=True)
class Guard:
    armed: bool


@dataclass(frozen=True)
class PageGone:
    pass


@dataclass(frozen=True)
class CloseRequested:
    now: float
    seq: int  # greater than every number before it; sent only with ``ASK``


@dataclass(frozen=True)
class Ack:
    pass


@dataclass(frozen=True)
class Decision:
    close: bool
    seq: int | None  # the request it answers; None (not said) is refused


@dataclass(frozen=True)
class Tick:
    now: float


@dataclass(frozen=True)
class Override:
    close: bool


Event = Guard | PageGone | CloseRequested | Ack | Decision | Tick | Override


class Action(Enum):
    NOTHING = "nothing"
    PROCEED = "proceed"  # go ahead with the close
    ASK = "ask"  # keep the window and send the page the new state's ``seq``
    NOT_RESPONDING = "not_responding"  # keep it and ask the user natively


_DISARMED = State(Phase.DISARMED)
_ARMED = State(Phase.ARMED)
_CLOSING = State(Phase.CLOSING)


def _asked(event: CloseRequested) -> State:
    return State(Phase.ASKED, event.now + ACK_TIMEOUT, event.seq)


def _answer(close: bool) -> tuple[State, Action]:
    return (_CLOSING, Action.PROCEED) if close else (_ARMED, Action.NOTHING)


def step(state: State, event: Event) -> tuple[State, Action]:
    """The next state and what to do about it. A close request is held back by
    every action but ``PROCEED``."""
    same = (state, Action.NOTHING)
    phase = state.phase
    if phase is Phase.CLOSING:
        return (_CLOSING, Action.PROCEED) if isinstance(event, CloseRequested) else same
    if phase is Phase.DISARMED:
        if isinstance(event, Guard) and event.armed:
            return _ARMED, Action.NOTHING
        return (_CLOSING, Action.PROCEED) if isinstance(event, CloseRequested) else same
    if isinstance(event, PageGone):
        return _DISARMED, Action.NOTHING
    if isinstance(event, Guard):
        return same if event.armed else (_DISARMED, Action.NOTHING)
    if phase is Phase.ARMED:
        # Unasked, the page cannot close the app.
        return (_asked(event), Action.ASK) if isinstance(event, CloseRequested) else same
    if isinstance(event, Decision):
        # Only the answer to the newest request sent. An older one must not
        # stand in for it: the user has closed again since.
        return _answer(event.close) if event.seq == state.seq else same
    if phase is Phase.ASKED:
        if isinstance(event, Ack):
            return State(Phase.ACKNOWLEDGED, None, state.seq), Action.NOTHING
        if isinstance(event, CloseRequested):
            if state.deadline is None:
                return same  # nothing is sent, so the held number stands
            # The deadline is kept: repeated requests must not postpone it.
            return State(Phase.ASKED, state.deadline, event.seq), Action.ASK
        if isinstance(event, Tick) and state.deadline is not None and event.now >= state.deadline:
            return State(Phase.ASKED, None, state.seq), Action.NOT_RESPONDING
        if isinstance(event, Override) and state.deadline is None:
            return _answer(event.close)
        return same
    # Acknowledged. Asked again: the page must acknowledge again, so one that
    # froze after its first acknowledgement cannot trap the user either.
    if isinstance(event, CloseRequested):
        return _asked(event), Action.ASK
    # It answered late, but the user has already said "close anyway".
    if isinstance(event, Override) and event.close:
        return _CLOSING, Action.PROCEED
    return same
