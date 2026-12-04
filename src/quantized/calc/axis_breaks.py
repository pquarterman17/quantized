"""Y-axis breaks for matplotlib export -- a BROKEN LINEAR AXIS.

The Axis dialog's "Break from / Break to" rows store ``breaks`` on an axis'
``AxisFormat`` (the mapping ``calc.figure_ticks.apply_tick_formats`` receives
as ``y_fmt``); the screen draws them through ``frontend/src/lib/axisBreaks.ts``
+ ``axisBreakExtras.ts``. This module is the export half and mirrors that
math one-for-one, so a point and a tick sit at the same spot on the canvas and
in the PDF. Both halves read ``tests/fixtures/wire/axis_breaks.json``.

A break ``[lo, hi]`` ELIDES that stretch: values at or below ``lo`` keep their
place, values at or above ``hi`` slide down by the elided length, and a small
fixed gap stands where the stretch was, marked by two diagonal strokes on the
axis line. The axes stays ONE axes -- one frame, one legend, every override
still applies -- which is how Origin draws a break; it is a matplotlib
``function`` scale, not the paneled layout the X break uses
(``calc.figure_break``).

Only a linear Y axis breaks this way: a log or reciprocal axis keeps its own
scale (the dialog refuses the combination) and X breaks stay paneled.

Pure (matplotlib + numpy in, nothing returned).
"""

from __future__ import annotations

import math
import weakref
from collections.abc import Sequence
from typing import Any

import numpy as np
from matplotlib.ticker import AutoMinorLocator, Locator, MultipleLocator, NullLocator
from numpy.typing import NDArray

from quantized.calc.axis_break_look import (
    BreakModel,
    break_model,
    model_auto_range,
    model_backward,
    model_forward,
    model_ticks,
    read_break_look,
)
from quantized.calc.axis_break_math import (
    BREAK_GAP_FRACTION,
    MAX_AXIS_BREAKS,
    Breaks,
    auto_break_step,
    break_auto_range,
    break_backward,
    break_forward,
    break_gap,
    break_ticks,
    elide,
    nice_break_step,
    normalize_breaks,
    unelide,
)
from quantized.heavy_import import heavy_imports

__all__ = [
    "BREAK_GAP_FRACTION",
    "MAX_AXIS_BREAKS",
    "apply_y_breaks",
    "break_auto_range",
    "break_backward",
    "break_forward",
    "break_gap",
    "break_ticks",
    "elide",
    "auto_break_step",
    "axis_break_info",
    "axis_break_model",
    "is_broken_axis",
    "nice_break_step",
    "normalize_breaks",
    "unelide",
]

# Every matplotlib Axis this module has broken, with its breaks and gap. A
# broken axis is a "function" scale, as the reciprocal one is, but unlike it
# takes values <= 0: ``calc.figure_scale.drawable_lim`` asks here before
# dropping a typed limit, and the preview hit-map reports the transform so
# the client can invert a pixel (``calc.figure_hitmap``). Weak, so a closed
# figure's axes are never kept alive.
_BreakInfo = tuple[list[tuple[float, float]], float]
_BROKEN: weakref.WeakKeyDictionary[Any, _BreakInfo] = weakref.WeakKeyDictionary()


_MODELS: weakref.WeakKeyDictionary[Any, BreakModel] = weakref.WeakKeyDictionary()


def axis_break_model(axis: Any) -> BreakModel | None:
    """The typed-look model a broken ``axis`` was drawn with, else None."""
    return _MODELS.get(axis)


def is_broken_axis(axis: Any) -> bool:
    """Whether :func:`apply_y_breaks` turned ``axis`` (a matplotlib Axis) into
    a broken linear axis."""
    return axis in _BROKEN


def axis_break_info(axis: Any) -> _BreakInfo | None:
    """The ``(breaks, gap)`` a broken ``axis`` was drawn with, else None."""
    return _BROKEN.get(axis)


class _BreakLocator(Locator):
    """Major ticks of the broken axis for whatever range it finally shows."""

    def __init__(self, breaks: Breaks, step: float | None, model: BreakModel | None = None) -> None:
        self.breaks = list(breaks)
        self.step = step
        self.model = model

    def __call__(self) -> Any:
        assert self.axis is not None
        vmin, vmax = self.axis.get_view_interval()
        return self.tick_values(vmin, vmax)

    def tick_values(self, vmin: float, vmax: float) -> Any:
        lo, hi = (vmin, vmax) if vmin <= vmax else (vmax, vmin)
        if self.model is not None:
            return np.asarray(model_ticks(float(lo), float(hi), self.model, self.step), dtype=float)
        return np.asarray(break_ticks(float(lo), float(hi), self.breaks, self.step), dtype=float)


class _KeptMinorLocator(AutoMinorLocator):
    """Minor ticks between majors, none inside an elided stretch."""

    def __init__(self, n: int, breaks: Breaks) -> None:
        super().__init__(n)
        self.breaks = list(breaks)

    def __call__(self) -> Any:
        locs = np.asarray(super().__call__(), dtype=float)
        keep = np.ones(locs.shape, dtype=bool)
        for lo, hi in self.breaks:
            keep &= ~((locs > lo) & (locs < hi))
        return locs[keep]


