"""Ticks an Origin author typed one by one (``custom["origin"]``, F-1701) on top of the axis' own.

The automatic majors stay, a typed text stands where its value lies, and an automatic number that
would run into it gives way (its tick stays). A typed empty text blanks the number only while its
value is an end of the view. The same rule as the screen (``frontend/src/lib/typedTickOverlay.ts``).
A hand-made typed list (no ``origin``) still replaces every major (``calc.axis_scales``).

Pure layer: matplotlib only.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from typing import Any

from matplotlib.ticker import Formatter, Locator, MaxNLocator

__all__ = ["TYPED_TICKS", "apply_typed_overlay", "crowded_labels", "is_typed"]

#: The mark on an axis: the values that carry a typed text. A later pass that thins labels keeps
#: these first (``figure_tick_crowd``, ``figure_page_polish``).
TYPED_TICKS = "_qz_typed_ticks"

_CHAR_EM = 0.55  # a character beside the next, in font sizes (stacked labels take one line)
_PAD_EM = 0.25  # the room an automatic number keeps from a typed one
_STACKED_SPARE_EM = 0.2  # a line's box has this much its digits do not use: typed pairs share it
_MAX_TICKS = 1000


def _near(a: float, b: float, span: float) -> bool:
    return abs(a - b) <= span * 1e-9


def _drawn_chars(text: str) -> int:
    """How many characters ``text`` draws: mathtext markup (a log axis' numbers) takes no room."""
    if len(text) > 1 and text.startswith("$") and text.endswith("$"):
        text = re.sub(r"\\math[a-z]+|[${}^_]", "", text).replace("\\times", "x")
    return len(text)


def crowded_labels(
    items: Sequence[tuple[float, str, bool]], font: float, vertical: bool
) -> set[int]:
    """The labels to leave out, by index, of ``(position, text, typed)`` in value order: a
    typed one that runs into the typed one before it, and an automatic one that runs into a typed
    one."""

    def size(text: str) -> float:
        return font if vertical else _CHAR_EM * font * _drawn_chars(text)

    kept: list[tuple[float, str]] = []

    def hits(i: int, pad: float) -> bool:
        pos, text, _ = items[i]
        return any(abs(p - pos) < (size(t) + size(text)) / 2 + pad for p, t in kept)

    out: set[int] = set()
    order = range(len(items))  # by axis value: screen and export pixels run opposite ways up
    for i in order:
        if items[i][2] and items[i][1]:
            if hits(i, -_STACKED_SPARE_EM * font if vertical else 0.0):
                out.add(i)
            else:
                kept.append((items[i][0], items[i][1]))
    out.update(i for i in order if not items[i][2] and items[i][1] and hits(i, _PAD_EM * font))
    return out


def is_typed(axis: Any, value: float) -> bool:
    """``value`` is a tick of ``axis`` that carries a typed text."""
    lo, hi = axis.get_view_interval()
    return any(_near(value, t, abs(float(hi - lo))) for t in getattr(axis, TYPED_TICKS, ()))


class _Typed:
    def __init__(self, at: Sequence[float], labels: Sequence[str | None],
                 ok: Callable[[float], bool]) -> None:
        self.entries = [(v, lab or "") for v, lab in zip(at, labels, strict=True) if ok(v)]
        self.ok = ok

    def in_view(self, lo: float, hi: float) -> list[tuple[float, str]]:
        span = hi - lo
        return [
            (v, lab) for v, lab in self.entries
            if (lo - span * 1e-9 <= v <= hi + span * 1e-9 if lab
                else _near(v, lo, span) or _near(v, hi, span))
        ]


class _OverlayLocator(Locator):
    def __init__(self, inner: Locator, typed: _Typed, linear: bool) -> None:
        self.inner = inner
        self.typed = typed
        self.linear = linear

    def set_axis(self, axis: Any) -> None:
        super().set_axis(axis)
        self.inner.set_axis(axis)

    def __call__(self) -> Any:
        assert self.axis is not None
        return self.tick_values(*self.axis.get_view_interval())

    def tick_values(self, vmin: float, vmax: float) -> Any:
        lo, hi = min(vmin, vmax), max(vmin, vmax)
        span = hi - lo

        def shown(values: Any) -> list[float]:
            return [
                float(v) for v in values
                if lo - span * 1e-9 <= v <= hi + span * 1e-9 and self.typed.ok(float(v))
            ]

        auto = shown(self.inner.tick_values(lo, hi))
        # A fixed increment with fewer than two ticks in view gives way to the automatic one.
        if len(auto) < 2 and self.linear:
            assert self.axis is not None
            spaced = MaxNLocator("auto", steps=[1, 2, 2.5, 5, 10])
            spaced.set_axis(self.axis)
            auto = shown(spaced.tick_values(lo, hi))
        typed = [v for v, _ in self.typed.in_view(lo, hi)]
        rest = [v for v in auto[:_MAX_TICKS] if not any(_near(v, t, span) for t in typed)]
        return sorted([*typed, *rest])


class _OverlayFormatter(Formatter):
    def __init__(self, inner: Formatter, typed: _Typed) -> None:
        self.inner = inner
        self.typed = typed
        self.texts: dict[float, str] = {}

    def set_axis(self, axis: Any) -> None:
        super().set_axis(axis)
        self.inner.set_axis(axis)

    def set_locs(self, locs: Any) -> None:
        super().set_locs(locs)
        axis: Any = self.axis
        if axis is None:
            return
        lo, hi = sorted(float(v) for v in axis.get_view_interval())
        span = hi - lo
        values = [float(v) for v in locs]
        mine = {
            i: lab for i, v in enumerate(values)
            for t, lab in self.typed.in_view(lo, hi) if _near(v, t, span)
        }
        auto = [v for i, v in enumerate(values) if i not in mine]
        own = iter(self.inner.format_ticks(auto))
        texts = [mine[i].replace("$", r"\$") if i in mine else str(next(own))
                 for i in range(len(values))]
        vertical = axis.axis_name == "y"
        to_px = axis.axes.transData.transform
        other = axis.axes.get_xlim()[0] if vertical else axis.axes.get_ylim()[0]
        points = 72.0 / axis.axes.figure.dpi
        items = [
            (float(to_px((other, v) if vertical else (v, other))[1 if vertical else 0]) * points,
             texts[i] if lo - span * 1e-9 <= v <= hi + span * 1e-9 else "", i in mine)
            for i, v in enumerate(values)
        ]
        font = float(axis.majorTicks[0].label1.get_fontsize())
        drop = crowded_labels(items, font, vertical)
        self.texts = {v: "" if i in drop else texts[i] for i, v in enumerate(values)}

    def __call__(self, x: float, pos: int | None = None) -> str:
        return self.texts.get(float(x), "")

    def get_offset(self) -> str:
        return str(self.inner.get_offset())


def apply_typed_overlay(
    axis: Any,
    at: Sequence[float],
    labels: Sequence[str | None],
    scale: str,
    ok: Callable[[float], bool],
) -> None:
    """Lay the typed entries over the majors ``axis`` has now."""
    typed = _Typed(at, labels, ok)
    setattr(axis, TYPED_TICKS, tuple(v for v, lab in typed.entries if lab))
    axis.set_major_locator(_OverlayLocator(axis.get_major_locator(), typed, scale == "linear"))
    axis.set_major_formatter(_OverlayFormatter(axis.get_major_formatter(), typed))
