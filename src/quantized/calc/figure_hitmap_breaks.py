"""A broken axis' transform for the preview hit-map (``calc.figure_hitmap``).

``yscale`` / ``xscale`` read "linear" on a broken axis, but pixels are not linear in data there:
the client inverts a preview pixel through the reported map (``previewmap.pxToData``).
Pure layer: a matplotlib Axes in -> a small dict.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.axis_breaks import axis_break_info, axis_break_model

__all__ = ["x_break_fields", "y_break_fields"]


def y_break_fields(ax: Any) -> dict[str, Any]:
    """A broken Y axis' transform (``calc.axis_breaks``): its stretches and gap, and with a typed
    gap / share the knots of the piecewise map."""
    info = axis_break_info(ax.yaxis)
    if info is None:
        return {}
    breaks, gap = info
    out: dict[str, Any] = {"ybreaks": [[lo, hi] for lo, hi in breaks], "ybreak_gap": gap}
    model = axis_break_model(ax.yaxis)
    if model is not None:
        out["ybreak_knots"] = {"xs": model.xs, "ps": model.ps, "slope": model.slopes[-1]}
    return out


def x_break_fields(ax: Any) -> dict[str, Any]:
    """A broken X axis' map (``calc.axis_x_breaks``) as knots."""
    model = axis_break_model(ax.xaxis)
    if model is None:
        return {}
    return {"xbreak_knots": {"xs": model.xs, "ps": model.ps, "slope": model.slopes[-1]}}
