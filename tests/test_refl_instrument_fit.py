"""What the data cannot say about an angle offset or a sample broadening, reported by the fit.

Measured on simulated data (the same seeds each run): a 30 A film measured to 1 degree has no
fringes, and the offset, the thickness and the scale of the curve move together (correlations
-0.998, -0.985, +0.993): the three are reported as not determined, with no error bar. A 300 A
film measured to 3 degrees has fringes, and the same three are determined (offset error
0.0006 degrees, correlation of offset and thickness about -0.7). The broadening and the
roughness did not move together in any of 27 simulated curves (largest correlation 0.59):
a measured resolution already present in the data does not hide the added broadening, and the
roughness acts on the high-Q tail, not on the width. The marking of such a pair (a correlation
of 0.99 or more) is tested on a correlation matrix. A broadening that is too small for the
data to see is reported by ``calc.refl_errors`` (an error beyond its range).
"""

from __future__ import annotations

from typing import Any

import numpy as np

from _refl_recovery import LAM, _data, _film, _p, _q
from quantized.calc.refl_fit import fit_reflectivity
from quantized.calc.refl_instrument import instrument_notes
from quantized.calc.refl_model import ReflChannel, ReflParams


def _fit(thick: float, theta_max: float, free: tuple[str, ...], n: int = 60,
         width: float = 0.0) -> dict[str, Any]:
    truth = [*_film(thick, ("t",) if "t" in free else ()),
             _p("scale", 1.0, vary="k" in free, min=0.5, max=1.5),
             _p("theta_offset", 0.03, vary="o" in free, min=-0.2, max=0.2),
             _p("sample_broadening", width, vary="w" in free, min=-0.2, max=0.2)]
    q = _q(theta_max, n)
    chan = {"q": q.tolist(), "r": [], "dq": (0.03 * q + 3e-4).tolist(), "wavelength": LAM,
            "angular_divergence": 0.02}
    data = _data(truth, [chan], 1)
    start = [{**p, "value": {"theta_offset": 0.01, "sample_broadening": 0.01 if "w" in free
                             else 0.0}.get(p["name"], p["value"])} for p in truth]
    return fit_reflectivity(start, data, max_nfev=300)


def test_a_film_without_fringes_cannot_tell_offset_thickness_and_scale_apart() -> None:
    out = _fit(30.0, 1.0, ("t", "k", "o"))
    by = {p["name"]: p for p in out["parameters"]}
    for n in ("L1.thickness", "scale", "theta_offset"):
        assert by[n]["not_determined"] and by[n]["stderr"] is None, n
    assert any("cannot tell theta_offset apart from" in w for w in out["warnings"])
    c = np.array(out["correlation"], dtype=float)
    assert np.all(np.abs(c[np.triu_indices(3, 1)]) > 0.98)


def test_a_film_with_fringes_over_the_whole_range_determines_them() -> None:
    out = _fit(300.0, 3.0, ("t", "k", "o"), n=120)
    by = {p["name"]: p for p in out["parameters"]}
    for n in ("L1.thickness", "scale", "theta_offset"):
        assert not by[n]["not_determined"] and by[n]["stderr"], n
    assert by["theta_offset"]["stderr"] < 0.003
    assert abs(by["theta_offset"]["value"] - 0.03) < 4 * by["theta_offset"]["stderr"]
    assert not any("cannot tell" in w for w in out["warnings"])


def test_an_offset_with_a_known_thickness_is_determined_even_without_fringes() -> None:
    out = _fit(30.0, 1.0, ("k", "o"))
    by = {p["name"]: p for p in out["parameters"]}
    assert not by["theta_offset"]["not_determined"] and by["theta_offset"]["stderr"]


def test_a_broadening_and_a_roughness_are_told_apart_by_real_data() -> None:
    """Over 27 simulated curves (angles to 0.8, 1.5 and 3 degrees, films of 30, 100 and 300 A,
    resolutions of 1, 3 and 8 % of Q) their correlation never passed 0.59, and both kept
    their error bars; here one of them."""
    truth = [{**p, "vary": True, "min": 0.5, "max": 15.0} if p["name"] == "L1.roughness" else p
             for p in [*_film(100.0), _p("sample_broadening", 0.03, vary=True, min=-0.2, max=0.2)]]
    q = _q(1.5, 80)
    chan = {"q": q.tolist(), "r": [], "dq": (0.03 * q + 3e-4).tolist(), "wavelength": LAM,
            "angular_divergence": 0.02}
    start = [{**p, "value": 0.015} if p["name"] == "sample_broadening" else p for p in truth]
    out = fit_reflectivity(start, _data(truth, [chan], 4), max_nfev=300)
    by = {p["name"]: p for p in out["parameters"]}
    assert all(not by[n]["not_determined"] and by[n]["stderr"] for n in
               ("L1.roughness", "sample_broadening"))
    assert abs(np.array(out["correlation"], dtype=float)[0][1]) < 0.7


def test_a_broadening_that_moves_with_a_roughness_would_be_marked() -> None:
    """The marking itself, on a correlation matrix: broadening and roughness at 0.995 are one
    unknown, and a thickness the broadening is unrelated to is left alone."""
    params = ReflParams([_p("L1.thickness", 100.0, vary=True, min=50, max=150),
                         _p("L1.roughness", 5.0, vary=True, min=1, max=9),
                         _p("sample_broadening", 0.03, vary=True, min=0, max=0.1)])
    chans = [ReflChannel({"q": [0.01, 0.02], "r": [1.0, 1.0], "wavelength": 4.75,
                          "angular_divergence": 0.02}, 0)]
    corr = [[1.0, 0.1, 0.2], [0.1, 1.0, 0.995], [0.2, 0.995, 1.0]]
    notes, idx = instrument_notes(params, chans, corr)
    assert idx == {1, 2} and "sample_broadening apart from L1.roughness" in notes[0]
    assert instrument_notes(params, chans, [[1, 0.1, 0.2], [0.1, 1, 0.5], [0.2, 0.5, 1]]) == (
        [], set())
