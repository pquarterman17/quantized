"""A fused start-evaluation for ``InvsPoly`` (y0 + A / den): one evaluation, no LAPACK call.

Pure calc layer. The start search of ``fit_guess_origin_generic`` scores ~50,000 theta points on
pole-shaped data (#1365 halved the cost of one; this removes most of the rest). A score builds a
(n, 2) design [1, 1/den], checks it is well conditioned, solves the 2-column least squares with
``lstsq`` (one SVD) and sums the residual. At n = 60 that is ~130 us of which the arithmetic is
a few us: the rest is numpy call overhead, the SVD included. Here the same score is one closed
form: with the second column g = 1/den, the fit is A = cov(g, y) / var(g), y0 = mean(y) - A mean(g)
on mean-centred columns (as stable as a QR for two columns), and the residual is summed directly.

It is not bit-identical to ``lstsq`` (last-digit differences in the coefficients), so the
condition verdict near its threshold is still taken from the original ``_well_conditioned``, and
the models, grids, vetoes and polish are untouched: only the number crunched per point changed.
"""

from __future__ import annotations

import math
from collections.abc import Callable

import numpy as np
from numpy.typing import NDArray

from quantized.heavy_import import heavy_imports

FloatArray = NDArray[np.float64]
# theta -> (linear coefficients [y0, A], residual sum of squares), or (None, inf)
Solve = Callable[[FloatArray], tuple[FloatArray | None, float]]

_COND_MAX = 3e3
_NEAR = 0.01  # relative band around the condition threshold where the original check decides


def make_solver(
    x: FloatArray,
    y: FloatArray,
    pvec: Callable[[FloatArray], FloatArray],
    lo: FloatArray,
    hi: FloatArray,
    veto: list[bool],
    start_ok: Callable[[FloatArray, FloatArray], bool] | None,
    well_conditioned: Callable[[FloatArray], bool],
) -> Solve:
    """The fused score for a model y0 + A / den(x; xc, w, A1, A2, A3) at nonlinear theta.

    ``pvec(theta)`` is the full parameter vector (linear slots zero), ``lo``/``hi`` bound theta,
    ``veto`` is the one-element flag the generic guess clears for its pole-allowed pass.
    """
    with heavy_imports("quantized.calc.fit_models_origin_peak2"):
        import quantized.calc.fit_models_origin_peak2 as peak2  # late: den is patched

    n = x.size
    ones = np.ones(n)
    y_ok = bool(np.all(np.isfinite(y)))
    ym = float(np.mean(y))
    yc = y - ym
    root_n = math.sqrt(n)
    lo_l, hi_l = [float(v) for v in lo], [float(v) for v in hi]
    inf = math.inf
    slots = [int(i) for i in np.flatnonzero(pvec(np.arange(1.0, 6.0)))]
    if slots != [1, 2, 4, 5, 6]:  # theta must be (xc, w, A1, A2, A3) in the model's order
        raise ValueError(f"InvsPoly start layout changed: nonlinear slots {slots}")

    def solve(theta: FloatArray) -> tuple[FloatArray | None, float]:
        if not y_ok:
            return None, inf
        for t, a, b in zip(theta.tolist(), lo_l, hi_l, strict=True):
            if t < a or t > b:
                return None, inf
        if veto[0] and start_ok is not None and not start_ok(x, pvec(theta)):
            return None, inf
        t0, t1, t2, t3, t4 = theta.tolist()
        g = 1.0 / peak2._invspoly_den(x, t0, t1, t2, t3, t4)
        gg = float(g @ g)
        if not math.isfinite(gg):  # a non-finite or overflowing column
            return None, inf
        gn = math.sqrt(gg)
        if gn <= 0.0:
            return None, inf
        gs = float(g.sum())
        c = abs(gs) / (root_n * gn)
        if c >= 1.0:
            return None, inf
        est = math.sqrt((1.0 + c) / (1.0 - c))
        if 0.99 * _COND_MAX < est < 1.01 * _COND_MAX:
            if not well_conditioned(np.column_stack([ones, g])):
                return None, inf
        elif est >= _COND_MAX:
            return None, inf
        gm = gs / n
        gc = g - gm
        sgg = float(gc @ gc)
        if sgg <= 0.0:
            return None, inf
        a = float(gc @ yc) / sgg
        r = yc - a * gc
        ssr = float(r @ r)
        if not math.isfinite(ssr):
            return None, inf
        return np.array([ym - a * gm, a]), ssr

    return solve
