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

from quantized.calc.axis_break_math import (
    break_forward,
    break_gap,
    break_ticks,
    normalize_breaks,
)

__all__ = ["VALUE_BREAK_KINDS", "breaks_apply", "value_axis", "value_position", "value_ticks"]

VALUE_BREAK_KINDS = ("sideviolin", "paired", "lollipop")


def breaks_apply(kind: str, options: dict[str, Any] | None) -> bool:
    """Whether a plot of ``kind`` with ``options`` has a numeric Y axis a break can elide."""
    if kind not in VALUE_BREAK_KINDS:
        return False
    return not (kind == "lollipop" and bool((options or {}).get("horizontal")))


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
