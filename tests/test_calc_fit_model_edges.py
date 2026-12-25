"""Curve-fit model definitions at the edges, against independent references."""

from __future__ import annotations

import math

import numpy as np
import pytest
from scipy.integrate import quad

from quantized.calc.sans_form_factors import sphere_intensity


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
