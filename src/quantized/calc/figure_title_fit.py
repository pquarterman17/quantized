"""An axis title or a plot title that does not fit its room: wrapped, given room, smaller, cut.

Every export goes through ``figure_render.savefig_bytes``, which fits the titles of a COPY of the
figure (``figure_probe``) and replays the result on the real one. A title is touched ONLY when it
collides with something: the page edge, a text of another axes (tick numbers, a neighbour's
title), or the frame of another axes. A figure whose titles collide with nothing is left exactly
as it was, so its bytes do not change.

For a title that collides the first of these that collides with nothing is kept:

1. broken at its natural breaks into at most :data:`MAX_LINES` lines (never more);
2. the plot's edge on the title's side moved inward (only where the app lays the figure out: one
   frame, no layout engine), and wrapping with it;
3. the text at 70 %, then smaller down to :data:`MIN_PT` points (a title the user gave a size is
   not shrunk);
4. the title's END cut with an ellipsis.

Giving room and wrapping may take the plot (every axes) down to :data:`FLOOR` of the width / height
it had, never below: a step that goes under the floor is refused and the next one tried. Titles of
one role in panels of one page (the Y titles of a column of panels) are then made alike: the
smallest size and the most lines any of them needed. A title with math (``$``) is only scaled.
Pure layer: mutates the given figure's title artists and axes positions.
"""

from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass
from functools import partial
from typing import Any

from matplotlib.axes import Axes
from matplotlib.figure import Figure
from matplotlib.text import Text

from quantized.calc.figure_title_score import managed, score, title_artists
from quantized.calc.figure_title_typed import (
    fewer_lines,
    fit_typed,
    letters_of,
    lift_clear,
    lift_title,
    panel_high,
    settle_lifts,
    typed_room,
)
from quantized.calc.figure_title_wrap import cut_end, wrap_lines, wrap_title

__all__ = ["FLOOR", "MAX_LINES", "MIN_PT", "SCALES", "fit_titles", "single_frame", "wrap_title"]

#: True for one render whose request typed a text size (``font_size`` or ``label_size``): its
#: titles keep their size, as one sized in its own popup does (``figure_render.typed_text``).
TYPED_SIZE: ContextVar[bool] = ContextVar("qz_typed_title_size", default=False)

MAX_LINES = 3  # lines of a wrapped title, whatever the room
MIN_PT = 5.0  # the smallest size a title is shrunk to
FLOOR = 0.6  # the share of its width / height every plot keeps
SCALES = (1.0, 0.85, 0.7, 0.6, 0.5, 0.4)  # then MIN_PT / size, whichever is the larger


@dataclass
class _Ctx:
    fig: Figure
    rend: Any
    ax: Axes
    ai: int
    role: str
    lab: Text
    page: tuple[float, float]
    base: list[tuple[float, float]]
    room: float
    size0: float
    sized: bool
    can_room: bool
    pos0: list[tuple[float, float, float, float]]


def _role(ax: Axes, lab: Text) -> str:
    return "y" if lab is ax.yaxis.label else "x" if lab is ax.xaxis.label else "title"


def _lines(text: str) -> int:
    return text.count("\n") + 1


def _dims(fig: Figure, rend: Any) -> list[tuple[float, float]]:
    out = []
    for ax in fig.axes:
        bb = ax.get_window_extent(rend)
        out.append((float(bb.width), float(bb.height)))
    return out


def _floor_ok(c: _Ctx) -> bool:
    for ax, (bw, bh) in zip(c.fig.axes, c.base, strict=True):
        if not ax.get_visible() or not ax.axison or ax.name in ("3d", "polar"):
            continue
        bb = ax.get_window_extent(c.rend)
        if bb.width < FLOOR * bw - 0.5 or bb.height < FLOOR * bh - 0.5:
            return False
    return True


def single_frame(fig: Figure, rend: Any) -> bool:
    """Every visible axes shares one frame and nothing but the app's layout placed it."""
    if managed(fig):
        return False
    boxes = {
        tuple(round(v, 1) for v in ax.get_window_extent(rend).extents)
        for ax in fig.axes
        if ax.get_visible()
    }
    return len(boxes) == 1 and all(
        ax.get_subplotspec() is not None for ax in fig.axes if ax.get_visible()
    )


def _side(ax: Axes, role: str) -> str:
    if role == "y":
        return "right" if str(ax.yaxis.get_label_position()) == "right" else "left"
    if role == "x":
        return "top" if str(ax.xaxis.get_label_position()) == "top" else "bottom"
    return "top"


