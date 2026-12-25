"""Small-angle resolution smearing: pinhole (dQ) and slit (dQl), against independent integrals."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.integrate import quad

from quantized.app import app
from quantized.calc.sans_fit_check import curve_describes_data, dominant_error_note
from quantized.calc.sans_form_factors import sphere_intensity
from quantized.calc.sans_model_fit import smeared_curve
from quantized.calc.sans_powerlaw import power_law_fit
from quantized.calc.sans_resolution import n_nodes, pinhole_nodes, slit_nodes, smear


def _sphere(r: float):
    def f(t):
        return sphere_intensity(t, 0.01, r, 3.0)

    return f


def _pinhole_ref(f, q0: float, dq: float) -> float:
    """Own integral: scipy quad on 400 pieces, Gaussian over +-3 sigma, normalised."""
    lo, hi = max(q0 - 3 * dq, 0.01 * q0), q0 + 3 * dq
    pts = np.linspace(lo, hi, 400)

    def g(t):
        return np.exp(-0.5 * ((t - q0) / dq) ** 2)

    num = sum(
        quad(lambda t: f(t) * g(t), a, b, epsabs=0, epsrel=1e-12)[0]
        for a, b in zip(pts[:-1], pts[1:], strict=True)
    )
    den = sum(
        quad(g, a, b, epsabs=0, epsrel=1e-12)[0] for a, b in zip(pts[:-1], pts[1:], strict=True)
    )
    return num / den


def _slit_ref(f, q0: float, length: float) -> float:
    pts = np.linspace(0, length, 801)
    tot = sum(
        quad(lambda u: f(np.sqrt(q0 * q0 + u * u)), a, b, epsabs=0, epsrel=1e-11)[0]
        for a, b in zip(pts[:-1], pts[1:], strict=True)
    )
    return tot / length


@pytest.mark.parametrize("radius", [20.0, 100.0, 500.0])
@pytest.mark.parametrize("frac", [0.02, 0.1])
def test_pinhole_smearing_matches_own_integral(radius: float, frac: float) -> None:
    q = np.geomspace(0.3 / radius, min(24 / radius, 0.6), 8)
    dq = frac * q
    got = smear(_sphere(radius), pinhole_nodes(q, dq, size=radius))
    ref = np.array([_pinhole_ref(_sphere(radius), a, b) for a, b in zip(q, dq, strict=True)])
    assert np.max(np.abs(got / ref - 1)) < 1e-4


@pytest.mark.parametrize("radius", [50.0, 500.0, 2000.0])
def test_slit_smearing_matches_own_integral(radius: float) -> None:
    q = np.geomspace(1e-4, 3e-3, 6)
    nodes = slit_nodes(q, 0.117, size=radius)
    assert np.allclose(nodes[1].sum(axis=1), 1.0, atol=1e-9)
    got = smear(_sphere(radius), nodes)
    ref = np.array([_slit_ref(_sphere(radius), a, 0.117) for a in q])
    assert np.max(np.abs(got / ref - 1)) < 1e-4


def test_no_resolution_is_not_smeared() -> None:
    q = np.geomspace(0.01, 0.2, 10)
    got = smear(_sphere(60.0), pinhole_nodes(q, np.zeros_like(q), size=60.0))
    assert np.allclose(got, _sphere(60.0)(q), rtol=1e-12)


def test_slit_smeared_power_law_is_one_power_shallower_and_fit_recovers_exponent() -> None:
    q = np.geomspace(2e-4, 3e-3, 40)
    length = 0.117
    true = 3.0 * q**-4.0
    smeared = smear(lambda t: 3.0 * t**-4.0, slit_nodes(q, length))
    slope = np.polyfit(np.log(q), np.log(smeared), 1)[0]
    assert slope == pytest.approx(-3.0, abs=0.05)  # the data look like n = 3
    assert smeared[0] < true[0]
    r = power_law_fit(q, smeared, None, n_fixed=None, fit_background=False, slit_length=length)
    assert r["smearing"] == "slit"
    assert r["exponent"] == pytest.approx(4.0, abs=1e-3)
    plain = power_law_fit(q, smeared, None, fit_background=False)
    assert plain["exponent"] == pytest.approx(3.0, abs=0.05) and plain["smearing"] == "none"


def test_pinhole_power_law_fit_reports_smearing() -> None:
    q = np.geomspace(0.01, 0.2, 40)
    dq = 0.1 * q
    y = smear(lambda t: 2.0 * t**-3.0 + 0.01, pinhole_nodes(q, dq))
    r = power_law_fit(q, y, None, dq=dq)
    assert r["smearing"] == "pinhole" and r["exponent"] == pytest.approx(3.0, abs=1e-3)


@pytest.fixture(scope="module")
def client() -> TestClient:
    return TestClient(app)


def _sim(radius: float, dq_frac: float, noise: float, seed: int = 3):
    rng = np.random.default_rng(seed)
    q = np.geomspace(0.4 / radius, 14 / radius, 60)
    dq = dq_frac * q
    p = [0.01, radius, 3.0, 0.0, 0.02]
    y = smeared_curve("SANS sphere", q, p, dq)
    return q, dq, y + rng.normal(0, noise * y), noise * y


def test_model_fit_route_smeared_recovers_radius_and_unsmeared_does_not(client: TestClient) -> None:
    q, dq, y, e = _sim(200.0, 0.08, 0.03)
    body = {"q": q.tolist(), "i": y.tolist(), "di": e.tolist(), "model": "SANS sphere"}
    on = client.post("/api/sans/model-fit", json={**body, "dq": dq.tolist()}).json()
    off = client.post("/api/sans/model-fit", json=body).json()
    assert on["smearing"] == "pinhole" and off["smearing"] == "none"
    assert abs(on["params"][1] - 200.0) < 3 * on["errors"][1]
    assert abs(off["params"][1] - 200.0) > abs(on["params"][1] - 200.0)
    assert any(w.startswith("Not smeared") for w in off["warnings"])
    assert not any(w.startswith("Not smeared") for w in on["warnings"])


def test_model_fit_route_slit_and_errors(client: TestClient) -> None:
    q = np.geomspace(2e-4, 4e-3, 50)
    y = smear(_sphere(1500.0), slit_nodes(q, 0.117, size=1500.0))
    r = client.post(
        "/api/sans/model-fit",
        json={
            "q": q.tolist(),
            "i": y.tolist(),
            "model": "SANS sphere",
            "slit_length": 0.117,
            "p0": [0.01, 1300.0, 3.0, 0.0, 0.0],
            "fixed": [True, False, True, True, True],
        },
    ).json()
    assert r["smearing"] == "slit" and r["params"][1] == pytest.approx(1500.0, rel=1e-3)
    bad = client.post("/api/sans/model-fit", json={"q": [1, 2], "i": [1, 2], "model": "Linear"})
    assert bad.status_code == 422


def test_guinier_still_refuses_slit_data_and_points_to_the_smeared_fits(client: TestClient) -> None:
    q = np.geomspace(1e-3, 1e-2, 20)
    r = client.post(
        "/api/sans/guinier", json={"q": q.tolist(), "i": (1 / q).tolist(), "slit_length": 0.1}
    )
    assert r.status_code == 422 and "power law" in r.json()["detail"]


def test_node_counts_come_from_a_short_ladder_so_a_fit_step_never_pays_for_new_ones() -> None:
    # A fit moves the radius a little each step; every new node count costs a Gauss-Legendre solve.
    counts = {n_nodes(0.117, float(r)) for r in np.linspace(50, 5000, 400)}
    assert len(counts) <= 60 and max(counts) <= 1600


def _flat_with_zero_counts():
    """Flat data of about 4e5 with big errors, and a few zero counts that carry an error of 1."""
    rng = np.random.default_rng(5)
    q = np.geomspace(0.04, 0.13, 60)
    i = rng.normal(4e5, 2e5, q.size).clip(2e4)
    e = np.full(q.size, 2e5)
    i[[10, 20, 30]], e[[10, 20, 30]] = 0.0, 1.0
    return q, i, e


def test_a_fit_dragged_off_the_data_by_tiny_errors_is_flagged_and_says_why() -> None:
    q, i, e = _flat_with_zero_counts()
    r = power_law_fit(q, i, e)
    assert r["describes_data"] is False
    assert any("does not describe them" in w for w in r["warnings"])
    assert any("a thousandth of the typical one" in w for w in r["warnings"])
    # The optimum itself is off the data: the curve through the other 57 points, which does
    # describe them, costs a million times more, because of the three tiny errors.
    from scipy.optimize import least_squares

    def cost(curve: np.ndarray) -> float:
        return float(np.sum(((curve - i) / e) ** 2))

    app = cost(np.array(r["curve"]))
    big = e > 1.0
    honest = power_law_fit(q[big], i[big], e[big], fit_background=False)
    assert honest["describes_data"] is True
    assert app < 1e-6 * cost(honest["constant"] * q ** -honest["exponent"])
    # Own least squares does not do much better. The valley off the data is nearly flat (cost
    # 200 to 237) and rounding decides where a solver stops in it, so no exact match is asked.
    fun = lambda t: (np.exp(t[0]) * q ** -t[1] + t[2] - i) / e  # noqa: E731
    starts = [
        [np.log(4e5) + n0 * np.log(0.08), n0, b0]
        for n0 in (-20.0, 0.0, 2.0, 4.0, 60.0)
        for b0 in (0.0, 4e5)
    ]
    own = min(float(np.sum(least_squares(fun, s, method="lm").fun ** 2)) for s in starts)
    assert app <= 1.25 * own


def test_an_honest_fit_describes_the_data_and_the_helpers_are_quiet() -> None:
    q = np.geomspace(0.01, 0.2, 40)
    y = 2.0 * q**-3.0 + 0.01
    r = power_law_fit(q, y, 0.03 * y)
    assert r["describes_data"] is True
    assert curve_describes_data(r["curve"], y)
    assert dominant_error_note(0.03 * y) is None
    assert not curve_describes_data([1.0, -1.0], [1.0, 2.0])
    assert not curve_describes_data([1e9], [1.0, 2.0])
