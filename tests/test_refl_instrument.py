"""Angle offset and sample broadening per data set (``calc.refl_instrument``).

The oracle is refl1d (``golden/refl_instrument_refl1d.json``, frozen by
``tools/freeze_refl_instrument_fixture.py`` with the refl1d commit): with the refl1d-style
smearing option the curves agree to 1e-8, for the offset (both signs), the broadening, both
together, and one magnetic film in two fields with an offset and a broadening on the second.
The definitions are also checked by hand: the offset as the model at ``4 pi sin(theta + o) /
lambda``, the broadening as the resolution ``sqrt(dQ^2 + (4 pi cos(theta) / lambda)^2 (2 w' dT'
+ w'^2))`` typed out as a plain ``dq`` column.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from _refl_sets_synth import parratt
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity

DOC = json.loads((Path(__file__).parent / "golden" / "refl_instrument_refl1d.json")
                 .read_text(encoding="utf8"))
SIGMA = 1.0 / (2.0 * math.sqrt(2.0 * math.log(2.0)))
FILM = [{"name": "L0.sld", "value": 0.0}, {"name": "L1.thickness", "value": 300.0},
        {"name": "L1.sld", "value": 4.0e-6}, {"name": "L1.isld", "value": 1.0e-7},
        {"name": "L1.roughness", "value": 5.0}, {"name": "L2.sld", "value": 2.07e-6},
        {"name": "L2.roughness", "value": 3.0}]


def _chan(s: dict[str, Any], spin: str | None = None, **kw: Any) -> dict[str, Any]:
    n = len(s["q"])
    return {"q": s["q"], "r": [1.0] * n, "dr": [1.0] * n, "dq": s["dq"], "spin": spin,
            "wavelength": s["wavelength"], "angular_divergence": s["divergence"], **kw}


def _model(params: list[dict[str, Any]], chans: list[dict[str, Any]]) -> list[np.ndarray]:
    out = evaluate_reflectivity(params, chans)
    return [np.array(c["model"]) for c in out["curves"]]


def _params(f: dict[str, Any], inst: list[tuple[str, float]], msld: float = 0.0
            ) -> list[dict[str, Any]]:
    p = [{**x} for x in FILM]
    p[1]["value"], p[2]["value"], p[3]["value"] = f["d"], f["sld"] * 1e-6, f["isld"] * 1e-6
    p[4]["value"], p[6]["value"] = f["sig"], f["sub_sig"]
    if msld:
        p.append({"name": "L1.msld", "value": msld})
    return p + [{"name": n, "value": v} for n, v in inst]


@pytest.mark.parametrize("case", sorted(DOC["cases"]))
def test_curves_agree_with_refl1d_when_smeared_the_way_refl1d_does(case: str) -> None:
    c = DOC["cases"][case]
    worst = 0.0
    for s in c["sets"]:
        params = _params(c["film"], [("theta_offset", s["offset"]),
                                     ("sample_broadening", s["broadening"])], s["m"] * 1e-6)
        for xs, ref in s["r"].items():
            spin = {"++": "+", "--": "-", "": None}[xs]
            got = _model(params, [_chan(s, spin, smearing="data_points")])[0]
            np.testing.assert_allclose(got, ref, rtol=1e-8, atol=0)
            worst = max(worst, float(np.max(np.abs(got / np.array(ref) - 1))))
    assert worst < 1e-8


def test_the_fixture_carries_the_commit_and_real_effects() -> None:
    assert len(DOC["refl1d_commit"]) == 40
    flat = DOC["cases"]["offset_positive"]["sets"][0]
    base = _model(_params(DOC["cases"]["offset_positive"]["film"], []),
                  [_chan(flat, smearing="data_points")])[0]
    assert np.max(np.abs(base / np.array(flat["r"][""]) - 1)) > 0.05  # the offset matters


def test_the_offset_is_the_model_at_the_shifted_angle() -> None:
    lam, o = 4.75, 0.05
    theta = np.linspace(0.4, 3.0, 50)
    q = 4 * math.pi * np.sin(np.radians(theta)) / lam
    rows = [[0, 0, 0, 0], [300.0, 4.0e-6, 1e-7, 5.0], [0, 2.07e-6, 0, 3.0]]
    shifted = 4 * math.pi * np.sin(np.radians(theta + o)) / lam
    chan = {"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "wavelength": lam}
    got = _model(_params(DOC["cases"]["offset_positive"]["film"], [("theta_offset", o)]),
                 [chan])[0]
    np.testing.assert_allclose(got, parratt(shifted, rows), rtol=1e-10, atol=0)
    plus = _model(_params(DOC["cases"]["offset_positive"]["film"], [("theta_offset", -o)]),
                  [chan])[0]
    assert not np.allclose(plus, got, rtol=1e-3)  # the sign matters


def test_the_broadening_is_the_resolution_of_refl1ds_formula() -> None:
    s = DOC["cases"]["broadening"]["sets"][0]
    q, dq = np.array(s["q"]), np.array(s["dq"])
    lam, dt, w = s["wavelength"], s["divergence"], 0.03
    theta = np.arcsin(q * lam / (4 * math.pi))
    k = 4 * math.pi / lam * np.cos(theta)
    sd = np.sqrt(np.abs(dq**2 + k**2 * (2 * math.radians(w) * SIGMA * math.radians(dt) * SIGMA
                                          + (math.radians(w) * SIGMA) ** 2)))
    film = DOC["cases"]["broadening"]["film"]
    got = _model(_params(film, [("sample_broadening", w)]), [_chan(s)])[0]
    typed = {**_chan(s), "dq": sd.tolist()}
    typed.pop("wavelength"), typed.pop("angular_divergence")
    np.testing.assert_allclose(got, _model(_params(film, []), [typed])[0], rtol=1e-12, atol=0)


def test_a_scalar_resolution_is_the_data_resolution_not_the_shifted_one() -> None:
    """With an offset the resolution stays the data's own: ``dQ/Q`` times the nominal Q."""
    s = DOC["cases"]["offset_positive"]["sets"][0]
    q = np.array(s["q"])
    film = DOC["cases"]["offset_positive"]["film"]
    a = {**_chan(s), "resolution": 0.03}
    a.pop("dq")
    b = {**_chan(s), "dq": (0.03 * q).tolist()}
    p = _params(film, [("theta_offset", 0.05)])
    np.testing.assert_allclose(_model(p, [a])[0], _model(p, [b])[0], rtol=1e-12, atol=0)


