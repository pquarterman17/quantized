"""The X axis as ONE broken axis for matplotlib export (``AxisFormat.breakLook.one``).

The screen half is ``frontend/src/lib/axisBreakExtras.ts`` (an X scale with the same
``fwd`` / ``bwd``); the side-by-side panels of Plot > Layout > Break x-axis at gaps stay
``calc.figure_break``. The map is always the break model of ``calc.axis_break_look`` (no typed
value = today's gap and one scale), so the preview hit-map can report it as knots.
Pure (matplotlib + numpy in, nothing returned).
"""

from __future__ import annotations

from typing import Any

from matplotlib.ticker import NullLocator

from quantized.calc.axis_break_look import (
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
from quantized.heavy_import import heavy_imports

__all__ = ["apply_x_breaks"]


def _x_values(ax: Any) -> Any:
    """Finite x of every drawn series point on ``ax`` (error-bar ends left out)."""
    with heavy_imports("quantized.calc.figure_autoscale"):
        from quantized.calc.figure_autoscale import _values  # shares the scan

    pts, _ends = _values([ax], 0)
    return pts


def _draw_marks(ax: Any, breaks: Breaks) -> None:
    """Two diagonal strokes per break across the bottom spine."""
    trans = ax.get_xaxis_transform()  # x in data, y in axes fraction
    for lo, hi in breaks:
        ax.plot(
            [lo, hi],
            [0.0, 0.0],
            transform=trans,
            linestyle="none",
            marker=[(-0.5, -1), (0.5, 1)],
            markersize=9,
            color="k",
            mec="k",
            mew=1.0,
            clip_on=False,
            label="_axis_break",
            zorder=5,
            scalex=False,
            scaley=False,
        )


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
    pts = _x_values(ax)
    d_lo, d_hi = (float(pts.min()), float(pts.max())) if pts.size else (0.0, 0.0)
    model = break_model(breaks, read_break_look(look, breaks)[1], d_lo, d_hi)
    lim = ax.get_xlim()
    ax.set_xscale(
        "function",
        functions=(lambda v: model_forward(v, model), lambda p: model_backward(p, model)),
    )
    axis.set_major_formatter(own_step_formatter(formatter, model))
    axis.set_major_locator(_BreakLocator(breaks, step, model))
    if isinstance(minor, int) and not isinstance(minor, bool) and 0 < minor <= 20:
        axis.set_minor_locator(_KeptMinorLocator(minor + 1, breaks))
    else:
        axis.set_minor_locator(NullLocator())
    ax.set_xlim(*lim)
    _draw_marks(ax, breaks)
    _BROKEN[axis] = (breaks, model.gaps[0])
    _MODELS[axis] = model
    return True