def _give_room(c: _Ctx, px: float) -> bool:
    """Move the plot's edge on the title's side inward by ``px``, never past the floor."""
    side = _side(c.ax, c.role)
    horizontal = side in ("left", "right")
    bb = c.ax.get_window_extent(c.rend)
    have = (bb.width if horizontal else bb.height) - FLOOR * c.base[c.ai][0 if horizontal else 1]
    step = min(px, have)
    if step < 0.5:
        return False
    w, h = c.fig.bbox.width, c.fig.bbox.height
    for ax in c.fig.axes:
        x0, y0, bw, bh = ax.get_position().bounds
        dx, dy = step / w, step / h
        if side == "left":
            ax.set_position((x0 + dx, y0, bw - dx, bh))
        elif side == "right":
            ax.set_position((x0, y0, bw - dx, bh))
        elif side == "bottom":
            ax.set_position((x0, y0 + dy, bw, bh - dy))
        else:
            ax.set_position((x0, y0, bw, bh - dy))
    return True


def _restore(c: _Ctx) -> None:
    if not managed(c.fig):
        for ax, b in zip(c.fig.axes, c.pos0, strict=True):
            ax.set_position(b)


def _trial(c: _Ctx, text: str, scale: float) -> tuple[float, bool]:
    """Draw ``text`` at ``scale`` (room given as far as the floor lets); (collision, floor kept)."""
    _restore(c)
    c.lab.set_text(text)
    c.lab.set_fontsize(c.size0 * scale)
    c.fig.canvas.draw()
    sc = score(c.fig, c.rend, c.ax, c.lab, c.page)
    for _ in range(2):
        if sc == 0 or not c.can_room or not _give_room(c, sc + 2.0):
            break
        c.fig.canvas.draw()
        sc = score(c.fig, c.rend, c.ax, c.lab, c.page)
    return sc, _floor_ok(c)


def _measure(c: _Ctx, scale: float) -> Any:
    c.lab.set_fontsize(c.size0 * scale)
    props = c.lab.get_fontproperties()

    def measure(s: str) -> float:
        return float(c.rend.get_text_width_height_descent(s, props, False)[0])

    return measure


def _wrapped(c: _Ctx, flat: str, n: int, scale: float) -> str:
    if n <= 1:
        return flat
    m = _measure(c, scale)
    total = m(flat)
    if total <= c.room:
        return flat
    return wrap_lines(flat, n, max(c.room, total / n * 1.02), m)


def _fit_typed(c: _Ctx) -> bool:
    """A plot title with the user's own line breaks (``figure_title_typed``)."""

    def measure_at(size: float) -> Any:
        return _measure(c, size / c.size0)

    def trial(text: str, size: float) -> bool:
        sc, ok = _trial(c, text, size / c.size0)
        return ok and sc == 0

    def clean() -> bool:  # the test every title gets first
        return score(c.fig, c.rend, c.ax, c.lab, c.page) == 0

    letters = letters_of(c.ax)

    def lift() -> float:  # over a panel letter on the title's line, never onto it
        return lift_clear(c.fig, c.rend, c.ax, letters) if c.lab is c.ax.title else 0.0

    page = getattr(c.fig, "qz_panel_page", False)
    own = c.lab is c.ax.title and not page
    room = typed_room(c.fig, c.rend, c.ax, c.room) if own else c.room
    if page:  # a tall title can collapse the layout: the frame's width with a one-letter title
        text = c.lab.get_text()
        c.lab.set_text("x")
        c.fig.canvas.draw()
        room = max(room, float(c.ax.get_window_extent(c.rend).width))
        c.lab.set_text(text)
        c.fig.canvas.draw()
    high = panel_high(c.fig, c.ax)
    return fit_typed(
        c.fig, c.rend, c.lab, [room], high, measure_at, clean, trial, drop_lines=page, lift=lift
    )


def _clean_at(c: _Ctx, text: str, size: float) -> bool:
    """``text`` at ``size`` pt, lifted over the panel letters, collides with nothing."""
    c.lab.set_text(text)
    c.lab.set_fontsize(size)
    lift_clear(c.fig, c.rend, c.ax, letters_of(c.ax))
    sc, ok = _trial(c, text, size / c.size0)
    return ok and sc == 0


def _scales(c: _Ctx) -> list[float]:
    if c.sized or c.size0 <= MIN_PT:
        return [1.0]
    least = MIN_PT / c.size0
    return [s for s in SCALES if s > least + 1e-9] + [least]


