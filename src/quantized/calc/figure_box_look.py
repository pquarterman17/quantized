"""Draws the boxes that carry a look into an exported box plot (plan item 53).

The export twin of ``frontend/src/components/Stage/statBoxLookPaint.ts``: both read ONE wire
object per group (``frontend/src/lib/boxLook.ts``'s ``BoxLookWire``: every colour a hex, every
width in points, the box width in slot units) and the glyph of :mod:`figure_box_glyph`. A group
with a look has its ``boxplot`` artists removed and drawn again here; a group with none is left
exactly as ``boxplot`` drew it, so a plot nobody touched is byte-identical.

The symbols (outliers, mean, median, percentiles) take the app's marker shapes. One screen px is
one point here, as for every width in the app. Pure layer: no fastapi/pydantic imports."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from matplotlib.colors import to_rgba

from quantized.calc.box_rule import percentile
from quantized.calc.figure_box_glyph import box_glyph
from quantized.calc.figure_page_scale import ORIGIN_SIZED_ATTR
from quantized.calc.figure_symbol_kinds import KIND_OUTLINE, apply_symbol_kind, asterisk_path
from quantized.calc.statplots import deterministic_jitter

__all__ = [
    "apply_box_looks",
    "draw_mark",
    "is_extreme",
    "percentile_value",
    "point_x",
    "scatter_looked",
]

EXTREME_IQR = 3.0  # an outlier beyond this many IQRs from the box is Origin's "extreme" (F-1012)

_MARKERS = {
    "circle": "o",
    "square": "s",
    "triangle": "^",
    "downtriangle": "v",
    "diamond": "D",
    "plus": "+",
    "cross": "x",
}
_Z = 2.0  # boxplot's own line zorder


def _stroke(
    ax: Any,
    lines: Sequence[Sequence[tuple[float, float]]],
    colour: str,
    width: float,
    dash: Sequence[float] | None = None,
    origin: bool = False,
) -> None:
    # absolute points: matplotlib scales a dash tuple by the line width
    style: Any = (0, tuple(d / width for d in dash)) if dash else "-"
    for line in lines:
        xs, ys = zip(*line, strict=True)
        (drawn,) = ax.plot(
            xs,
            ys,
            color=colour,
            linewidth=width,
            linestyle=style,
            zorder=_Z,
            solid_capstyle="butt",
            dash_capstyle="butt",
            solid_joinstyle="miter",
            dash_joinstyle="miter",
            scalex=False,
            scaley=False,
        )
        if origin:
            setattr(drawn, ORIGIN_SIZED_ATTR, True)


def draw_mark(
    ax: Any,
    mark: Mapping[str, Any],
    x: Any,
    y: Any,
    alpha: float | None = None,
) -> None:
    """The symbol of ``mark["size"]`` points at (x, y) (one place or many): the fill (``None`` =
    open) and a 1 pt edge, as the canvas draws it; ``alpha`` fades the whole symbol."""
    shape = str(mark["shape"])
    if alpha is None and mark.get("opacity") is not None:
        alpha = float(mark["opacity"])  # Origin's outlier / extreme transparency (F-1160)
    marker: Any = _MARKERS.get(shape, "o")
    if shape == "star":
        marker = asterisk_path()
    fill = mark.get("fill")
    (line,) = ax.plot(
        np.atleast_1d(x),
        np.atleast_1d(y),
        alpha=alpha,
        linestyle="none",
        marker=marker,
        markersize=float(mark["size"]),
        markerfacecolor=fill if fill else "none",
        markeredgecolor=mark["edge"],
        markeredgewidth=1.0,
        zorder=_Z + 1,
        scalex=False,
        scaley=False,
    )
    if shape in KIND_OUTLINE:
        apply_symbol_kind(line, {"marker_kind": shape})
    if mark.get("origin_pt"):
        setattr(line, ORIGIN_SIZED_ATTR, True)  # already times the page scale (F-887)


def is_extreme(q1: float, q3: float, value: float) -> bool:
    """True when ``value`` lies beyond ``EXTREME_IQR`` x IQR of the box ``[q1, q3]``: the twin of
    ``lib/boxExtreme.isExtremeOutlier`` (specimens ``box_fence``, F-1012)."""
    iqr = q3 - q1
    return value > q3 + EXTREME_IQR * iqr or value < q1 - EXTREME_IQR * iqr


def percentile_value(values: np.ndarray, p: float | str, quantile: str = "linear") -> float:
    """The value of a percentile symbol: ``min``, ``max`` or the ``p``-th percent point."""
    if values.size == 0:
        return float("nan")
    if p == "min":
        return float(values.min())
    if p == "max":
        return float(values.max())
    return percentile(values, float(p), quantile)


def apply_box_looks(
    ax: Any,
    parts: Mapping[str, list[Any]],
    looks: Sequence[Mapping[str, Any] | None],
    groups: Sequence[np.ndarray],
    stats: Sequence[Mapping[str, Any]],
    ticks: Sequence[float],
    quantile: str = "linear",
) -> None:
    """Replace the ``boxplot`` glyph of every group that has a look by the look's glyph and marks.
    ``looks``, ``groups``, ``stats`` (``statplots.box_stats``) and ``ticks`` are parallel."""
    if len(looks) != len(groups):
        raise ValueError("box_looks must have one entry per plotted group")
    fliers = parts.get("fliers", [])
    for i, look in enumerate(looks):
        if look is None:
            continue
        for art in (
            parts["boxes"][i],
            *parts["whiskers"][2 * i : 2 * i + 2],
            *parts["caps"][2 * i : 2 * i + 2],
            parts["medians"][i],
        ):
            art.remove()
        if i < len(fliers):
            fliers[i].remove()
        cx, s = float(ticks[i]), stats[i]
        g = box_glyph(s, cx, float(look["width"]) / 2.0, str(look["style"]), float(look["cap"]))
        dash = look.get("whisker_dash")
        sized = set(look.get("origin_sized") or ())  # only after the page scale ran (F-887)
        wk, ed = "whisker_width" in sized, "edge_width" in sized
        _stroke(ax, g["whiskers"], look["whisker"], float(look["whisker_width"]), dash, wk)
        cap_w = look.get("cap_width") or look["whisker_width"]  # caps follow the whisker unless set
        cap_sized = "cap_width" in sized if look.get("cap_width") else wk
        _stroke(ax, g["caps"], look["whisker"], float(cap_w), None, cap_sized)
        if g["body"] is not None:
            xs, ys = zip(*g["body"], strict=True)
            (body,) = ax.fill(
                xs,
                ys,
                facecolor=to_rgba(look["fill"], float(look["fill_alpha"])),
                edgecolor=look["edge"],
                linewidth=float(look["edge_width"]),
                joinstyle="miter",
                zorder=_Z,
            )
            if ed:
                setattr(body, ORIGIN_SIZED_ATTR, True)
        _stroke(ax, g["ibeam"], look["edge"], float(look["edge_width"]), None, ed)
        if g["median"]:
            _stroke(
                ax, [g["median"]], look["median"], float(look["median_width"]), None,
                "median_width" in sized,
            )  # fmt: skip
        if look.get("outliers"):
            extreme = look.get("extreme")  # Origin's Extreme node: outliers past 3 IQR (F-1012)
            for f in s["fliers"]:
                past = is_extreme(float(s["q1"]), float(s["q3"]), float(f))
                draw_mark(ax, extreme if extreme and past else look["outliers"], cx, float(f))
        if look.get("mean") and np.isfinite(s["mean"]):
            draw_mark(ax, look["mean"], cx, float(s["mean"]))
        if look.get("median_mark"):
            draw_mark(ax, look["median_mark"], cx, float(s["median"]))
        for p in look.get("percentiles") or []:
            v = percentile_value(np.asarray(groups[i], dtype=float), p["p"], quantile)
            if np.isfinite(v):
                draw_mark(ax, p, cx, v)


def point_x(where: str, unit: float, tick: float, hw: float, jitter: float) -> float:
    """The x of a raw point: over the box the jitter spreads across it; beside it the points stand
    a column 1.5 half widths out, spread over 0.35 half widths. The twin of ``pointOffset``."""
    if where == "over":
        return tick + unit * hw * jitter
    return tick + (-1.0 if where == "left" else 1.0) * 1.5 * hw + unit * 0.35 * hw * jitter


def scatter_looked(
    ax: Any,
    values: np.ndarray,
    rows: Sequence[int],
    label: str,
    tick: float,
    hw: float,
    pts: Mapping[str, Any],
) -> None:
    """The raw points of one looked box with the look's own symbol, size, colour and opacity."""
    xs = [
        point_x(str(pts["where"]), deterministic_jitter(i, label), tick, hw, float(pts["jitter"]))
        for i in rows
    ]
    mark = {"shape": pts["shape"], "size": pts["size"], "fill": pts["fill"], "edge": pts["edge"]}
    draw_mark(ax, mark, xs, np.asarray(values, dtype=float), alpha=float(pts["opacity"]))
