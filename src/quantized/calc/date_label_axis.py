"""The export's side of readable date labels: measure the real text, then ask ``date_label_fit``.

``_AxisTickFormatter`` (``figure_ticks``) writes each label alone; whether two neighbours
touch is only known with all the ticks, the axis length and the font. This reads those from
the matplotlib axis the formatter sits on (without drawing anything: the text extent comes from
``TextToPath``, the transform from the axes box and the view limits) and returns the labels of every
tick at once, cached for the draw that asked.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

from matplotlib import rcParams
from matplotlib.font_manager import FontProperties
from matplotlib.textpath import TextToPath

from quantized.calc.date_label_fit import fit_date_labels

__all__ = ["fitted_labels"]

_PATH = TextToPath()


def _font_points(axis: Any, vertical: bool) -> float:
    size = getattr(axis, "_major_tick_kw", {}).get("labelsize")
    default = rcParams["ytick.labelsize"] if vertical else rcParams["xtick.labelsize"]
    return float(FontProperties(size=size if size is not None else default).get_size_in_points())


def fitted_labels(
    axis: Any, locs: Sequence[float], full: Sequence[str], *, auto: bool, mode: str = "datetime"
) -> dict[float, str] | None:
    """``{tick: label}`` for every tick of ``locs`` (blank where the text was dropped), or None when
    the axis cannot be measured (a detached placeholder axis, an empty view)."""
    axes = getattr(axis, "axes", None)
    if axes is None or not hasattr(axis, "get_view_interval"):
        return None
    vertical = axis is getattr(axes, "yaxis", None)
    try:
        lo, hi = (float(v) for v in axis.get_view_interval())
        box = axes.bbox
        length = float(box.height if vertical else box.width)
        dpi = float(axes.figure.dpi)
        edge = float(box.y0 if vertical else box.x0)  # the figure's edges along the axis
        end = axes.figure.bbox.height if vertical else axes.figure.bbox.width
        room = (-edge, float(end) - edge)
    except (AttributeError, TypeError, ValueError):
        return None
    if not (math.isfinite(lo) and math.isfinite(hi) and hi != lo and length > 0):
        return None
    points = _font_points(axis, vertical)
    prop = FontProperties(size=points)
    px = dpi / 72.0

    def width(text: str) -> float:
        return (
            float(_PATH.get_text_width_height_descent(text, prop, False)[0]) * px if text else 0.0
        )

    a, b = min(lo, hi), max(lo, hi)
    char = width("0")
    size = (lambda _t: points * px * 1.15) if vertical else width
    got = fit_date_labels(
        list(locs),
        [x if x and a <= t <= b else None for t, x in zip(locs, full, strict=True)],  # in view only
        auto,
        size,
        lambda t: (t - lo) / (hi - lo) * length,
        char,
        mode,
        room,
    )
    return {float(t): g or "" for t, g in zip(locs, got, strict=True)}
