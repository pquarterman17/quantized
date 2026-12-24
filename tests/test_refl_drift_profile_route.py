"""The SLD profile route with a drifting repeat block."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.sld_substrate import sld_profile_substrate
from quantized.routes.reflectivity import SldProfileRequest, sld_profile_route


@pytest.mark.parametrize(("drift", "rough"), [(0.2, 0.0), (0.0, 1.5), (0.2, 1.5)])
def test_sld_profile_of_a_drifted_repeat_is_the_profile_of_its_periods(
    drift: float, rough: float
) -> None:
    """The route crashed (500) on any repeat block with a drift."""
    top, sub = [0.0, 0.0, 0.0, 0.0], [0.0, 2e-6, 0.0, 3.0]
    a, b = [30.0, 6e-6, 0.0, 3.0], [50.0, 2e-6, 0.0, 4.0]
    n = 5
    out = sld_profile_route(SldProfileRequest(
        layers=[top, a, b, sub],
        repeats=[{"first": 1, "last": 2, "count": n, "thickness_drift": drift,
                  "roughness_drift": rough}]))
    # written out by hand: period p is 1 + drift * (p/(n-1) - 1/2) times the listed one
    rows = [top]
    for p in range(n):
        f = 1.0 + drift * (p / (n - 1) - 0.5)
        s = rough * (p / (n - 1) - 0.5)  # roughness drifts in angstrom
        rows += [[a[0] * f, a[1], a[2], a[3] + s], [b[0] * f, b[1], b[2], b[3] + s]]
    z, sld = sld_profile_substrate([*rows, sub], n_points=len(out["z"]), padding=50.0)
    np.testing.assert_allclose(out["z"], z, rtol=0, atol=1e-9)
    np.testing.assert_allclose(out["sld"], sld, rtol=0, atol=1e-15)