def _series_values(ax: Any) -> NDArray[np.float64]:
    """Finite y of every drawn series point on ``ax`` -- a list of axes, for
    panels sharing one y (``calc.figure_break``) -- (error-bar ends and
    reference lines left out, as the canvas' extent leaves them out)."""
    # Function-level: figure_autoscale -> figure_ticks -> axis_extras imports
    # this module, so a top-level import would be a cycle.
    with heavy_imports("quantized.calc.figure_autoscale"):
        from quantized.calc.figure_autoscale import _values  # shares the scan

    pts, _ends = _values(list(ax) if isinstance(ax, (list, tuple)) else [ax], 1, value_axis=True)
    return pts


def _typed_step(locator: Any) -> float | None:
    """The major increment ``calc.figure_ticks.apply_tick_steps`` installed
    (a ``MultipleLocator``), read back through its public ``tick_values`` --
    multiples of the step either side of zero -- or ``None`` for an automatic
    locator."""
    if not isinstance(locator, MultipleLocator):
        return None
    locs = np.asarray(locator.tick_values(0.0, 0.0), dtype=float)
    if locs.size < 2:
        return None
    step = float(locs[1] - locs[0])
    return step if step > 0 and math.isfinite(step) else None


def _draw_marks(ax: Any, breaks: Breaks, right: bool) -> None:
    """Two diagonal strokes per break across the axis line (left spine, or
    the right one for a secondary axis)."""
    trans = ax.get_yaxis_transform()  # x in axes fraction, y in data
    for lo, hi in breaks:
        ax.plot(
            [1.0 if right else 0.0] * 2, [lo, hi], transform=trans, linestyle="none",
            marker=[(-1, -0.5), (1, 0.5)], markersize=9, color="k", mec="k", mew=1.0,
            clip_on=False, label="_axis_break", zorder=5, scalex=False, scaley=False,
        )


def apply_y_breaks(
    ax: Any,
    raw_breaks: Any,
    minor: Any = None,
    data_axes: Sequence[Any] | None = None,
    extent: tuple[float, float] | None = None,
    look: Any = None,
) -> bool:
    """Break ``ax``'s Y axis at ``raw_breaks`` (module doc). Returns whether a
    break was applied -- nothing happens off a linear scale or with no valid
    break. Call after the tick formatter and any typed increment are in
    place: both are kept.

    ``extent`` (a statistics plot, ``calc.figure_dist3_breaks``) sizes the gap
    from that span instead of the drawn series' points and keeps the axes'
    own limits: its shapes are polygons and segments the series scan does not
    read, and its limits are already the plot's final domain."""
    breaks = normalize_breaks(raw_breaks)
    if not breaks or ax.get_yscale() != "linear":
        return False
    axis = ax.yaxis
    formatter = axis.get_major_formatter()
    locator = axis.get_major_locator()
    step = _typed_step(locator)
    # Panels sharing this y (an X break, `calc.figure_break`) size the gap
    # and the range from ALL their data, as the screen's shared range does.
    pts = np.empty(0) if extent else _series_values(list(data_axes) if data_axes else ax)
    d_lo, d_hi = extent or ((float(pts.min()), float(pts.max())) if pts.size else (0.0, 0.0))
    gap = break_gap(breaks, d_lo, d_hi)
    rows = read_break_look(look, breaks)[1]
    # Typed gap / share / own step (``calc.axis_break_look``); none typed = the look below.
    model = break_model(breaks, rows, d_lo, d_hi) if any(rows) else None
    lim = ax.get_ylim()
    if model is not None:
        functions: tuple[Any, Any] = (
            lambda v: model_forward(v, model),
            lambda p: model_backward(p, model),
        )
    else:
        functions = (
            lambda v: break_forward(v, breaks, gap),
            lambda p: break_backward(p, breaks, gap),
        )
    ax.set_yscale("function", functions=functions)
    axis.set_major_formatter(formatter)
    axis.set_major_locator(_BreakLocator(breaks, step, model))
    if isinstance(minor, int) and not isinstance(minor, bool) and 0 < minor <= 20:
        axis.set_minor_locator(_KeptMinorLocator(minor + 1, breaks))
    else:
        axis.set_minor_locator(NullLocator())
    if pts.size:
        new_lo, new_hi = (
            model_auto_range(d_lo, d_hi, model)
            if model is not None
            else break_auto_range(d_lo, d_hi, breaks)
        )
        if new_hi > new_lo:
            lim = (new_hi, new_lo) if lim[0] > lim[1] else (new_lo, new_hi)
    ax.set_ylim(*lim)
    right = axis.get_ticks_position() == "right"
    _draw_marks(ax, breaks, right)
    _BROKEN[axis] = (breaks, gap)
    if model is not None:
        _MODELS[axis] = model
    return True
