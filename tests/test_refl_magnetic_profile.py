"""The magnetic depth profile a tilted or spin-flip fit reports (calc.refl_magnetic_profile).

Collinear responses stay exactly as they were: no ``magnetic_profiles`` key at all.
"""

from __future__ import annotations

import numpy as np

from quantized.calc.refl_fit import fit_reflectivity
from test_refl_spinflip_fit import TRUTH, _data, _params


def test_a_four_channel_fit_reports_nuclear_magnetic_and_angle_against_depth() -> None:
    res = fit_reflectivity(_params(False), _data(5), sld_points=300)
    (prof,) = res["magnetic_profiles"]
    assert prof["set"] == "S1"
    z = np.asarray(prof["z"])
    assert len(z) == len(prof["nuclear"]) == len(prof["magnetic"]) == len(prof["angle"]) == 300
    film = (z > 30.0) & (z < TRUTH["L1.thickness"] - 30.0)  # distance from the substrate surface
    nuclear = np.asarray(prof["nuclear"])
    magnetic = np.asarray(prof["magnetic"])
    assert np.allclose(nuclear[film], TRUTH["L1.sld"])
    assert np.allclose(magnetic[film], TRUTH["L1.msld"])
    angle = [a for a, f in zip(prof["angle"], film, strict=True) if f]
    assert set(angle) == {TRUTH["L1.mangle"]}
    # the ambient and the substrate carry no magnetisation, so no angle
    assert prof["angle"][0] is None and prof["angle"][-1] is None
    assert abs(nuclear[0] - 2.07e-6) < 1e-9 and magnetic[0] == 0.0 and z[0] < 0.0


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


def test_a_magnetic_superlattice_shows_every_period() -> None:
    # 20 x (10 A magnetic, tilted + 6 A spacer): the default 300-point grid would alias it.
    period, count = (10.0, 6.0), 20
    params = [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": period[0]}, {"name": "L1.sld", "value": 8e-6},
        {"name": "L1.roughness", "value": 1.0},
        {"name": "L1.msld", "value": 2e-6, "vary": True, "min": 1e-6, "max": 3e-6},
        {"name": "L1.mangle", "value": 40.0},
        {"name": "L2.thickness", "value": period[1]}, {"name": "L2.sld", "value": 3e-6},
        {"name": "L2.roughness", "value": 1.0},
        {"name": "L3.sld", "value": 2.07e-6}, {"name": "L3.roughness", "value": 3.0},
    ]
    res = fit_reflectivity(params, _data(5), sld_points=300,
                           repeats=[{"first": 1, "last": 2, "count": count}])
    (prof,) = res["magnetic_profiles"]
    z, magnetic = np.asarray(prof["z"]), np.asarray(prof["magnetic"])
    high = magnetic > 0.5 * magnetic.max()
    assert int(np.sum(high[1:] & ~high[:-1])) == count  # one magnetic layer per period
    # from the substrate surface the spacer of each period comes first, then the magnetic layer
    centres = np.arange(count) * sum(period) + period[1] + period[0] / 2
    assert np.allclose(np.interp(centres, z, magnetic), magnetic.max(), rtol=1e-3)
    on = np.array([a is not None for a in prof["angle"]])
    assert int(np.sum(on[1:] & ~on[:-1])) == count