@pytest.mark.parametrize("values", [[], [("theta_offset", 0.0), ("sample_broadening", 0.0)]])
def test_absent_or_zero_changes_nothing_bit_for_bit(values: list[tuple[str, float]]) -> None:
    s = DOC["cases"]["both"]["sets"][0]
    film = DOC["cases"]["both"]["film"]
    plain = {**_chan(s)}
    plain.pop("wavelength"), plain.pop("angular_divergence")
    for spin in (None, "+", "-"):
        ref = _model(_params(film, [], 1.2e-6 if spin else 0.0), [{**plain, "spin": spin}])[0]
        got = _model(_params(film, values, 1.2e-6 if spin else 0.0), [_chan(s, spin)])[0]
        assert np.array_equal(got, ref)


def test_a_value_used_without_a_wavelength_is_refused_in_one_sentence() -> None:
    s = DOC["cases"]["both"]["sets"][0]
    film = DOC["cases"]["both"]["film"]
    bare = {**_chan(s)}
    bare.pop("wavelength")
    with pytest.raises(ValueError, match=r"angle offset needs the wavelength"):
        evaluate_reflectivity(_params(film, [("theta_offset", 0.01)]), [bare])
    with pytest.raises(ValueError, match=r"sample broadening needs the wavelength"):
        evaluate_reflectivity(_params(film, [("sample_broadening", 0.01)]), [bare])
    free = _params(film, [("theta_offset", 0.0)])
    free[-1].update(vary=True, min=-0.1, max=0.1)
    with pytest.raises(ValueError, match="needs the wavelength"):
        fit_reflectivity(free, [bare])
    bare2 = {**_chan(s)}
    bare2.pop("angular_divergence")
    with pytest.raises(ValueError, match="angular divergence of the beam"):
        evaluate_reflectivity(_params(film, [("sample_broadening", 0.01)]), [bare2])
    far = {**_chan(s), "wavelength": 200.0}
    with pytest.raises(ValueError, match="beyond 4 pi / wavelength"):
        evaluate_reflectivity(_params(film, [("theta_offset", 0.01)]), [far])


def test_each_data_set_has_its_own_values_by_its_own_names() -> None:
    """Names are free like scale's; a tie makes two data sets share one."""
    s = DOC["cases"]["both"]["sets"][0]
    film = DOC["cases"]["both"]["film"]
    p = _params(film, [("off_a", 0.0), ("off_b", 0.06)])
    p.append({"name": "off_c", "value": 0.0, "tie": "off_b"})
    chans = [_chan(s, theta_offset="off_a"), _chan(s, theta_offset="off_b"),
             _chan(s, theta_offset="off_c")]
    a, b, c = _model(p, chans)
    assert np.array_equal(b, c)
    assert not np.allclose(a, b, rtol=1e-3)
    ref = _model(_params(film, [("theta_offset", 0.06)]), [_chan(s)])[0]
    np.testing.assert_allclose(b, ref, rtol=1e-12, atol=0)


def test_a_name_no_data_set_uses_is_refused() -> None:
    s = DOC["cases"]["both"]["sets"][0]
    with pytest.raises(ValueError, match="theta_off"):
        evaluate_reflectivity(_params(DOC["cases"]["both"]["film"], [("theta_off", 0.0)]),
                              [_chan(s)])
