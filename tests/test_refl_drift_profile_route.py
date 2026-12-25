"""The SLD profile route with a drifting repeat block."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi import HTTPException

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



@pytest.mark.parametrize("drift", [20.0, -6.5])
def test_sld_profile_refuses_a_roughness_drift_the_layers_cannot_take(drift: float) -> None:
    """The profile clipped the outer periods' roughness at 0 without a word; the fit refuses."""
    request = SldProfileRequest(
        layers=[[0, 0, 0, 0], [30, 6e-6, 0, 3], [50, 2e-6, 0, 4], [0, 2e-6, 0, 3]],
        repeats=[{"first": 1, "last": 2, "count": 5, "roughness_drift": drift}])
    with pytest.raises(HTTPException, match="at least half the roughness drift") as err:
        sld_profile_route(request)
    assert err.value.status_code == 422


def test_sld_profile_takes_a_roughness_drift_of_twice_the_smallest_roughness() -> None:
    out = sld_profile_route(SldProfileRequest(
        layers=[[0, 0, 0, 0], [30, 6e-6, 0, 3], [50, 2e-6, 0, 4], [0, 2e-6, 0, 3]],
        repeats=[{"first": 1, "last": 2, "count": 5, "roughness_drift": 6.0}]))
    assert len(out["z"]) == len(out["sld"]) > 0
