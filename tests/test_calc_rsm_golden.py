"""Golden parity for RSM peak extraction + strain vs MATLAB
fitting.rsmAnalyze / fitting.rsmStrain on a deterministic synthetic map.
Unit-level behaviour is covered in test_calc_rsm_analyze.py / test_api_rsm.py;
this file pins exact MATLAB parity."""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose

from quantized.calc.rsm import rsm_strain
from quantized.calc.rsm_analyze import rsm_analyze


@pytest.fixture
def rsm(load_golden: Callable[[str], dict[str, Any]]) -> dict[str, Any]:
    return load_golden("calc_rsm.json")


def _nan_eq(a: Any, b: Any) -> bool:
    """jsonencode writes NaN as null → None; treat None/NaN as equal."""
    a_nan = a is None or (isinstance(a, float) and math.isnan(a))
    b_nan = b is None or (isinstance(b, float) and math.isnan(b))
    return a_nan and b_nan


def _analyze(rsm: dict[str, Any]) -> dict[str, Any]:
    g = {k: np.asarray(rsm[k], dtype=float) for k in ("intensity", "axis1", "axis2", "Qx", "Qz")}
    return rsm_analyze(
        g["intensity"], g["axis1"], g["axis2"], qx=g["Qx"], qz=g["Qz"],
        n_peaks=2, fit_model="2D Gaussian",
    )


# The frozen map's two Gaussians, (omega, 2theta), and its linear Q grids
# (tools/matlab/freeze_calc_values.m::rsmFreeze).
_TRUE_ANGLES = ((34.00, 70.00), (34.45, 70.70))


# Gaussian sigmas (omega, 2theta) and amplitude of the frozen map's substrate.
_SUB_SIGMA = (0.12, 0.25)


def _true_fwhm_q(fwhm_omega: float, fwhm_tth: float) -> tuple[float, float]:
    """FWHM along Qx / Qz of a peak with these angle widths on the linear grids."""
    return (
        math.hypot(0.012 * fwhm_tth, 0.004 * fwhm_omega),
        math.hypot(0.020 * fwhm_tth, 0.001 * fwhm_omega),
    )


def _true_q(omega: float, tth: float) -> tuple[float, float]:
    return (
        -0.05 + 0.012 * (tth - 70.0) + 0.004 * (omega - 34.0),
        4.50 + 0.020 * (tth - 70.0) + 0.001 * (omega - 34.0),
    )


@pytest.mark.golden
def test_rsm_analyze_matches_matlab(rsm: dict[str, Any]) -> None:
    """Detection and ranking match MATLAB, as does the peak MATLAB fitted well.

    Deliberate departures (the frozen values are wrong there): MATLAB's simplex
    stayed on the substrate's starting PIXEL (2theta 69.959 for a peak at 70),
    and its axis-aligned refit in (Qx, Qz) missed the centres by up to 0.0075
    1/A. Both are now asserted against the map's own construction, as are the
    Q widths (MATLAB's: 0.067 1/A in Qx for a peak built 0.0072 wide). The
    substrate's angle widths, height and background stay within what that
    one-pixel error moves them of MATLAB's.
    """
    r = _analyze(rsm)
    ref = rsm["analyze"]
    assert r["n_peaks_found"] == int(ref["nPeaksFound"])
    assert r["used_q_space"] == bool(ref["usedQSpace"])
    assert r["intensity_unit"] == ref["intensityUnit"]
    for got, exp, (omega, tth) in zip(r["peaks"], ref["peaks"], _TRUE_ANGLES, strict=True):
        assert got["rank"] == int(exp["rank"])
        assert got["classification"] == exp["classification"]
        assert_allclose(got["centre_angle"], [omega, tth], atol=2e-3)
        assert_allclose(got["centre_Q"], _true_q(omega, tth), atol=3e-5)
    film, exp = r["peaks"][1], ref["peaks"][1]
    for fld in ("centre_angle", "fwhm_angle"):
        assert_allclose(film[fld], exp[fld], rtol=1e-6, atol=1e-6, err_msg=fld)
    assert film["amplitude"] == pytest.approx(exp["amplitude"], rel=1e-6)
    assert film["background"] == pytest.approx(exp["background"], rel=1e-6)

    sub, exp = r["peaks"][0], ref["peaks"][0]
    assert_allclose(sub["fwhm_angle"], exp["fwhm_angle"], rtol=0.02)
    assert sub["amplitude"] == pytest.approx(exp["amplitude"], rel=0.02)
    assert sub["background"] == pytest.approx(exp["background"], rel=0.06)
    k = 2.0 * math.sqrt(2.0 * math.log(2.0))
    assert_allclose(sub["fwhm_Q"], _true_fwhm_q(k * _SUB_SIGMA[0], k * _SUB_SIGMA[1]), rtol=0.02)
    # The film sits on the substrate's tail, so its reference is MATLAB's own
    # angle widths carried through the grids' coefficients.
    assert_allclose(film["fwhm_Q"], _true_fwhm_q(*ref["peaks"][1]["fwhm_angle"]), rtol=0.01)


@pytest.mark.golden
def test_rsm_strain_chain_recovers_the_built_in_strain(rsm: dict[str, Any]) -> None:
    """Replaces the MATLAB strain chain, which pinned eps_parallel = 0.44 for a
    map built with 0.256."""
    r = _analyze(rsm)
    s = rsm_strain(tuple(r["peaks"][0]["centre_Q"]), tuple(r["peaks"][1]["centre_Q"]))
    sub, film = (_true_q(*a) for a in _TRUE_ANGLES)
    assert s["eps_parallel"] == pytest.approx(sub[0] / film[0] - 1, abs=2e-3)
    assert s["eps_perp"] == pytest.approx(sub[1] / film[1] - 1, abs=2e-5)


@pytest.mark.golden
@pytest.mark.parametrize("case,sub,film,bulk", [
    ("asym", (-0.050, 4.500), (-0.048, 4.520), None),
    ("with_bulk", (-0.050, 4.500), (-0.048, 4.520), (-0.040, 4.520)),
    ("symmetric", (0.0, 4.500), (0.0, 4.530), None),
])
def test_rsm_strain_closed_form_matches_matlab(
    rsm: dict[str, Any], case: str, sub: tuple[float, float],
    film: tuple[float, float], bulk: tuple[float, float] | None,
) -> None:
    """Closed-form strain/relaxation is exact (incl. NaN for symmetric eps_par
    and undefined relaxation).

    One deliberate departure: MATLAB's relaxation is linear in Qx (0.2 for
    ``with_bulk``); R is defined on lattice parameters, a ~ 1/Qx, which gives
    (1/0.048 - 1/0.050) / (1/0.040 - 1/0.050) = 1/6."""
    s = rsm_strain(sub, film, bulk=bulk)
    ref = dict(rsm["strain"][case])
    if case == "with_bulk":
        assert ref["relaxation"] == pytest.approx(0.2)  # the frozen MATLAB value
        ref["relaxation"] = (1 / 0.048 - 1 / 0.050) / (1 / 0.040 - 1 / 0.050)
    for k, v in ref.items():
        if _nan_eq(s[k], v):
            continue
        assert s[k] == pytest.approx(v, rel=1e-12, abs=1e-12), k
