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
- **Percent.** ``100 * value / total``; the cumulative percent is the running sum, ending at 100.
- **Axes.** The categories sit at x = 0..n-1 (bars ``BAR_WIDTH`` wide), the x domain is
  ``[-0.5, n - 0.5]``. The LEFT axis runs 0 to the total, so the last cumulative point lands
  on the top of the plot (Origin's own layout); the RIGHT axis runs 0 to 100.
- **Cumulative line.** It starts at (-0.5, 0) and puts the running percent of category k at
  the bar's RIGHT edge, x = k + 0.5 (Origin's layout: the line starts at 0, not at the first bar).
- **Table.** Opt-in: Count (or Sum) / Percent / Cum % per category, each cell the value rounded
  to 2 decimals with trailing zeros dropped (:func:`cell_text`).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from quantized.calc.plots2_stats import pareto_table

__all__ = ["BAR_WIDTH", "PARETO_MAX_CATEGORIES", "cell_text", "pareto_geometry", "pareto_series"]

BAR_WIDTH = 0.95  # of a category spacing (Origin's small gap), both renderers
PARETO_MAX_CATEGORIES = 100


def pareto_series(labels: Sequence[str], values: ArrayLike | None = None) -> dict[str, Any]:
    """The sorted categories with their ``values`` (counts, or sums), ``percent`` and
    ``cumulative`` percent, the ``total`` and the ``kind`` (``"count"`` or ``"sum"``).
    ``values=None`` counts the rows."""
    count = values is None
    v = np.ones(len(labels)) if values is None else np.asarray(values, dtype=float)
    names = [str(s) for s in labels]
    table = pareto_table(names, v)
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
        "percent": [100.0 * x / table.total for x in vals],
        "cumulative": [float(x) for x in table.cumulative_pct],
        "total": float(table.total),
    }


def cell_text(x: float) -> str:
    """A table cell: ``x`` to 2 decimals, trailing zeros dropped (43.30 -> 43.3, 100.00 -> 100)."""
    s = f"{x:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("", "-0") else s


def pareto_geometry(
    result: dict[str, Any], table: bool = False, value_label: str | None = None
) -> dict[str, Any]:
    """The vertices each renderer draws, from a :func:`pareto_series` result (or its JSON): the
    ``bars`` (``[x0, x1, 0, value]``), the cumulative ``line`` (percent), both domains and, with
    ``table``, the ``table`` (``rows`` names, ``columns`` = the categories, ``cells``). A summed
    table names its first row after ``value_label`` (the value column, so Origin's "Count" column
    stays "Count"), "Sum" when none is given; a counted one is always "Count"."""
    n = len(result["values"])
    half = BAR_WIDTH / 2
    geo: dict[str, Any] = {
        "x_domain": [-0.5, n - 0.5],
        "y_domain": [0.0, result["total"]],
        "y2_domain": [0.0, 100.0],
        "bars": [[k - half, k + half, 0.0, v] for k, v in enumerate(result["values"])],
        "line": [[-0.5, 0.0], *[[k + 0.5, c] for k, c in enumerate(result["cumulative"])]],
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
