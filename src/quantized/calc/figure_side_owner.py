"""Which axes draws which side of the box of a double-Y figure (F-1527).

A ``twinx()`` lies over the primary axes with four spines of its own, so a side one axis turns off
(``AxisFormat.lines``: its own line, or the opposite side's) was still drawn by the other axes: the
canvas opened the box and the export did not. When a side is off, each side gets ONE owner: the
primary axes the bottom, the top and the left, the Y2 axis the right.

With no side off nothing is touched, so every other figure keeps its pixels. The rule for "off" is
the canvas' ``hiddenFrameSides`` (``frontend/src/lib/axisFrameSides.ts``). Pure: matplotlib objects
in, nothing returned.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.axis_lines import clean_lines
from quantized.calc.figure_orient import TransposedAxes

__all__ = ["hidden_sides", "own_sides"]

Fmt = Mapping[str, Any] | None


def _lines(fmt: Fmt) -> dict[str, Any]:
    """The axis' lines; none for one that crosses the other (it keeps its own look)."""
    if not fmt or isinstance(fmt.get("cross"), (int, float)):
        return {}
    return clean_lines(fmt.get("lines")) or {}


def _near_off(fmt: Fmt) -> bool:
    """The axis' own line is off. An axis moved outward leaves the box's line at the plot's edge
    (``axis_style._apply_offset``): hiding it hides the moved line only."""
    line = _lines(fmt).get("line") or {}
    return line.get("show") is False and not (fmt or {}).get("offset")


def _far_off(fmt: Fmt) -> bool:
    return (_lines(fmt).get("opposite") or {}).get("line") is False


def hidden_sides(x_fmt: Fmt, y_fmt: Fmt, y2_fmt: Fmt, *, has_y2: bool) -> set[str]:
    """The sides of the box the axes turn off; the right one is Y2's when there is a Y2."""
    off = {
        "bottom": _near_off(x_fmt),
        "top": _far_off(x_fmt) and not isinstance((x_fmt or {}).get("top"), Mapping),
        "left": _near_off(y_fmt),
        "right": _near_off(y2_fmt) if has_y2 else _far_off(y_fmt),
    }
    return {side for side, is_off in off.items() if is_off}


def own_sides(ax: Any, ax2: Any, extras: Sequence[Any], hidden: set[str], *, has_y2: bool) -> None:
    """One owner per side (module doc) for the primary axes ``ax``, the twin ``ax2`` (turned when
    the figure is) and the twins of further Y axes, whose right line is their own."""
    if not hidden:
        return
    for twin in (ax2, *extras):
        for side in ("top", "bottom", "left"):
            twin.spines[side].set_visible(False)
    if has_y2:
        view = TransposedAxes(ax) if isinstance(ax2, TransposedAxes) else ax
        view.spines["right"].set_visible(False)
