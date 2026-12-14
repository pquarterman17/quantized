"""Stacked and side-by-side histograms: several columns binned on shared edges.

ORIGIN_FEATURE_GAP_PLAN item 20 (statistical plot types). The counts come from
``statplots.histogram_multi`` (the bin rule runs on the pooled values), so a
stacked histogram has exactly the bins the overlaid multi-column histogram
has. The canvas painter (``Stage/statRenderHist.ts``) and the matplotlib export
(``calc.figure_hist_multi``) both draw :func:`stack_geometry`, pinned by
``tests/fixtures/wire/stat_stackhist.json``.

Series ``k`` sits on top of series ``0..k-1`` in every bin: a bar is
``[x0, x1, base, top]`` with ``base`` the running total below it. ``y_max`` is
the tallest stack. :func:`side_geometry` is the third layout (side by side).
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_bar_geometry import bar_geometry

__all__ = ["HIST_SIDE_CLUSTER", "HIST_SIDE_FILL", "side_geometry", "stack_geometry"]


def stack_geometry(result: dict[str, Any], percent: bool = False) -> dict[str, Any]:
    """The stacked bars of a ``histogram_multi`` result (or its JSON); ``percent``
    normalises each bin to 100 %."""
    edges = result["edges"]
    running = [0.0] * (len(edges) - 1)
    totals = [float(sum(s["counts"][i] for s in result["series"])) for i in range(len(running))]
    if percent:
        return _percent_geometry(result, totals)
    bars: list[list[list[float]]] = []
    for s in result["series"]:
        row = []
        for i, c in enumerate(s["counts"]):
            row.append([edges[i], edges[i + 1], running[i], running[i] + c])
            running[i] += c
        bars.append(row)
    return {"edges": edges, "bars": bars, "y_max": max(running)}


def _percent_geometry(result: dict[str, Any], totals: list[float]) -> dict[str, Any]:
    edges = result["edges"]
    below = [0.0] * len(totals)
    bars: list[list[list[float]]] = []
    for s in result["series"]:
        row = []
        for i, c in enumerate(s["counts"]):
            t = totals[i]
            row.append([edges[i], edges[i + 1], 100.0 * below[i] / t if t else 0.0,
                        100.0 * (below[i] + c) / t if t else 0.0])
            below[i] += c
        bars.append(row)
    return {"edges": edges, "bars": bars, "y_max": 100.0}


# -- side by side (clustered) --------------------------------------------------------------------
HIST_SIDE_CLUSTER = 1.0  # the bars of one bin share the whole bin ...
HIST_SIDE_FILL = 0.9  # ... and each fills 90 % of its own 1/k part (the rest is the gap)


def side_geometry(result: dict[str, Any]) -> dict[str, Any]:
    """The side-by-side bars of a ``histogram_multi`` result: in every bin the k series stand
    next to each other, each ``1/k`` of the bin wide minus a gap, all on the baseline. A bar is
    ``[x0, x1, 0, count]`` like :func:`stack_geometry`'s. The offsets are
    ``figure_bar_geometry.bar_geometry`` (the statistics bar chart's rule: its twin on the screen
    is ``lib/barGeometry.ts``) with this module's cluster and fill, taken in units of the bin;
    ``tests/fixtures/wire/stat_sidehist.json`` pins both sides."""
    edges = result["edges"]
    boxes = bar_geometry(len(result["series"]), False, (HIST_SIDE_CLUSTER, HIST_SIDE_FILL))
    bars: list[list[list[float]]] = []
    for (offset, width), s in zip(boxes, result["series"], strict=True):
        row = []
        for i, c in enumerate(s["counts"]):
            w = edges[i + 1] - edges[i]
            mid = edges[i] + w / 2 + offset * w
            row.append([mid - width * w / 2, mid + width * w / 2, 0.0, float(c)])
        bars.append(row)
    y_max = max((b[3] for row in bars for b in row), default=0.0)
    return {"edges": edges, "bars": bars, "y_max": y_max}
