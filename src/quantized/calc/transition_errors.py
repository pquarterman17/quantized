"""Uncertainty of a transition temperature: noise, smoothing window and point spacing.

Pure calc layer. The stated error of every temperature is the quadrature sum of

* the scatter of the result when noise of the measured size is added again to the
  smoothed curve (a parametric bootstrap, ``BOOTSTRAP`` draws, robust scatter);
* how far the result moves when the smoothing window is narrowed by 30 % or widened by
  40 %, so the window cannot move Tc by more than the error quoted (the SAME feature is
  searched for each time: another feature appearing at a wider window is not a shift of this Tc);
* for the two-tangent and superconducting methods, how far it moves when the stretches the
  straight lines are fitted to are moved nearer or farther (x0.6, x1.6);
* the sampling: a feature can be placed no better than the point spacing / sqrt(12);

plus, added linearly because it is a shift in one direction, the smoothing bias measured on
the curve itself (the move of the result when the window is doubled, see ``_smoothing_bias``).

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
#: The bias of a smoothed cusp grows more slowly than the window (about its 0.6 power), so
#: the move from h to 2h understates the bias at h (by 1.9 if the power is exact). 1.5 brings the
#: 1-sigma coverage of the simulated cusps to about 68 % without bloating the other methods.
_BIAS_SCALE = 1.5


def _values(p: Point) -> dict[str, float]:
    return {"t": p.t, **p.extras}


def _smoothing_bias(an: Analyzer, method: str, point: Point, h_deriv: float) -> dict[str, float]:
    """How far smoothing itself moves each result, measured on this curve.

    The method is run again with twice the window. Smoothing a cusp, a step or a peak moves the
    result in proportion to the window (the bias at ``2h`` is twice that at ``h``), so the move
    from ``h`` to ``2h`` equals the bias the result already carries.
    """
    wide = an.locate(method, an.m, 2.0 * h_deriv, near=point)
    if isinstance(wide, Fail):
        return {}
    a, b = _values(point), _values(wide)
    out = {}
    for k in a:
        if np.isfinite(a[k]) and np.isfinite(b[k]):
            out[k] = _BIAS_SCALE * abs(b[k] - a[k])
    return out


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
        r = an.locate(method, an.m, h_deriv * f, near=point)
        if isinstance(r, Fail):
            continue
        for k, v in _values(r).items():
            if np.isfinite(v):
                shift[k] = max(shift[k], abs(v - nominal[k]))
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
    bias = _smoothing_bias(an, method, point, h_deriv)
    near = np.abs(an.t - point.t) <= max(point.fwhm, 3.0 * an.spacing)
    local = float(np.median(np.diff(an.t[near]))) if near.sum() > 2 else an.spacing
    samp = local / np.sqrt(12.0)
    err = {}
    for k in nominal:
        s = samp * (np.sqrt(2.0) if k == "width" else 1.0)
        # the bias is a shift in one direction: added to the random parts, not in quadrature
        err[k] = float(np.sqrt(stat[k] ** 2 + shift[k] ** 2 + s**2)) + bias.get(k, 0.0)
    return err, share, max(shift.values())
