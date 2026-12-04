"""The X axis as ONE broken axis for matplotlib export (``AxisFormat.breakLook.one``).

The screen half is ``frontend/src/lib/axisBreakExtras.ts`` (an X scale with the same
``fwd`` / ``bwd``); the side-by-side panels of Plot > Layout > Break x-axis at gaps stay
``calc.figure_break``. The map is always the break model of ``calc.axis_break_look`` (no typed
value = today's gap and one scale), so the preview hit-map can report it as knots.

Three things make the export read as the canvas does:

* the model is sized from the DRAWN rows' x (``drawn_x``: the canvas' ``drawnXs``), never from
  what matplotlib happens to hold, so bars (which ``_values`` skips for X) count and a row with
  no y does not;
* an automatic X range is the drawn x (bars: half a slot more, as ``bar_room``), with none of
  matplotlib's 5 % margin, which would be a share of the UNBROKEN span;
* a bar is one width on paper: the canvas draws every bar one pixel width (a share of the
  smallest gap of the x rows ON the axis), while matplotlib's width is in data units.

Pure (matplotlib + numpy in, nothing returned).
"""

from __future__ import annotations

import weakref
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from matplotlib.ticker import NullLocator
from numpy.typing import ArrayLike, NDArray

from quantized.calc.axis_break_look import (
    BreakModel,
    break_model,
    model_backward,
    model_forward,
    read_break_look,
)
from quantized.calc.axis_break_math import Breaks, normalize_breaks
from quantized.calc.axis_breaks import (
    _BROKEN,
    _MODELS,
    _BreakLocator,
    _KeptMinorLocator,
    _typed_step,
    own_step_formatter,
)
from quantized.calc.figure_bar_kinds import SLOT_ATTR
from quantized.calc.figure_overlay_scale import OVERLAY_STYLE_KEY

__all__ = ["apply_x_breaks", "drawn_x", "set_x_rows"]

# The drawn rows' x per axes, set by ``calc.figure`` before the tick formats are applied.
_ROWS: weakref.WeakKeyDictionary[Any, NDArray[np.float64]] = weakref.WeakKeyDictionary()


def drawn_x(
    x: ArrayLike,
    series: Sequence[tuple[str, ArrayLike]],
    styles: Sequence[Mapping[str, Any] | None] | None,
) -> NDArray[np.float64]:
    """The x of every drawn row: finite, with a finite y in some series that is not an analysis
    overlay (twin of ``drawnXs`` in ``lib/axisBreakExtras.ts``)."""
    xv = np.asarray(x, dtype=float)
    drawn = np.zeros(xv.shape, dtype=bool)
    for i, (_label, y) in enumerate(series):
        spec = styles[i] if styles and i < len(styles) else None
        if spec and spec.get(OVERLAY_STYLE_KEY):
            continue
        yv = np.asarray(y, dtype=float)[: len(xv)]
        drawn[: len(yv)] |= np.isfinite(yv)
    return np.asarray(xv[drawn & np.isfinite(xv)], dtype=float)


def set_x_rows(ax: Any, xs: NDArray[np.float64]) -> None:
    """Remember the drawn rows' x of ``ax`` for :func:`apply_x_breaks`."""
    _ROWS[ax] = xs


def _draw_marks(ax: Any, breaks: Breaks) -> None:
    """Two diagonal strokes per break across the bottom spine."""
    trans = ax.get_xaxis_transform()  # x in data, y in axes fraction
    for lo, hi in breaks:
        ax.plot(
            [lo, hi], [0.0, 0.0], transform=trans, linestyle="none",
            marker=[(-0.5, -1), (0.5, 1)], markersize=9, color="k", mec="k", mew=1.0,
            clip_on=False, label="_axis_break", zorder=5, scalex=False, scaley=False,
        )


def _bar_containers(ax: Any) -> list[Any]:
    return [
        c for c in ax.containers
        if getattr(c, "patches", None) and getattr(c, "orientation", "vertical") != "horizontal"
        and hasattr(c.patches[0], "get_width")
    ]


def _auto_limits(ax: Any, xs: NDArray[np.float64]) -> tuple[float, float] | None:
    """The canvas' automatic X range: the drawn x, bars half a slot more each side."""
    if not xs.size:
        return None
    lo, hi = float(xs.min()), float(xs.max())
    for c in _bar_containers(ax):
        slot = getattr(c, SLOT_ATTR, None)
        if slot is None:
            continue
        centres = [p.get_x() + p.get_width() / 2 for p in c.patches]
        lo = min(lo, min(centres) - slot / 2)
        hi = max(hi, max(centres) + slot / 2)
    return lo, hi


def _one_width_bars(ax: Any, xs: NDArray[np.float64], model: BreakModel) -> None:
    """Redraw every bar at the width the canvas resolves: its share of the smallest gap of the x
    rows measured ON the broken axis, in its place within the group (offsets scale with it)."""
    rows = np.unique(xs)
    if rows.size < 2:
        return
    slot_data = float(np.diff(rows).min())
    slot_pos = float(np.diff(model_forward(rows, model)).min())
    for c in _bar_containers(ax):
        slot = float(getattr(c, SLOT_ATTR, None) or slot_data)
        for p in c.patches:
            centre = p.get_x() + p.get_width() / 2
            row = float(rows[int(np.abs(rows - centre).argmin())])
            at = float(model_forward(row, model)) + (centre - row) / slot * slot_pos
            half = p.get_width() / slot * slot_pos / 2
            left = float(model_backward(at - half, model))
            right = float(model_backward(at + half, model))
            p.set_x(left)
            p.set_width(right - left)


def apply_x_breaks(ax: Any, raw_breaks: Any, minor: Any = None, look: Any = None) -> bool:
    """Break ``ax``'s X axis at ``raw_breaks`` as one axis. Nothing happens off a linear scale
    or with no valid break. Call after the tick formatter and any typed increment are in
    place: both are kept."""
    breaks = normalize_breaks(raw_breaks)
    if not breaks or ax.get_xscale() != "linear":
        return False
    axis = ax.xaxis
    formatter = axis.get_major_formatter()
    step = _typed_step(axis.get_major_locator())
    xs = _ROWS.get(ax)
    if xs is None:
        xs = np.empty(0)
    d_lo, d_hi = (float(xs.min()), float(xs.max())) if xs.size else (0.0, 0.0)
    model = break_model(breaks, read_break_look(look, breaks)[1], d_lo, d_hi)
    lim = ax.get_xlim()
    # A typed limit is applied later (``figure_overrides``) and wins: what is set now is automatic.
    auto = _auto_limits(ax, xs)
    if auto is not None:
        lim = (auto[1], auto[0]) if lim[0] > lim[1] else auto
    forward = lambda v: model_forward(v, model)  # noqa: E731 -- matplotlib wants two callables
    backward = lambda p: model_backward(p, model)  # noqa: E731
    ax.set_xscale("function", functions=(forward, backward))
    axis.set_major_formatter(own_step_formatter(formatter, model))
    axis.set_major_locator(_BreakLocator(breaks, step, model))
    if isinstance(minor, int) and not isinstance(minor, bool) and 0 < minor <= 20:
        axis.set_minor_locator(_KeptMinorLocator(minor + 1, breaks))
    else:
        axis.set_minor_locator(NullLocator())
    ax.set_xlim(*lim)
    _one_width_bars(ax, xs, model)
    _draw_marks(ax, breaks)
    _BROKEN[axis] = (breaks, model.gaps[0])
    _MODELS[axis] = model
    return True
