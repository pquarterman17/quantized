"""Uncertainty of a transition temperature: noise, smoothing window and point spacing.

Pure calc layer. The stated error of every temperature is the quadrature sum of

* the scatter of the result when noise of the measured size is added again to the
  smoothed curve (a parametric bootstrap, ``BOOTSTRAP`` draws, robust scatter);
* how far the result moves when the smoothing window is narrowed by 30 % (scaled up to a
  window of zero width, since smoothing a cusp or a step biases it in proportion to the
  window) or widened by 40 %, so the window cannot move Tc by more than the error quoted;
* for the two-tangent and superconducting methods, how far it moves when the stretches the
  straight lines are fitted to are moved nearer or farther (x0.6, x1.6);
* for the peak of the susceptibility, an allowance of 0.1 x the window for the shift smoothing
  gives an asymmetric peak;
* the sampling: a feature can be placed no better than the point spacing / sqrt(12).

It is not an error against the *definition* of Tc: another method, or a field that
rounds the transition, moves the number by more than any of these.
"""

from __future__ import annotations

import numpy as np

from quantized.calc.transition_methods import Analyzer, Fail, Point

__all__ = ["BOOTSTRAP", "MIN_STABLE", "uncertainty"]

BOOTSTRAP = 80
#: Fewer than this share of the noisy copies finding the feature again means it is not reproducible.
MIN_STABLE = 0.7
_WINDOW_FACTORS = (0.7, 1.4)
_BASELINE_SCALES = (0.6, 1.6)
#: Smoothing pulls the maximum of an asymmetric peak (a cusp) toward its gentle side by about
#: this share of the window (simulated cusps, 0.1 to 5 K spacing). The narrower-window check
#: cannot see it: the peak is no longer clear in a narrower window.
_PEAK_BIAS = 0.1


def _values(p: Point) -> dict[str, float]:
    return {"t": p.t, **p.extras}


def uncertainty(
    an: Analyzer,
    method: str,
    point: Point,
    h_value: float,
    h_deriv: float,
    rng: np.random.Generator,
) -> tuple[dict[str, float], float, float]:
    """(error per quantity, share of bootstrap draws that found the feature, window sensitivity in K)."""  # noqa: E501
    ops_v, _ = an.operators(h_value)
    yhat = np.interp(an.t, ops_v.grid, ops_v.value @ an.m)
    draws: dict[str, list[float]] = {k: [] for k in _values(point)}
    found = 0
    for _ in range(BOOTSTRAP):
        yb = yhat + an.sigma * rng.standard_normal(an.t.size)
        r = an.locate(method, yb, h_deriv, near=point)
        if isinstance(r, Fail):
            continue
        found += 1
        for k, v in _values(r).items():
            draws[k].append(v)
    share = found / BOOTSTRAP
    nominal = _values(point)
    stat = {}
    for k, vals in draws.items():
        a = np.asarray(vals)
        a = a[np.isfinite(a)]
        stat[k] = (
            float(1.4826 * np.median(np.abs(a - np.median(a)))) if a.size >= 10 else float("nan")
        )
    shift = {k: 0.0 for k in nominal}
    for f in _WINDOW_FACTORS:
        r = an.locate(method, an.m, h_deriv * f)
        if isinstance(r, Fail):
            continue
        # a narrower window gets part of the way to the unsmoothed answer: scale it to the whole way
        reach = 1.0 / (1.0 - f) if f < 1.0 else 1.0
        for k, v in _values(r).items():
            if np.isfinite(v):
                shift[k] = max(shift[k], abs(v - nominal[k]) * reach)
    if method in ("two_tangent", "sc_step"):
        # where the straight lines are fitted is a choice too: move it, see how far the result goes
        for scale in _BASELINE_SCALES:
            an.baseline_scale = scale
            r = an.locate(method, an.m, h_deriv)
            an.baseline_scale = 1.0
            if isinstance(r, Point):
                for k, v in _values(r).items():
                    if np.isfinite(v):
                        shift[k] = max(shift[k], abs(v - nominal[k]))
    near = np.abs(an.t - point.t) <= max(point.fwhm, 3.0 * an.spacing)
    local = float(np.median(np.diff(an.t[near]))) if near.sum() > 2 else an.spacing
    samp = local / np.sqrt(12.0)
    err = {}
    for k in nominal:
        s = samp * (np.sqrt(2.0) if k == "width" else 1.0)
        peak = _PEAK_BIAS * h_deriv if method == "chi_peak" else 0.0
        err[k] = float(np.sqrt(stat[k] ** 2 + shift[k] ** 2 + s**2 + peak**2))
    return err, share, max(shift.values())