def _fit_one(c: _Ctx) -> bool:
    """Fit ``c.lab``; True when it was changed."""
    if c.role == "title" and "\n" in c.lab.get_text():
        return _fit_typed(c)
    if score(c.fig, c.rend, c.ax, c.lab, c.page) == 0:
        return False
    text0, size0 = c.lab.get_text(), c.lab.get_fontsize()
    flat = text0.replace("\n", " ")
    plain = "$" in flat
    scales = _scales(c)
    tried: set[tuple[float, str]] = set()
    best: tuple[float, float, str] | None = None
    for scale in scales:
        total = _measure(c, scale)(flat)
        for n in (1, 2, MAX_LINES):
            if plain and n > 1:
                break
            if n == 1 and total > 3 * c.room:
                continue
            text = _wrapped(c, flat, n, scale)
            if (scale, text) in tried:
                continue
            tried.add((scale, text))
            sc, ok = _trial(c, text, scale)
            if ok and sc == 0:
                return True
            if ok and (best is None or sc < best[0] - 0.5):
                best = (sc, scale, text)
    if not plain and len(flat) > 1:
        scale = scales[-1]
        m = _measure(c, scale)

        def cut(keep: int) -> str:
            s = cut_end(flat, keep)
            return wrap_lines(s, MAX_LINES, max(c.room, m(s) / MAX_LINES * 1.02), m)

        def passes(keep: int) -> bool:
            sc, ok = _trial(c, cut(keep), scale)
            return ok and sc == 0

        lo, hi = 1, len(flat) - 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if passes(mid):
                lo = mid
            else:
                hi = mid - 1
        if passes(lo):
            return True
    if best is not None:
        _trial(c, best[2], best[1])
        return True
    _restore(c)
    c.lab.set_text(text0)
    c.lab.set_fontsize(size0)
    c.fig.canvas.draw()
    return False


def _state(fig: Figure) -> dict[tuple[int, int], tuple[str, float]]:
    return {
        (ai, k): (lab.get_text(), float(lab.get_fontsize()))
        for ai, ax in enumerate(fig.axes)
        for k, lab in enumerate(title_artists(ax))
    }


def _positions(fig: Figure) -> list[tuple[float, float, float, float]]:
    return [tuple(ax.get_position().bounds) for ax in fig.axes]  # type: ignore[misc,unused-ignore]


def _lift_op(ai: int, inches: float) -> Any:
    return lambda fig: lift_title(fig, fig.axes[ai], inches)


def _label_op(ai: int, k: int, text: str, size: float) -> Any:
    def op(fig: Figure) -> None:
        lab = title_artists(fig.axes[ai])[k]
        lab.set_text(text)
        lab.set_fontsize(size)

    return op


def _position_op(ai: int, bounds: tuple[float, float, float, float]) -> Any:
    def op(fig: Figure) -> None:
        fig.axes[ai].set_position(bounds)

    return op


def _context(
    fig: Figure,
    rend: Any,
    ai: int,
    k: int,
    page: tuple[float, float],
    base: list[tuple[float, float]],
    can_room: bool,
) -> _Ctx:
    ax = fig.axes[ai]
    lab = title_artists(ax)[k]
    role = _role(ax, lab)
    span = ax.get_window_extent(rend)
    room = span.height if role == "y" else span.width
    if role == "title":
        room = min(room, page[0])
    if not hasattr(lab, "_qz_size0"):
        lab._qz_size0 = float(lab.get_fontsize())  # type: ignore[attr-defined]
    return _Ctx(
        fig,
        rend,
        ax,
        ai,
        role,
        lab,
        page,
        base,
        float(room),
        float(lab._qz_size0),  # type: ignore[attr-defined]
        bool(getattr(lab, "_qz_user_size", False)) or TYPED_SIZE.get(),
        can_room,
        _positions(fig),
    )


