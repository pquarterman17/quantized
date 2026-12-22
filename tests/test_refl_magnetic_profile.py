"""The magnetic depth profile a tilted or spin-flip fit reports (calc.refl_magnetic_profile).

Collinear responses stay exactly as they were: no ``magnetic_profiles`` key at all.
"""

from __future__ import annotations

import numpy as np
from tests.test_refl_spinflip_fit import TRUTH, _data, _params

from quantized.calc.refl_fit import fit_reflectivity


def test_a_four_channel_fit_reports_nuclear_magnetic_and_angle_against_depth() -> None:
    res = fit_reflectivity(_params(False), _data(5), sld_points=300)
    (prof,) = res["magnetic_profiles"]
    assert prof["set"] == "S1"
    z = np.asarray(prof["z"])
    assert len(z) == len(prof["nuclear"]) == len(prof["magnetic"]) == len(prof["angle"]) == 300
    film = (z > 30.0) & (z < TRUTH["L1.thickness"] - 30.0)
    nuclear = np.asarray(prof["nuclear"])
    magnetic = np.asarray(prof["magnetic"])
    assert np.allclose(nuclear[film], TRUTH["L1.sld"])
    assert np.allclose(magnetic[film], TRUTH["L1.msld"])
    angle = [a for a, f in zip(prof["angle"], film, strict=True) if f]
    assert set(angle) == {TRUTH["L1.mangle"]}
    # the ambient and the substrate carry no magnetisation, so no angle
    assert prof["angle"][0] is None and prof["angle"][-1] is None
    assert abs(nuclear[-1] - 2.07e-6) < 1e-9 and magnetic[-1] == 0.0


def test_a_collinear_fit_keeps_its_response_unchanged() -> None:
    params = [p for p in _params(False) if p["name"] != "L1.mangle"]
    data = _data(5, ("++", "--"), params=params)
    res = fit_reflectivity(params, data)
    assert "magnetic_profiles" not in res
    assert sorted([p["spin"] for p in res["sld_profiles"]]) == ["+", "-"]


def test_the_report_names_flip_channels_and_draws_the_magnetic_profile() -> None:
    from quantized.calc.report_emit_refl_figures import refl_fit_figure_blocks

    res = fit_reflectivity(_params(False), _data(5), sld_points=50)
    curves = {"channels": res["curves"], "sld": res["sld_profiles"],
              "magnetic": res["magnetic_profiles"]}
    titles = [b["name"] for b in refl_fit_figure_blocks(curves, "dr")]
    assert "Data and fit (++)" in titles and "Data and fit (+-)" in titles
    assert "Data and fit (--)" in titles and "Data and fit (-+)" in titles
    assert "Magnetisation angle" in titles
    assert titles.count("SLD profile") == 1  # nuclear + magnetic; no per-spin profiles
