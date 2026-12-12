"""Pareto chart of the Stat Stage: categories sorted by size, bars of a count (or a summed
value) and a cumulative-percent line on a right axis.

Pure numpy. The canvas painter (``frontend/src/lib/statPareto.ts``) and the matplotlib export
(``calc.figure_pareto``) both draw :func:`pareto_geometry`, pinned by
``tests/fixtures/wire/stat_pareto.json``. The per-category sums reuse
:func:`quantized.calc.plots2_stats.pareto_table` (the Plots2 Pareto's own numbers).

Conventions, each stated once here:

- **Source.** One category label per row, and optionally one value per row. Without values every
  row counts 1; with values the bar is the SUM of a category's finite values (a negative value
  is refused: a Pareto chart is of counts and costs). A row whose value is not finite is skipped.
- **Order.** Descending by bar; ties keep the order the categories first appear in the rows.
- **Percent.** ``value / total * 100`` (divided first: ``100 * value`` overflows near the
  float limit); the cumulative percent is the running sum, ending at 100.
- **Axes.** The categories sit at x = 0..n-1 (bars ``BAR_WIDTH`` wide), the x domain is
  ``[-0.5, n - 0.5]``. The LEFT axis runs 0 to the total, so the last cumulative point lands
  on the top of the plot (Origin's own layout); the RIGHT axis runs 0 to 100.
- **Cumulative line.** It starts at (-0.5, 0) and puts the running percent of category k at
  the bar's RIGHT edge, x = k + 0.5 (Origin's layout: the line starts at 0, not at the first bar).
- **Cut-off reference** (opt-in, ``cutoff`` percent, 0 < p < 100). Origin's own reference, read
  off its Pareto picture: a dashed horizontal line at the cut-off from the RIGHT axis to the
  cumulative line, and a dashed vertical line from that point down to the category axis. The point
  is where the drawn line (the polyline above, from (-0.5, 0)) FIRST reaches ``p``: linear
  interpolation inside the segment that ends at the first category whose cumulative percent is
  >= ``p`` (:func:`cutoff_crossing`).
- **Opt-in layout of Origin's older ParetoBin page** (F-920; each off by default, so a plain Pareto
  is unchanged): ``keep_order`` leaves the categories in the order they first appear (the sort is
  skipped; "Other" stays last); ``centred`` puts the cumulative line on the bar centres, x = k, from
  the first bar (no leading point at 0); ``right_max`` is the top of the right axis (>= 100, the
  ticks stay 0 to 100). The LEFT axis range is the page's typed range, not an option of its own.
- **Table.** Opt-in: Count (or Sum) / Percent / Cum % per category, each cell the value rounded
  to 2 decimals with trailing zeros dropped (:func:`cell_text`).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from quantized.calc.plots2_stats import pareto_table

__all__ = [
    "BAR_WIDTH",
    "PARETO_MAX_CATEGORIES",
    "cell_text",
    "cutoff_crossing",
    "pareto_geometry",
    "pareto_series",
]

BAR_WIDTH = 0.95  # of a category spacing (Origin's small gap), both renderers
PARETO_MAX_CATEGORIES = 100


def pareto_series(
    labels: Sequence[str], values: ArrayLike | None = None, keep_order: bool = False
) -> dict[str, Any]:
    """The sorted categories (``keep_order``: in first-seen order) with their ``values`` (counts,
    or sums), ``percent`` and ``cumulative`` percent, the ``total`` and the ``kind`` (``"count"``
    or ``"sum"``). ``values=None`` counts the rows."""
    count = values is None
    v = np.ones(len(labels)) if values is None else np.asarray(values, dtype=float)
    names = [str(s) for s in labels]
    table = pareto_table(names, v, keep_order)
    if len(table.labels) > PARETO_MAX_CATEGORIES:
        raise ValueError(
            f"{len(table.labels)} categories exceed the Pareto limit of {PARETO_MAX_CATEGORIES}; "
            "pick a column with fewer distinct categories"
        )
    vals = [float(x) for x in table.values]
    return {
        "kind": "count" if count else "sum",
        "labels": list(table.labels),
        "values": vals,
        "percent": [x / table.total * 100.0 for x in vals],
        "cumulative": [float(x) for x in table.cumulative_pct],
        "total": float(table.total),
    }


def cell_text(x: float) -> str:
    """A table cell: ``x`` to 2 decimals, trailing zeros dropped (43.30 -> 43.3, 100.00 -> 100)."""
    s = f"{x:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("", "-0") else s


def cutoff_crossing(
    cumulative: Sequence[float], percent: float, centred: bool = False
) -> tuple[int, float]:
    """``(k, x)``: the first category ``k`` whose cumulative percent reaches ``percent`` and the x
    where the drawn line (from (-0.5, 0), category j at x = j + 0.5; ``centred``: category j at
    x = j, the first point already at the first bar, so a cut-off below it sits at x = 0) first
    reaches it. Refuses a cut-off outside the open interval (0, 100)."""
    p = float(percent)
    if not (np.isfinite(p) and 0.0 < p < 100.0):
        raise ValueError("the cut-off must be a percent above 0 and below 100")
    # a running sum can end a hair under 100 and land a hair under a printed value like 43.3
    k = next((i for i, c in enumerate(cumulative) if c >= p - 1e-9), len(cumulative) - 1)
    if centred:
        if k == 0:
            return 0, 0.0
        x0, y0, x1, y1 = k - 1.0, float(cumulative[k - 1]), float(k), float(cumulative[k])
    else:
        x0, y0 = (-0.5, 0.0) if k == 0 else (k - 0.5, float(cumulative[k - 1]))
        x1, y1 = k + 0.5, float(cumulative[k])
    t = 1.0 if y1 <= y0 else min(1.0, max(0.0, (p - y0) / (y1 - y0)))
    return k, x0 + t * (x1 - x0)


def pareto_geometry(
    result: dict[str, Any],
    table: bool = False,
    value_label: str | None = None,
    cutoff: float | None = None,
    centred: bool = False,
    right_max: float = 100.0,
) -> dict[str, Any]:
    """The vertices each renderer draws, from a :func:`pareto_series` result (or its JSON): the
    ``bars`` (``[x0, x1, 0, value]``), the cumulative ``line`` (percent), both domains and, with
    ``table``, the ``table`` (``rows`` names, ``columns`` = the categories, ``cells``). A summed
    table names its first row after ``value_label`` (the value column, so Origin's "Count" column
    stays "Count"), "Sum" when none is given; a counted one is always "Count". With ``cutoff`` the
    ``cutoff`` entry holds the percent, the crossing's category index ``k`` and x, and the two
    dashed segments (``horizontal`` to the right axis, ``vertical`` down to the axis).
    ``centred`` and ``right_max``: the module docstring's opt-in layout."""
    n = len(result["values"])
    half = BAR_WIDTH / 2
    geo: dict[str, Any] = {
        "x_domain": [-0.5, n - 0.5],
        "y_domain": [0.0, result["total"]],
        "y2_domain": [0.0, float(right_max)],
        "bars": [[k - half, k + half, 0.0, v] for k, v in enumerate(result["values"])],
        "line": (
            [[float(k), c] for k, c in enumerate(result["cumulative"])]
            if centred
            else [[-0.5, 0.0], *[[k + 0.5, c] for k, c in enumerate(result["cumulative"])]]
        ),
    }
    if cutoff is not None:
        k, x = cutoff_crossing(result["cumulative"], cutoff, centred)
        p = float(cutoff)
        geo["cutoff"] = {
            "percent": p, "k": k, "x": x,
            "horizontal": [[x, p], [n - 0.5, p]], "vertical": [[x, p], [x, 0.0]],
        }
    if table:
        first = "Count" if result["kind"] == "count" else (value_label or "Sum")
        geo["table"] = {
            "rows": [first, "Percent", "Cum %"],
            "columns": list(result["labels"]),
            "cells": [
                [cell_text(x) for x in result[key]] for key in ("values", "percent", "cumulative")
            ],
        }
    return geo
