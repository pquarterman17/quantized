"""Neutrons and X-rays on one film: the structure (thickness, roughness) is shared and the SLD
and absorption are each data set's own (``S2.L1.sld``, ``S2.L1.isld``). Nothing new on the
wire: this proves it is accepted, computed as an independent calculation says, and that the
polarised cross sections of one data set do not force magnetism on another."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from _refl_sets_synth import Q, parratt
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity

# neutron SLDs and X-ray (Cu K-alpha) SLDs of vacuum / film / film 2 / Si, in A^-2
N = {"L1": 3.0e-6, "L2": 6.0e-6, "L3": 2.07e-6, "m": 1.2e-6}
X = {"L1": 28.0e-6, "L2": 52.0e-6, "L3": 20.1e-6}
XI = {"L1": 1.0e-6, "L2": 2.5e-6, "L3": 0.5e-6}
T1, T2, R1, R2, R3 = 140.0, 220.0, 4.0, 6.0, 3.0


def _params(**over: float) -> list[dict[str, Any]]:
    cells = [("L0.sld", 0.0), ("L1.thickness", T1), ("L1.sld", N["L1"]), ("L1.roughness", R1),
             ("L1.msld", N["m"]), ("L2.thickness", T2), ("L2.sld", N["L2"]),
             ("L2.roughness", R2), ("L3.sld", N["L3"]), ("L3.roughness", R3),
             ("S2.L1.sld", X["L1"]), ("S2.L1.isld", XI["L1"]), ("S2.L2.sld", X["L2"]),
             ("S2.L2.isld", XI["L2"]), ("S2.L3.sld", X["L3"]), ("S2.L3.isld", XI["L3"])]
    return [{"name": n, "value": over.get(n, v)} for n, v in cells]


def _chan(spin: str | None, stack: str | None, r: np.ndarray | None = None) -> dict[str, Any]:
    r = np.ones(Q.size) if r is None else r
    return {"q": Q.tolist(), "r": r.tolist(), "dr": (0.03 * r).tolist(), "spin": spin,
            "stack": stack, "label": f"{stack or 'S1'} {spin}"}


def _rows(sld: dict[str, float], isld: dict[str, float] | None = None, t1: float = T1,
          t2: float = T2) -> list[list[float]]:
    i = isld or {"L1": 0.0, "L2": 0.0, "L3": 0.0}
    return [[0, 0, 0, 0], [t1, sld["L1"], i["L1"], R1], [t2, sld["L2"], i["L2"], R2],
            [0, sld["L3"], i["L3"], R3]]


def test_xray_and_polarised_neutron_data_sets_equal_independent_calculations() -> None:
    chans = [_chan("+", None), _chan("-", None), _chan(None, "S2")]
    out = evaluate_reflectivity(_params(), chans)
    mag = [0.0, N["m"], 0.0, 0.0]
    np.testing.assert_allclose(out["curves"][0]["model"], parratt(Q, _rows(N), 1, mag),
                               rtol=1e-10, atol=0)
    np.testing.assert_allclose(out["curves"][1]["model"], parratt(Q, _rows(N), -1, mag),
                               rtol=1e-10, atol=0)
    np.testing.assert_allclose(out["curves"][2]["model"], parratt(Q, _rows(X, XI)),
                               rtol=1e-10, atol=0)
    assert [c["set"] for c in out["curves"]] == ["S1", "S1", "S2"]


def test_magnetism_of_one_data_set_does_not_reach_the_other() -> None:
    chans = [_chan("+", None), _chan("-", None), _chan(None, "S2")]
    a = evaluate_reflectivity(_params(), chans)["curves"]
    b = evaluate_reflectivity(_params(**{"L1.msld": 3.1e-6}), chans)["curves"]
    assert a[0]["model"] != b[0]["model"]
    assert a[2]["model"] == b[2]["model"]  # the X-ray set does not see msld, bit for bit


def test_the_structure_is_shared_and_fitted_from_both_radiations() -> None:
    truth = {"L1.thickness": 151.0, "L2.thickness": 207.0}
    rows = _rows(N, t1=151.0, t2=207.0)
    rx = parratt(Q, _rows(X, XI, 151.0, 207.0))
    rng = np.random.default_rng(5)
    rp = parratt(Q, rows, 1, [0.0, N["m"], 0.0, 0.0])
    rm = parratt(Q, rows, -1, [0.0, N["m"], 0.0, 0.0])
    data = [rp * (1 + 0.01 * rng.standard_normal(Q.size)), rm * (1 + 0.01 * rng.standard_normal(
        Q.size)), rx * (1 + 0.01 * rng.standard_normal(Q.size))]
    chans = [{**_chan(s, st, d), "dr": (0.01 * d).tolist()}
             for (s, st), d in zip((("+", None), ("-", None), (None, "S2")), data, strict=True)]
    free = [{**p, "vary": True, "min": p["value"] * 0.7, "max": p["value"] * 1.3}
            if p["name"] in ("L1.thickness", "L2.thickness") else p for p in _params()]
    fit = fit_reflectivity(free, chans)
    by = {p["name"]: p for p in fit["parameters"]}
    for n, t in truth.items():
        assert abs(by[n]["value"] - t) < 3 * by[n]["stderr"] + 0.5, (n, by[n])
    assert {s["set"] for s in fit["sets"]} == {"S1", "S2"}


def test_a_magnetic_value_cannot_be_fitted_in_a_data_set_without_a_polarised_curve() -> None:
    p = _params() + [{"name": "S2.L1.msld", "value": 1e-6, "vary": True, "min": 0.0, "max": 2e-6}]
    with pytest.raises(ValueError, match="polarised"):
        fit_reflectivity(p, [_chan("+", None), _chan(None, "S2")], max_nfev=2)