def _alike(fig: Figure, rend: Any, page: tuple[float, float], base: Any, can_room: bool) -> None:
    """The same title of one role in different frames gets the smallest size and most lines."""
    seen: set[tuple[float, ...]] = set()
    groups: dict[tuple[str, str], list[_Ctx]] = {}
    for ai, ax in enumerate(fig.axes):
        if not ax.get_visible() or not ax.axison or ax.name in ("3d", "polar"):
            continue
        key = tuple(round(v, 1) for v in ax.get_window_extent(rend).extents)
        if key in seen:
            continue
        seen.add(key)
        for k, lab in enumerate(title_artists(ax)[:2]):  # the axis titles
            if lab.get_visible() and lab.get_text().strip():
                key2 = (_role(ax, lab), str(lab.get_text()).replace("\n", " "))
                groups.setdefault(key2, []).append(_context(fig, rend, ai, k, page, base, can_room))
    for members in groups.values():
        if len(members) < 2:
            continue
        scale = min(float(m.lab.get_fontsize()) / m.size0 for m in members)
        n = max(_lines(m.lab.get_text()) for m in members)
        if all(
            abs(float(m.lab.get_fontsize()) / m.size0 - scale) < 1e-6
            and _lines(m.lab.get_text()) == n
            for m in members
        ):
            continue
        old = [(m.lab.get_text(), m.lab.get_fontsize()) for m in members]
        tightest = max(
            members, key=lambda m: (_lines(m.lab.get_text()), -float(m.lab.get_fontsize()))
        )
        text = tightest.lab.get_text()  # the same title: the same breaks
        for m in members:
            if not m.sized:
                m.lab.set_fontsize(m.size0 * scale)
            m.lab.set_text(text)
        fig.canvas.draw()
        if any(score(fig, rend, m.ax, m.lab, page) > 0 for m in members) or not _floor_ok(
            members[0]
        ):
            for m, (text, size) in zip(members, old, strict=True):
                m.lab.set_text(text)
                m.lab.set_fontsize(size)
            fig.canvas.draw()


def fit_titles(fig: Figure, *, tight: bool = False, draw: bool = True) -> int:
    """Fit every colliding title of ``fig`` (see the module doc); returns how many it changed.

    The change is also kept as a list of operations in ``fig._qz_ops`` (each takes a figure of
    the same shape), so it can be replayed on the real figure without measuring it again."""
    try:
        if draw:
            fig.canvas.draw()
        rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    except Exception:
        return 0
    if getattr(fig, "qz_page_axes", None) is not None:  # an Origin page fits its own titles
        return 0
    page = (1e9, 1e9) if tight else (fig.bbox.width, fig.bbox.height)
    before, pos_before = _state(fig), _positions(fig)
    base = _dims(fig, rend)
    can_room = single_frame(fig, rend)
    # as typed: a title of one line that the fit itself breaks is not one of them
    typed = [ai for ai in range(len(fig.axes)) if "\n" in before[ai, 2][0]]
    paged = getattr(fig, "qz_panel_page", False)
    first = [ai for ai in typed if fig.axes[ai].get_visible() and fig.axes[ai].name != "3d"]
    if paged:  # the tall titles first: the axis titles are then fitted to the frames they leave
        for ai in first:
            _fit_one(_context(fig, rend, ai, 2, page, base, can_room))
        for ai in first:  # its neighbours are fitted now: does it still touch something?
            c = _context(fig, rend, ai, 2, page, base, can_room)
            if c.lab.get_text().strip() and score(fig, rend, c.ax, c.lab, page) > 0:
                fewer_lines(fig, c.lab, partial(_clean_at, c))
        if first:  # the floor of the axis titles is a share of the frames as they are now
            base = _dims(fig, rend)
    for ai, ax in enumerate(list(fig.axes)):
        if not ax.get_visible() or ax.name == "3d":
            continue
        for k, lab in enumerate(title_artists(ax)):
            # a polar plot: its caption (the X title), and a plot title with typed line breaks
            if ax.name == "polar" and k != 0 and (k == 1 or "\n" not in lab.get_text()):
                continue
            if k > 2 and ai in typed:
                continue  # a panel letter keeps its size and place: the typed title avoids it
            if k == 2 and paged and ai in first:
                continue
            if lab.get_text().strip() and lab.get_visible():
                _fit_one(_context(fig, rend, ai, k, page, base, can_room))
    _alike(fig, rend, page, base, can_room)
    if lettered := [ai for ai in typed if letters_of(fig.axes[ai])]:
        settle_lifts(fig, rend, lettered)
    after, pos_after = _state(fig), _positions(fig)
    ops: list[Any] = [_label_op(ai, k, *v) for (ai, k), v in after.items() if v != before[ai, k]]
    lifts = [float(getattr(ax.title, "_qz_lift", 0.0)) for ax in fig.axes]
    ops += [_lift_op(ai, up) for ai, up in enumerate(lifts) if up]  # over a panel letter
    if not managed(fig):
        ops += [
            _position_op(i, b)
            for i, (a, b) in enumerate(zip(pos_before, pos_after, strict=True))
            if a != b
        ]
    fig.__dict__["_qz_ops"] = ops
    return sum(1 for key, v in after.items() if v != before[key])
