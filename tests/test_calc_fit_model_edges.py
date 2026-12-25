"""Curve-fit model definitions at the edges, against independent references."""

from __future__ import annotations

import math

import numpy as np
import pytest
from scipy.integrate import quad

from quantized.calc.fit_model_formulas import model_catalog
from quantized.calc.fit_models import evaluate
from quantized.calc.sans_form_factors import cylinder_intensity, sphere_intensity


@pytest.mark.parametrize(("q", "radius", "pd"), [(0.3, 500.0, 0.3), (0.5, 200.0, 0.2)])
def test_polydisperse_sphere_large_q_times_radius_range(q: float, radius: float, pd: float) -> None:
    lo, hi = max(radius * (1 - 3 * pd), radius * 1e-3), radius * (1 + 3 * pd)

    def gauss(r: float) -> float:
        return math.exp(-0.5 * ((r - radius) / (pd * radius)) ** 2)

    def amp(r: float) -> float:  # V * 3 j1(qr) / (qr)
        x = q * r
        return 4 * math.pi * r**3 * (math.sin(x) - x * math.cos(x)) / x**3

    def integral(f):  # type: ignore[no-untyped-def]
        edges = np.linspace(lo, hi, 200)
        ends = zip(edges[:-1], edges[1:], strict=True)
        return sum(quad(f, a, b, epsrel=1e-12)[0] for a, b in ends)

    num = integral(lambda r: gauss(r) * amp(r) ** 2)
    den = integral(lambda r: gauss(r) * 4 * math.pi * r**3 / 3)
    want = 0.01 * 3.0**2 * 1e-4 * num / den
    assert float(sphere_intensity(q, 0.01, radius, 3.0, pd)) == pytest.approx(want, rel=1e-9)


@pytest.mark.parametrize("w2", [0.3, 0.5, 0.99])
def test_weibull3_is_undefined_below_w2_one(w2: float) -> None:
    # ((w2 - 1) / w2) ** (1 / w2) in Origin's S is not real here; the curve read as a flat y0.
    y = evaluate("Weibull3", [-1.0, 0.0, 2.0], [0.1, 0.0, 2.0, 1.0, w2])
    assert np.isnan(y).all()


def test_cylinder_intensity_is_even_in_q() -> None:
    q = np.array([0.01, 0.2])
    got = cylinder_intensity(-q, 0.01, 20.0, 200.0, 3.0)
    np.testing.assert_allclose(got, cylinder_intensity(q, 0.01, 20.0, 200.0, 3.0), rtol=1e-12)
    assert got[1] < 0.1 * got[0]


def test_giddings_at_time_zero_is_its_limit() -> None:
    y0, xc, w, a = 0.2, 3.0, 0.7, 2.0
    y = evaluate("Giddings", [0.0, 1e-10, -1.0], [y0, xc, w, a])
    assert y[0] == pytest.approx(y0 + a * xc / w**2 * math.exp(-xc / w), rel=1e-12)
    assert y[0] == pytest.approx(y[1], rel=1e-8)
    assert math.isnan(y[2])


def test_pearson_vii_has_no_area_form_below_m_half() -> None:
    for m in (0.3, 0.5):  # at 1/2 the area integral still diverges
        assert np.isnan(evaluate("PearsonVII", [0.0, 1.0], [0.0, 0.0, 1.0, 1.0, m])).all()


@pytest.mark.parametrize("name", ["Beta", "Weibull3"])
def test_support_convention_reaches_the_model_catalog(name: str) -> None:
    note = next(m["note"] for m in model_catalog() if m["name"] == name)
    assert "baseline y0" in note


def test_models_with_built_in_units_say_them() -> None:
    notes = {m["name"]: m["note"] for m in model_catalog()}
    assert "tesla" in notes["Brillouin"]
    for name in ("Debye", "Einstein", "Debye+Einstein"):
        assert "mJ/(mol K)" in notes[name]
    # the units the Debye note claims: the high-T limit is Dulong-Petit 3R per atom, in mJ
    high_t = float(evaluate("Debye", [1e5], [0.0, 200.0, 1.0])[0])
    assert high_t == pytest.approx(3 * 8.314 * 1000, rel=1e-4)
