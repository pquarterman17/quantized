"""The step shapes of a series (Graph Builder "step" mark, an Origin step connect): the per-series
``step`` ("pre" / "post" / "mid") maps onto matplotlib's ``Line2D.drawstyle`` vocabulary.

``pre`` and ``post`` are matplotlib's own. ``mid`` is :data:`MID_RUNS`, a drawstyle registered here:
matplotlib's ``steps-mid`` puts the jump of two rows at the midpoint of their x, and a row with no x
(or no y) has no midpoint, so the run before it ended at its last midpoint, half a step short of its
last point. That is exactly what a series does in a sheet whose columns are longer than the data:
the falcon ``fig_data`` lines stopped at 22.5 and the last marker at 23 stood alone, while the
screen (``lib/uplotPaths.ts`` STEPPED_MID_PATHS) draws each run to its last point.
The shapes are pinned against the screen by ``tests/fixtures/wire/step_runs.json``.

A run is a maximal stretch of rows with a finite x and y. The midpoint is in data coordinates, as
matplotlib's, so on a log x axis the jump is at the arithmetic mean of the two x on screen and in
the export alike.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.figure_connect import CONNECT_KINDS
from quantized.heavy_import import heavy_imports

MID_RUNS = "steps-mid-runs"
DRAWSTYLE = {"pre": "steps-pre", "post": "steps-post", "mid": MID_RUNS}


def steps_mid_runs(x: ArrayLike, y: ArrayLike) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """``matplotlib.cbook.pts_to_midstep`` that keeps a run's first and last half step: every row is
    a horizontal piece from its left boundary to its right one, a boundary being the midpoint with a
    neighbouring row of the same run and the row's own x at the run's end. A row with no x or y
    gives NaN vertices, which break the line."""
    xs = np.asarray(x, dtype=float)
    ys = np.asarray(y, dtype=float)
    n = len(xs)
    left = xs.copy()
    right = xs.copy()
    ok = np.isfinite(xs) & np.isfinite(ys)
    if n > 1:
        joined = ok[:-1] & ok[1:]
        mid = (xs[:-1] + xs[1:]) / 2
        right[:-1] = np.where(joined, mid, xs[:-1])
        left[1:] = np.where(joined, mid, xs[1:])
    out_x = np.empty(2 * n)
    out_x[0::2] = left
    out_x[1::2] = right
    out_y = np.repeat(ys, 2)
    bad = np.repeat(~ok, 2)
    out_x[bad] = np.nan
    out_y[bad] = np.nan
    return out_x, out_y


def register_mid_runs() -> str:
    """Make :data:`MID_RUNS` a drawstyle matplotlib accepts (once per process). Returns its name."""
    with heavy_imports("matplotlib.cbook", "matplotlib.lines"):
        from matplotlib.cbook import STEP_LOOKUP_MAP
        from matplotlib.lines import Line2D
    if MID_RUNS not in STEP_LOOKUP_MAP:
        STEP_LOOKUP_MAP[MID_RUNS] = steps_mid_runs
        Line2D.drawStyles[MID_RUNS] = "_draw_steps_mid_runs"
    return MID_RUNS


def drawstyle(step: Any) -> str | None:
    """matplotlib's drawstyle for a style's ``step`` ("pre" / "post" / "mid"), else None."""
    if step not in DRAWSTYLE:
        return None
    if step == "mid":
        register_mid_runs()
    return DRAWSTYLE[step]


def fill_kwargs(spec: Any) -> dict[str, str]:
    """``fill_between`` keywords for a fill UNDER a step line, so the fill follows the steps as the
    screen's does (uPlot fills under its stepped paths, and ``STEPPED_MID_PATHS`` under the centred
    one). A connect (spline, monotone, ...) replaces the step shape: its fill is not stepped."""
    step = spec.get("step") if spec and spec.get("connect") not in CONNECT_KINDS else None
    return {"step": step} if step in DRAWSTYLE else {}
