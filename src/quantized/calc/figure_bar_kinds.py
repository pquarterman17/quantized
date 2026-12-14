"""Fill baselines, 100 % stacks, side-by-side bars and the room of the first and last bar (wave 52,
``curve-fills``).

The export half of ``frontend/src/lib/barKinds.ts`` and ``uplotBarKinds.ts``. Wire keys of a series
style (one shared
fixture, ``tests/fixtures/wire/bar_kinds.json``, pins both sides):

* ``fill_base`` -- ``"axis"`` (the area runs down to the bottom of the axis) or a number (down to
  that Y value);
  absent: zero, as ever. Only for ``fill: "under"`` on a series that is not stacked (a stacked area
  is drawn between
  two running totals). On a log axis a baseline at or below zero cannot be drawn: the fill runs to
  the bottom of the
  axis and a figure warning says so.
* ``stack_percent`` -- on a ``stack`` series: the whole stack on that Y axis is drawn as shares of
  the stack's sum at
  each row, 0 to 100. A row with a negative value or a sum of zero draws nothing (a share of
  nothing). The axis runs
  0 to 100 and is titled :data:`PERCENT_TITLE` unless the user typed a limit or a title. A log axis
  cannot show 0:
  the stack is then drawn plain, in true values, and a figure warning says so.
* ``bar_side`` and ``bar_gap`` -- the bar series flagged ``bar_side`` on one axis stand side by side
  at each X inside
  one slot: the group fills ``bar_width`` (of the FIRST member, 0.6 when absent) of the slot, the
  gap between the bars
  of a group is ``bar_gap`` (0 to 1, of a bar's width, absent 0).

A bad value of any key is read as absent (never a 422). Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.figure_warnings import note_figure_warning

__all__ = [
    "AXIS",
    "FILL_ATTR",
    "PERCENT_LIM",
    "PERCENT_TITLE",
    "SLOT_ATTR",
    "XY_BARS_ATTR",
    "artist_color",
    "ZERO_RATIO",
    "apply_axis_fills",
    "apply_percent_limits",
    "bar_room",
    "bar_slot",
    "include_zero",
    "percent_on",
    "percent_shares",
    "percent_title",
    "read_fill_base",
    "side_by_side",
    "side_geometry",
    "x_autoscaled",
    "zero_in_view",
]

AXIS = "axis"
#: An area filled to the axis or to a value carries ``(base, x, y)`` until the limits are final.
FILL_ATTR = "_qz_fill_base"
#: A bar container remembers its slot (the smallest gap between X values) for :func:`bar_room`.
SLOT_ATTR = "_qz_bar_slot"
#: Every container `draw_series` makes: an X-Y bar curve (zero into an automatic range).
XY_BARS_ATTR = "_qz_xy_bars"
ZERO_RATIO = 5 / 6
PERCENT_TITLE = "Share of total (%)"
PERCENT_LIM = (0.0, 100.0)


def read_fill_base(spec: Mapping[str, Any] | None) -> str | float | None:
    """``"axis"``, a finite number, or ``None`` (zero, the default)."""
    v = (spec or {}).get("fill_base")
    if v == AXIS:
        return AXIS
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        return None
    return float(v)


def include_zero(fmt: Mapping[str, Any] | None) -> bool:
    """Does this value axis bring zero into an automatic range for its bars? Yes unless its format
    says ``includeZero: false`` (the Axis popup's "Include zero"; only the deviation is stored).
    The canvas' ``lib/barZeroOff.ts``."""
    return not (fmt and fmt.get("includeZero") is False)


def zero_in_view(values: Sequence[float] | NDArray[np.float64]) -> bool:
    """Does an automatic range bring zero into view for bars of these values? The spreadsheets'
    rule: the values have both signs, or the smallest |value| is less than 5/6 of the largest
    (bars of 5 to 6 are compared over their values, bars of 1 to 6 from zero). The canvas'
    ``zeroInView``."""
    v = np.asarray(values, dtype=float)
    v = v[np.isfinite(v)]
    if not v.size:
        return False
    if v.min() < 0 < v.max():
        return True
    a = np.abs(v)
    return bool(a.min() * 6 < a.max() * 5)


def apply_axis_fills(ax: Any) -> None:
    """Move every area that fills to the axis or to a value to its baseline, now that the limits are
    final.
    ``ax`` may be the turned wrapper of a horizontal plot (its logical Y is the real X)."""
    real = getattr(ax, "real", ax)
    for area in list(real.collections):
        tag = getattr(area, FILL_ATTR, None)
        if tag is None:
            continue
        base, x, y = tag
        lo, hi = ax.get_ylim()
        bottom = min(lo, hi)
        if base != AXIS:
            if ax.get_yscale() == "log" and base <= 0:
                note_figure_warning(
                    "A fill baseline at or below zero cannot be drawn on a log axis; "
                    "the fill runs down to the bottom of the axis."
                )
            else:
                bottom = base
        area.set_data(x, y, np.full(len(x), bottom))


def percent_on(styles: Sequence[Mapping[str, Any] | None] | None) -> bool:
    """Is any stacked series flagged for a 100 % stack? (One flag makes the whole stack on its axis
    a share.)"""
    return any(s and s.get("stack") and s.get("stack_percent") is True for s in styles or ())


def percent_shares(
    series: Sequence[tuple[str, Any]],
    styles: Sequence[Mapping[str, Any] | None],
    rows: int,
) -> tuple[NDArray[np.float64], NDArray[np.bool_]]:
    """``(total, valid)`` per row over every stacked series: the stack's sum and whether a share is
    defined
    there (a sum above zero and no negative value). The screen's ``lib/barKinds.percentShare`` is
    the same rule."""
    total = np.zeros(rows)
    negative = np.zeros(rows, dtype=bool)
    for (_, y), spec in zip(series, styles, strict=False):
        if not (spec and spec.get("stack")):
            continue
        yv = np.asarray(y, dtype=float)
        ok = np.isfinite(yv)
        total += np.where(ok, yv, 0.0)
        negative |= ok & (yv < 0)
    return total, (total > 0) & ~negative


def percent_title(
    explicit: str | None,
    current: str,
    styles: Sequence[Mapping[str, Any] | None] | None,
    axes: Sequence[int],
    axis: int,
    scale: str = "linear",
) -> str:
    """The Y title of ``axis``: :data:`PERCENT_TITLE` when its stack is a 100 % one and the user
    gave no title."""
    if explicit is not None or scale == "log":
        return current
    on = [s for s, a in zip(styles or (), axes, strict=False) if a == axis]
    return PERCENT_TITLE if percent_on(on) else current


def apply_percent_limits(ax: Any, ov: Mapping[str, Any], styles: Sequence[Mapping[str, Any] | None]
| None, scale: str) -> None:
    """A 100 % stack's axis runs 0 to 100 unless the user typed a limit (which
    :func:`_apply_overrides` has set)."""
    if scale != "log" and percent_on(styles) and ov.get("y_lim") is None:
        ax.set_ylim(*PERCENT_LIM)


def _num(v: Any, lo: float, hi: float) -> float | None:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        return None
    return float(v) if lo <= v <= hi else None


def side_by_side(
    series: Sequence[tuple[str, Any]],
    styles: Sequence[Mapping[str, Any] | None] | None,
) -> Sequence[Mapping[str, Any] | None] | None:
    """Give every member of the side-by-side group its place: ``side_index``, ``side_count``,
    ``side_gap`` and
    ``side_share`` (the group's share of the slot, the first member's ``bar_width``). A bar series
    that is stacked,
    floating or a histogram never joins. Without ``bar_side`` the inputs come back untouched."""
    if not styles or not any(s and s.get("bar_side") is True for s in styles):
        return styles
    members = [
        i for i, s in enumerate(styles[: len(series)])
        if s and s.get("bar_side") is True and s.get("bars") and not s.get("stack")
        and not s.get("float") and s.get("hist") is None
    ]
    if len(members) < 2:
        return styles
    first = styles[members[0]] or {}
    share = _num(first.get("bar_width"), 0.05, 1.0) or 0.6
    gap = _num(first.get("bar_gap"), 0.0, 1.0) or 0.0
    out = list(styles)
    for k, i in enumerate(members):
        out[i] = {**(styles[i] or {}), "side_index": k, "side_count": len(members), "side_gap": gap,
        "side_share": share}
    return out


def side_geometry(spec: Mapping[str, Any] | None, slot: float) -> tuple[float, float] | None:
    """``(bar width, offset of this bar's centre from the X)`` in data units for a side-by-side
    member, else ``None``."""
    if not spec or "side_index" not in spec:
        return None
    n, k = int(spec["side_count"]), int(spec["side_index"])
    gap, share = float(spec["side_gap"]), float(spec["side_share"])
    width = slot * share / (n + (n - 1) * gap)
    return width, (k - (n - 1) / 2) * width * (1 + gap)


def bar_slot(xv: NDArray[np.float64]) -> float | None:
    """The smallest gap between X values, or ``None`` for a lone X."""
    finite = np.unique(xv[np.isfinite(xv)])
    gaps = np.diff(finite)
    return float(gaps.min()) if gaps.size else None


def _real(ax: Any) -> tuple[Any, str, bool]:
    """``(real axes, physical axis of the logical X, turned)``, as ``figure_autoscale._real``."""
    real = getattr(ax, "real", None)  # only a turned wrapper has one
    return (real, "y", True) if real is not None else (ax, "x", False)


def x_autoscaled(ax: Any) -> bool:
    """Is the (logical) X axis of ``ax`` still automatic?"""
    real, axis, _ = _real(ax)
    return bool(real.get_autoscalex_on() if axis == "x" else real.get_autoscaley_on())


def artist_color(art: Any) -> Any:
    """The colour of a drawn series: a line's own, a bar curve's first bar."""
    if hasattr(art, "get_color"):
        return art.get_color()
    patches = getattr(art, "patches", ())
    return patches[0].get_facecolor() if patches else "C0"


def bar_room(ax: Any, *twins: Any) -> None:
    """Half a slot of room before the first bar and after the last, on an automatic X range (a typed
    limit is set
    later and wins): without it the first and last bar are cut in half. A plot without bars is
    untouched."""
    real, axis, turned = _real(ax)
    lo = hi = None
    for c in [*real.containers, *(k for t in twins for k in getattr(t, "real", t).containers)]:
        slot = getattr(c, SLOT_ATTR, None)
        if slot is None or not c.patches:
            continue
        centres = [
            (p.get_y() + p.get_height() / 2) if turned else (p.get_x() + p.get_width() / 2)
            for p in c.patches
        ]
        if turned != (axis == "y"):
            continue
        lo = min(centres) - slot / 2 if lo is None else min(lo, min(centres) - slot / 2)
        hi = max(centres) + slot / 2 if hi is None else max(hi, max(centres) + slot / 2)
    if lo is None or hi is None:
        return
    get_lim, set_lim = (real.get_xlim, real.set_xlim) if axis == "x" else (real.get_ylim,
    real.set_ylim)
    a, b = get_lim()
    flip = a > b
    a, b = min(a, b), max(a, b)
    # Bars alone: matplotlib's own 5 % margin is more room than the canvas has (half a slot).
    drawn = (real, *(getattr(t, "real", t) for t in twins))
    alone = not any(a.lines or a.collections for a in drawn)
    new = (lo, hi) if alone else (min(a, lo), max(b, hi))
    if new != (a, b):
        set_lim(*((new[1], new[0]) if flip else new))
