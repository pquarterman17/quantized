"""Small-angle fixes checked against independent computations.

* the size average of a polydisperse sphere, against a dense composite quadrature written here;
* a power law without errors when a point is at or below zero, against the exact exponent;
* a model fit of data whose Q is in 1/nm, against the radius the curve was made with.
"""

from __future__ import annotations

import math

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.calc.sans_form_factors import sphere_intensity
from quantized.calc.sans_powerlaw import power_law_fit


def _sphere_p(q: float, r: np.ndarray) -> np.ndarray:
    x = q * r
    return np.asarray((3.0 * (np.sin(x) - x * np.cos(x)) / x**3) ** 2)


def _reference_polydisperse(q: float, radius: float, pd: float) -> float:
    """<V^2 P(q, r)> / <V> over a Gaussian in r cut at 3 sigma: composite 20-node
    Gauss-Legendre with at least 8 panels per ring of the integrand."""
    lo, hi = radius * (1 - 3 * pd), radius * (1 + 3 * pd)
    panels = int(max(40, 8 * q * (hi - lo) / math.pi))
    t, w = np.polynomial.legendre.leggauss(20)
    e = np.linspace(lo, hi, panels + 1)
    half, mid = 0.5 * (e[1:] - e[:-1])[:, None], 0.5 * (e[1:] + e[:-1])[:, None]
    r, ww = (half * t + mid).ravel(), (half * w).ravel()
    g = np.exp(-0.5 * ((r - radius) / (pd * radius)) ** 2)
    v = 4.0 / 3.0 * math.pi * r**3
    return float((ww * g * v**2 * _sphere_p(q, r)).sum() / (ww * g * v).sum())


@pytest.mark.parametrize(
    ("radius", "pd", "q_max"),
    [(50.0, 0.15, 0.3), (500.0, 0.1, 0.3), (1000.0, 0.1, 0.3), (2000.0, 0.02, 0.5)],
)
def test_polydisperse_sphere_matches_a_dense_quadrature(
    radius: float, pd: float, q_max: float
) -> None:
    # 61 fixed nodes read 1.7 % off for (1000, 0.1, 0.3) and 14 % off for (2000, 0.02, 0.5)
    q = np.geomspace(1e-3, q_max, 25)
    got = sphere_intensity(q, 1.0, radius, 1.0, pd) / 1e-4
    want = np.array([_reference_polydisperse(float(x), radius, pd) for x in q])
    np.testing.assert_allclose(got, want, rtol=1e-9)


def test_polydisperse_sphere_keeps_its_shape_for_a_2d_q() -> None:
    q = np.geomspace(1e-3, 0.3, 12).reshape(3, 4)
    got = sphere_intensity(q, 0.01, 800.0, 2.0, 0.1, 0.05)
    assert got.shape == (3, 4)
    np.testing.assert_allclose(
        got.ravel(), sphere_intensity(q.ravel(), 0.01, 800.0, 2.0, 0.1, 0.05), rtol=1e-12
    )


def test_power_law_without_errors_leaves_out_a_point_at_or_below_zero() -> None:
    q = np.geomspace(0.01, 0.3, 60)
    i = 3e-5 * q**-4.0
    clean = power_law_fit(q, i, fit_background=False)
    assert clean["exponent"] == pytest.approx(4.0, abs=1e-9)
    assert not any("left out" in w for w in clean["warnings"])
    bad = i.copy()
    bad[-2], bad[-5] = -1e-4, 0.0  # background-subtracted data go negative at high Q
    r = power_law_fit(q, bad, fit_background=False)
    # was 22: ln of a clamped 1e-300 decided the fit
    assert r["exponent"] == pytest.approx(4.0, abs=1e-9)
    assert r["constant"] == pytest.approx(3e-5, rel=1e-8)
    assert r["n_points"] == 58
    assert 58 not in r["used_indices"] and 55 not in r["used_indices"]
    assert any("2 points with I at or below zero were left out" in w for w in r["warnings"])


def test_power_law_with_errors_still_keeps_points_at_or_below_zero() -> None:
    q = np.geomspace(0.01, 0.3, 60)
    i = 3e-5 * q**-4.0
    i[-2] = -1e-4
    r = power_law_fit(q, i, np.full(q.size, 1e-3), fit_background=False)
    assert r["n_points"] == 60
    assert not any("left out" in w for w in r["warnings"])


def test_model_fit_reads_q_in_inverse_nm(client: TestClient) -> None:
    q_a = np.geomspace(0.005, 0.3, 120)  # 1/A
    i = sphere_intensity(q_a, 0.01, 50.0, 2.0, 0.1, 0.02)
    body = {"i": i.tolist(), "di": (0.02 * i).tolist(), "model": "SANS sphere"}
    out = {}
    for unit, f in (("1/A", 1.0), ("1/nm", 10.0)):
        res = client.post(
            "/api/sans/model-fit",
            json={
                **body,
                "q": (q_a * f).tolist(),
                "dq": (0.03 * q_a * f).tolist(),
                "q_unit": unit,
                "q_min": 0.006 * f,
                "q_max": 0.25 * f,
            },
        )
        assert res.status_code == 200, res.text
        out[unit] = res.json()
    a, nm = out["1/A"], out["1/nm"]
    assert a["n_points"] == nm["n_points"] and a["smearing"] == nm["smearing"] == "pinhole"
    names = a["param_names"]
    k = next(j for j, n in enumerate(names) if n.lower().startswith("radius"))
    # the same curve, whatever unit its Q column is in: the radius is 50 A (it read 5)
    np.testing.assert_allclose(nm["params"], a["params"], rtol=1e-6, atol=1e-9)
    np.testing.assert_allclose(nm["curve"], a["curve"], rtol=1e-8)
    assert any("converted from 1/nm" in w for w in nm["warnings"])
    assert not any("converted from 1/nm" in w for w in a["warnings"])
    assert nm["params"][k] > 20  # not the 1/nm number under an Å label
