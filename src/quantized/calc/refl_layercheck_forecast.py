r"""What data would settle a layer the present data cannot decide, where that is cheap to say.

Pure calc layer. For a layer with a free thickness the question "how well is it measured" has a
one-line linear answer, the thickness over its standard error (``calc.refl_grad``'s exact Jacobian
gives the Fisher information). The forecast extends every curve to a higher Q (1.5 times its
largest), puts the model's own values there with the errors the data themselves show (a relative
error from the lower part of the curve and a floor from the upper part, so a curve already limited
by its background gains nothing, honestly), and says what the layer's thickness would be known to.
Nothing is said unless the extension would at least make the layer measurable (thickness over error
above 3) and clearly better than now; a lower background is not forecast (what it would do depends
on the instrument).
"""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity
from quantized.calc.refl_grad_request import gradient_objective

__all__ = ["forecast_higher_q"]

FACTOR = 1.5


def _sigma(parameters: list[dict[str, Any]], channels: list[dict[str, Any]], weighting: str,
           graded: Any, repeats: Any, name: str) -> float:
    go = gradient_objective(parameters, channels, weighting=weighting, graded=graded,
                            repeats=repeats)
    _r, j = go.residuals_and_jacobian(go.x0)
    cov = np.linalg.pinv(j.T @ j)
    return float(np.sqrt(max(cov[go.names.index(name), go.names.index(name)], 0.0))
                 * go.params.span[go.names.index(name)])


def _extended(parameters: list[dict[str, Any]], channels: list[dict[str, Any]]
              ) -> tuple[list[dict[str, Any]], float, float]:
    out, q_now, q_new = [], 0.0, 0.0
    for c in channels:
        q = np.asarray(c["q"], dtype=float)
        r = np.asarray(c["r"], dtype=float)
        dr = np.asarray(c["dr"], dtype=float)
        ok = np.isfinite(q) & np.isfinite(r) & np.isfinite(dr) & (dr > 0) & (r > 0) & (q > 0)
        q, r, dr = q[ok], r[ok], dr[ok]
        order = np.argsort(q)
        q, r, dr = q[order], r[order], dr[order]
        cut = int(0.7 * q.size)
        rel = float(np.median(dr[:cut] / r[:cut]))
        floor2 = max(0.0, float(np.median(dr[cut:] ** 2 - (rel * r[cut:]) ** 2)))
        step = float(np.median(np.diff(q)))
        top = FACTOR * float(q.max())
        extra = np.arange(float(q.max()) + step, top, step)
        probe = {**c, "q": extra.tolist(), "r": [1.0] * extra.size, "dr": [1.0] * extra.size,
                 "dq": None}
        probe.pop("dq")
        model = np.array(evaluate_reflectivity([{**p, "vary": False} for p in parameters],
                                               [probe])["curves"][0]["model"])
        n_dq = c.get("dq")
        new = {**c, "q": np.concatenate([q, extra]).tolist(),
               "r": np.concatenate([r, model]).tolist(),
               "dr": np.concatenate([dr, np.sqrt((rel * model) ** 2 + floor2)]).tolist()}
        if n_dq is not None:
            dq = np.asarray(n_dq, dtype=float)[ok][order]
            new["dq"] = np.concatenate([dq, extra * float(np.median(dq / q))]).tolist()
        out.append(new)
        q_now, q_new = max(q_now, float(q.max())), max(q_new, top)
    return out, q_now, q_new


def forecast_higher_q(parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                      weighting: str, graded: Any, repeats: Any, layer: int) -> str:
    """One sentence, or "" when there is nothing cheap and honest to say."""
    name = f"L{layer}.thickness"
    spec = next((p for p in parameters if p["name"] == name), None)
    if weighting != "dr" or spec is None or not spec.get("vary") or float(spec["value"]) <= 0:
        return ""
    value = float(spec["value"])
    now = _sigma(parameters, channels, weighting, graded, repeats, name)
    ext, q_now, q_new = _extended(parameters, channels)
    later = _sigma(parameters, ext, weighting, graded, repeats, name)
    z_now, z_later = value / max(now, 1e-300), value / max(later, 1e-300)
    if z_later >= 3.0 and z_later >= 1.5 * z_now:
        return (f"Measuring to Q = {q_new:.2f} 1/A instead of {q_now:.2f} would probably settle "
                f"it: the thickness of layer {layer} would be known to about {later:.1f} A "
                f"instead of {now:.1f} A.")
    return ""


def thickness_ceiling(parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                      weighting: str, graded: Any, repeats: Any, layer: int, objective: float,
                      scale2: float) -> str:
    """How thick a layer the data would still allow: the thickness of ``layer`` held at steps
    above its fitted value and the rest refitted from the fit, until the objective (divided by
    ``scale2``, the error scale squared, 1 where dR is believed) is worse than the best by 4
    (about 95 %).
    One sentence, or "" where thickness is not a free value of the layer."""
    name = f"L{layer}.thickness"
    spec = next((p for p in parameters if p["name"] == name), None)
    if spec is None or not spec.get("vary") or spec.get("max") is None:
        return ""
    top = float(spec["max"])
    best = float(spec["value"])
    ladder = [float(t) for t in (1, 2, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128)
              if best < t < top]
    ladder += [top] if best < top else []
    prev_t, prev_d = best, 0.0  # scan UP from the fitted thickness: the upper end of what it allows
    for t in ladder:
        held = [{**p, "value": t, "vary": False} if p["name"] == name else p for p in parameters]
        fit = fit_reflectivity(held, channels, weighting=weighting, graded=graded,
                               repeats=repeats, max_nfev=100)
        obj = float(fit["chi2"] if fit["chi2"] is not None else fit["sum_sq_log"])
        d = (obj - objective) / max(scale2, 1e-300)
        if d >= 4.0:
            at = prev_t + (t - prev_t) * (4.0 - prev_d) / max(d - prev_d, 1e-9)
            return (f"The data would still allow layer {layer} up to about {at:.0f} A thick "
                    "(chi-squared 4 worse).")
        prev_t, prev_d = float(t), d
    return f"The data do not limit the thickness of layer {layer} within its range (to {top:g} A)."
