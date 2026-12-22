"""``stderr_unscaled``: the fit's errors without the reduced chi-squared factor.

quantized (like lmfit) multiplies the covariance by the reduced chi-squared, refl1d and bumps do
not (parity measurement 2026-12-22: ours divided by sqrt(reduced chi2) equals refl1d's to
1.00). Both are in the result, for the same parameters.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from quantized.calc.refl_fit import fit_reflectivity


def _p(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


def test_the_two_errors_differ_by_the_square_root_of_the_reduced_chi_squared() -> None:
    q = np.linspace(0.01, 0.25, 80)
    truth = [_p("L0.sld", 0.0), _p("L1.thickness", 300.0), _p("L1.sld", 4e-6),
             _p("L1.roughness", 4.0), _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0)]
    from quantized.calc.refl_fit import evaluate_reflectivity

    chan = {"q": q.tolist(), "r": [1.0] * 80, "dr": [1.0] * 80, "resolution": 0.02}
    model = np.asarray(evaluate_reflectivity(truth, [chan])["curves"][0]["model"])
    rng = np.random.default_rng(4)
    err = 0.03 * model
    data = model + rng.normal(0.0, 3.0 * err)  # noisier than the bars say: reduced chi2 ~ 9
    free = [{**p, "vary": True, "min": p["value"] * 0.7, "max": p["value"] * 1.3}
            if p["name"] in ("L1.thickness", "L1.sld") else p for p in truth]
    out = fit_reflectivity(free, [{**chan, "r": data.tolist(), "dr": err.tolist()}])
    red = out["reduced_chi2"]
    assert red > 4.0
    rows = [p for p in out["parameters"] if p["vary"]]
    assert rows
    for p in rows:
        assert p["stderr"] is not None and p["stderr_unscaled"] is not None
        assert p["stderr"] == p["stderr_unscaled"] * math.sqrt(red) or math.isclose(
            p["stderr"], p["stderr_unscaled"] * math.sqrt(red), rel_tol=1e-12)
    fixed = next(p for p in out["parameters"] if not p["vary"])
    assert fixed["stderr"] is None and fixed["stderr_unscaled"] is None
