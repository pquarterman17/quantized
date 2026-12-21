"""Resolution smearing must integrate the whole Gaussian, not cut it at 3 sigma.

Found fitting the reductus Nb2444 XRR (2026-12-21): a 21-point +-3 sigma window drops the
steep, low-Q tail where R is orders of magnitude larger than at Q. The curve moves by a few
parts in a thousand, which looks harmless, but the Jacobian of a thick, rough film is nearly
singular, so the reported standard errors came out 3.6x too small against an exact integral
(and against refl1d with oversampling). The oracle here is a 1601-point +-8 sigma Gaussian
integral of the same Parratt engine.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_fit import fit_reflectivity
from quantized.calc.reflectivity import parratt_refl

# vacuum / 30 A oxide / 2400 A Nb (x-ray SLD, Cu K-alpha) / Si; A^-2. The engine takes
# absorption as a NEGATIVE imaginary SLD (the fit model converts from the positive isld).
TRUTH = {"t1": 30.0, "t2": 2400.0, "s2": 6.6e-5, "r1": 12.0, "r2": 7.0, "r3": 6.5, "scale": 1.15}


def _layers(v: dict[str, float]) -> NDArray[np.float64]:
    return np.array([[0, 0, 0, 0],
                     [v["t1"], 6.0e-5, -3.9e-6, v["r1"]],
                     [v["t2"], v["s2"], -3.9e-6, v["r2"]],
                     [0, 2.007e-5, -4.6e-7, v["r3"]]], dtype=float)


def _grid() -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    q = np.linspace(0.04, 0.34, 420)
    return q, np.full_like(q, 0.0018)  # sigma_Q of the Nb2444 file: ~0.0018 A^-1 throughout


def _exact(
    q: NDArray[np.float64], dq: NDArray[np.float64], v: dict[str, float]
) -> NDArray[np.float64]:
    off = np.linspace(-8.0, 8.0, 1601)
    w = np.exp(-0.5 * off**2)
    qq = np.maximum(q[:, None] + dq[:, None] * off[None, :], 1e-6)
    r = parratt_refl(qq.ravel(), _layers(v)).reshape(qq.shape)
    return np.asarray(v["scale"] * (r @ w) / w.sum(), dtype=float)


def test_smeared_curve_matches_the_full_gaussian_integral() -> None:
    q, dq = _grid()
    got = parratt_refl(q, _layers(TRUTH), scale=TRUTH["scale"], resolution=dq)
    assert np.max(np.abs(got / _exact(q, dq, TRUTH) - 1.0)) < 2e-4


def test_standard_errors_match_the_exact_jacobian() -> None:
    q, dq = _grid()
    free = ["t1", "t2", "r1", "r2", "r3", "scale"]
    rng = np.random.default_rng(7)
    truth_r = _exact(q, dq, TRUTH)
    dr = 0.01 * truth_r
    r = truth_r + rng.normal(0.0, dr)

    cols = []
    for k in free:
        h = 1e-4 * abs(TRUTH[k])
        hi, lo = {**TRUTH, k: TRUTH[k] + h}, {**TRUTH, k: TRUTH[k] - h}
        cols.append((_exact(q, dq, hi) - _exact(q, dq, lo)) / (2 * h) / dr)
    jac = np.array(cols).T
    want = np.sqrt(np.diag(np.linalg.inv(jac.T @ jac)))

    def spec(name: str, value: float, lo: float, hi: float) -> dict[str, Any]:
        return {"name": name, "value": value, "vary": True, "min": lo, "max": hi}

    params: list[dict[str, Any]] = [
        {"name": "L0.sld", "value": 0.0},
        spec("L1.thickness", TRUTH["t1"], 5, 100),
        {"name": "L1.sld", "value": 6.0e-5}, {"name": "L1.isld", "value": 3.9e-6},
        spec("L1.roughness", TRUTH["r1"], 0, 40),
        spec("L2.thickness", TRUTH["t2"], 1500, 4000),
        {"name": "L2.sld", "value": TRUTH["s2"]}, {"name": "L2.isld", "value": 3.9e-6},
        spec("L2.roughness", TRUTH["r2"], 0, 40),
        {"name": "L3.sld", "value": 2.007e-5}, {"name": "L3.isld", "value": 4.6e-7},
        spec("L3.roughness", TRUTH["r3"], 0, 30),
        spec("scale", TRUTH["scale"], 0.7, 1.5), {"name": "background", "value": 0.0},
    ]
    out = fit_reflectivity(params, [{"q": q, "r": r, "dr": dr, "dq": dq}], max_nfev=300)
    got = {p["name"]: p["stderr"] for p in out["parameters"]}
    names = ["L1.thickness", "L2.thickness", "L1.roughness", "L2.roughness", "L3.roughness",
             "scale"]
    for n, w in zip(names, want, strict=True):
        assert got[n] is not None, n
        # Fit noise moves the minimum a little and scaling by the reduced chi2 (~1) adds a few
        # percent; the 3 sigma window was 3.6x off on the thickness.
        assert abs(got[n] / w - 1.0) < 0.25, (n, got[n], w)
