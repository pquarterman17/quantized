"""Value-axis breaks of the half / split violin, paired and (vertical) lollipop plots.

The Axis dialog's Y "Break" rows elide a stretch of the plot's Y axis (``calc.axis_breaks``,
``frontend/src/lib/axisBreaks.ts``). The statistics plots read the same rows: the value axis of
a half / split violin, a paired plot and a vertical lollipop is their Y axis, so it breaks the
same way, as ONE broken linear axis (one frame, one legend). This module is the pure half both
sides share:

* :func:`breaks_apply` is THE predicate. The screen stamps the breaks on a draw only where it
  holds, and the export request validator and the renderer refuse the rest through the same
  function (a horizontal lollipop's Y axis holds category names, a histogram's holds counts).
* :func:`value_axis` sizes the gap from the plot's own final domain (its padded value range),
  as ``statBreaks.ts`` does, so a point and a tick sit at the same fraction of the axis on the
  canvas and in the matplotlib figure; ``tests/fixtures/wire/stat_value_breaks.json`` pins them.

Pure: numpy only (via ``calc.axis_break_math``, never matplotlib: the export
routes import this at startup).
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

from quantized.calc.axis_break_cut import cut_note
from quantized.calc.axis_break_math import (
    break_forward,
    break_gap,
    break_ticks,
    normalize_breaks,
)

__all__ = [
    "VALUE_BREAK_KINDS",
    "breaks_apply",
    "x_break_refusal",
    "geometry_cut_note",
    "geometry_values",
    "value_axis",
    "value_position",
    "value_ticks",
]

VALUE_BREAK_KINDS = ("sideviolin", "paired", "lollipop", "histogram")


def breaks_apply(kind: str, options: dict[str, Any] | None) -> bool:
    """Whether a plot of ``kind`` with ``options`` has a numeric Y axis a break can elide: a
    vertical lollipop, a half / split violin, a paired plot, and a histogram of counts
    (``options["series"]`` columns; ``options["fit"]``: a distribution fit, which turns the Y axis
    into a density). A lone histogram with no fit breaks its count axis like a split one."""
    if kind not in VALUE_BREAK_KINDS:
        return False
    o = options or {}
    if kind == "histogram":
        n = int(o.get("series", 0))
        return n > 1 or (n == 1 and not o.get("fit"))
    return not (kind == "lollipop" and bool(o.get("horizontal")))


_NUMERIC_X = ("histogram", "cdf", "qq", "probability", "marginal", "ridgeline")


def x_break_refusal(kind: str) -> str:
    """WHY a saved X-axis break is never drawn on a statistics plot (the Axis dialog's X rows).

    The X rows break the line plot's X axis as separate frames (panels). A statistics plot has one
    frame: a category axis (groups, slots) has no numeric stretch to elide, and a numeric X (bins,
    quantiles, a marginal's or ridgeline's samples) is binned or smoothed across the whole range, so
    a cut would draw a bar or a curve over the seam. The same reason is the controls' note and the
    export's 422 detail (``tests/fixtures/wire/stat_x_breaks.json`` pins both); the TS twin is
    ``xBreakRefusal`` in ``lib/statBreaks.ts``."""
    if kind in _NUMERIC_X:
        return (
            "The x-axis break stays saved but is not drawn on this plot: its X axis is binned or "
            "smoothed across the whole range, so a cut would draw over the seam."
        )
    return (
        "The x-axis break stays saved but is not drawn on this plot: its X axis names groups, "
        "which have no numeric stretch to elide."
    )


def value_axis(raw: Any, domain: Sequence[float]) -> dict[str, Any] | None:
    """The broken axis over ``domain`` (the plot's final Y domain), or None for no valid break
    or a degenerate domain. ``lo`` / ``hi`` are the forward positions of the domain's ends."""
    breaks = normalize_breaks(raw)
    d0, d1 = float(domain[0]), float(domain[1])
    if not breaks or not (math.isfinite(d0) and math.isfinite(d1) and d1 > d0):
        return None
    gap = break_gap(breaks, d0, d1)
    lo = float(break_forward(d0, breaks, gap))
    hi = float(break_forward(d1, breaks, gap))
    if not hi > lo:
        return None
    return {"breaks": [list(b) for b in breaks], "gap": gap, "domain": [d0, d1], "lo": lo, "hi": hi}


def value_position(axis: dict[str, Any], v: float) -> float:
    """``v``'s position along the broken axis, as a fraction of it (0 at the domain's low end)."""
    pos = float(break_forward(v, [tuple(b) for b in axis["breaks"]], axis["gap"]))
    return float((pos - axis["lo"]) / (axis["hi"] - axis["lo"]))


def value_ticks(axis: dict[str, Any]) -> list[float]:
    """The major ticks of the broken axis: never inside a break nor on its edge."""
    return break_ticks(axis["domain"][0], axis["domain"][1], [tuple(b) for b in axis["breaks"]])


def geometry_values(kind: str, geo: dict[str, Any]) -> list[float]:
    """The value-axis (Y) coordinate of every drawn point of a half / split violin, paired or
    vertical lollipop geometry: the violins' mean marker, inner marks and rain points; the paired
    points, means and CI ends; the lollipop dots and whisker ends. Outlines, stems (they start at
    zero) and caps (they repeat a whisker end) are shapes, not values. Mirror of
    ``geometryValues`` in ``statBreaks.ts``."""
    out: list[float] = []
    if kind == "sideviolin":
        for v in geo["violins"]:
            out += [float(m["y"]) for m in v.get("marks", [])]
            out += [float(p[1]) for p in v.get("rain", [])]
            if "mean" in v:
                out.append(float(v["mean"]["y"]))
    elif kind == "paired":
        out += [float(p[1]) for p in geo["before"]] + [float(p[1]) for p in geo["after"]]
        for m in geo["means"]:
            out += [float(m["mean"]), float(m["lo"]), float(m["hi"])]
    elif kind == "lollipop":
        out += [float(p[1]) for p in geo["dots"]]
        out += [float(p[1]) for seg in geo.get("whiskers", []) for p in seg]
    return out


def geometry_cut_note(kind: str, geo: dict[str, Any], raw_breaks: Any) -> str | None:
    """The note for the values of ``geo`` that fall inside an elided stretch, or None."""
    return cut_note(geometry_values(kind, geo), raw_breaks) if raw_breaks else None
