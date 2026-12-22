"""Two magnetic domains in a fit: recovery from noisy data, and what the data cannot say.

Recovery is checked over 100 seeds (the pulls of every parameter the data fix); the
degeneracies are exact properties of the model, so they are proved on it and then seen in
the fit's warnings and withheld error bars (``calc.refl_domain``).
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_domain import domain_ties
from quantized.calc.refl_fit import fit_reflectivity, model_curves
from quantized.calc.refl_spinflip import cross_sections

XS = {"++": "+", "+-": "+-", "-+": "-+", "--": "-"}


def _first(vary: bool, start: dict[str, float] | None = None) -> list[dict[str, Any]]:
    s = {"t": 300.0, "sld": 4e-6, "m": 1.5e-6, **(start or {})}
    return [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": s["t"], "vary": vary, "min": 200, "max": 400},
        {"name": "L1.sld", "value": s["sld"], "vary": vary, "min": 3e-6, "max": 5e-6},
        {"name": "L1.roughness", "value": 5.0},
        {"name": "L1.msld", "value": s["m"], "vary": vary, "min": 0.5e-6, "max": 2.5e-6},
        {"name": "L1.mangle", "value": 0.0},
        {"name": "L2.sld", "value": 2.07e-6},
        {"name": "L2.roughness", "value": 3.0},
    ]


def _domains(vary: bool, *, a: tuple[float, bool] = (0.0, False), b: tuple[float, bool],
             share: tuple[float, float, float], b_thickness: tuple[float, bool] | None = None,
             start: dict[str, float] | None = None, angle_bounds: tuple[float, float] = (0, 180)
             ) -> list[dict[str, Any]]:
    """Same layers in both domains (every B field tied) except the angles, the share and,
    when given, the second thickness."""
    first = _first(vary, start)
    second = domain_ties(first, share=share[0])
    for p in first:
        if p["name"] == "L1.mangle":
            p.update(value=a[0], vary=vary and a[1], min=angle_bounds[0], max=angle_bounds[1])
    for p in second:
        if p["name"] == "B.L1.mangle":
            p.update(value=b[0], vary=vary and b[1], min=angle_bounds[0], max=angle_bounds[1])
        elif p["name"] == "mix.fraction":
            p.update(value=share[0], vary=vary, min=share[1], max=share[2])
        elif p["name"] == "B.L1.thickness" and b_thickness:
            p.update(value=b_thickness[0], vary=vary and b_thickness[1], tie=None, min=150,
                     max=330)
    return first + second


def _data(truth: list[dict[str, Any]], seed: int, n: int = 70) -> list[dict[str, Any]]:
    rng = np.random.default_rng(seed)
    q = np.geomspace(0.01, 0.2, n)
    out = []
    for c, r in zip(XS, model_curves(truth, q.tolist(), list(XS.values()), resolution=0.02),
                    strict=True):
        dr = 0.03 * r + 1e-6
        out.append({"q": q.tolist(), "r": (r + rng.normal(0, 1, n) * dr).tolist(),
                    "dr": dr.tolist(), "spin": XS[c], "resolution": 0.02, "label": c})
    return out


_START = {"t": 280.0, "sld": 4.2e-6, "m": 1.2e-6}


def test_domain_ties_leave_the_angle_and_the_share_as_the_only_new_unknowns() -> None:
    p = _domains(True, b=(70.0, True), share=(0.4, 0.0, 1.0))
    free = [x["name"] for x in p if x.get("vary") and not x.get("tie")]
    assert free == ["L1.thickness", "L1.sld", "L1.msld", "B.L1.mangle", "mix.fraction"]


def test_recovery_of_two_domains_over_100_seeds() -> None:
    """A domain along the field and one at 70 degrees (the real YIG/Co shape): pulls of all
    five free parameters are unbiased with unit scatter. (500 seeds, measured 2026-12-21:
    mean pulls within 1.1 standard errors of zero, scatter 0.97 to 1.03.)"""
    truth = _domains(False, b=(70.0, False), share=(0.4, 0.0, 1.0))
    pulls: dict[str, list[float]] = {}
    for k in range(100):
        fit = fit_reflectivity(
            _domains(True, b=(55.0, True), share=(0.3, 0.0, 1.0), start=_START),
            _data(truth, 5000 + k))
        by = {p["name"]: p for p in fit["parameters"]}
        truth_v = {p["name"]: p["value"] for p in truth}
        for name in fit["free"]:
            assert by[name]["stderr"] and not by[name]["not_determined"], (k, name)
            pulls.setdefault(name, []).append((by[name]["value"] - truth_v[name])
                                              / by[name]["stderr"])
    assert set(pulls) == {"L1.thickness", "L1.sld", "L1.msld", "B.L1.mangle", "mix.fraction"}
    for name, v in pulls.items():
        a = np.asarray(v)
        assert abs(a.mean()) * np.sqrt(a.size) < 3.0, (name, a.mean())  # about 3 standard errors
        assert 0.8 < float(np.sqrt(np.mean(a**2))) < 1.25, name


def test_one_magnetic_layer_gives_intensities_quadratic_in_the_cosine_of_the_angle() -> None:
    """The reason two angles and a share cannot all be fitted: a, b, c per channel."""
    q = np.linspace(0.01, 0.2, 30)
    rows = [[0, 0, 0, 0], [300, 4e-6, 0, 5], [0, 2.07e-6, 0, 3]]
    phi = np.array([10, 30, 55, 80, 100, 125, 150, 170.0])
    r = np.array([cross_sections(q, rows, [0, 1.5e-6, 0], [0, p, 0]) for p in phi])
    c = np.cos(np.radians(phi))
    design = np.c_[np.ones_like(c), c, c * c]
    for ch in range(4):
        coef, *_ = np.linalg.lstsq(design, r[:, ch, :], rcond=None)
        assert np.abs(design @ coef - r[:, ch, :]).max() < 1e-12


def test_two_free_angles_and_a_share_over_the_same_layers_are_not_determined() -> None:
    truth = _domains(False, a=(25.0, False), b=(100.0, False), share=(0.35, 0.0, 1.0))
    start = _domains(True, a=(40.0, True), b=(80.0, True), share=(0.3, 0.0, 1.0), start=_START)
    fit = fit_reflectivity(start, _data(truth, 1))
    by = {p["name"]: p for p in fit["parameters"]}
    for name in ("L1.mangle", "B.L1.mangle", "mix.fraction"):
        assert by[name]["stderr"] is None and by[name]["not_determined"], name
    for name in ("L1.thickness", "L1.sld", "L1.msld"):  # what the data do fix keeps its bar
        assert by[name]["stderr"] and not by[name]["not_determined"], name
    assert any("cannot all be fitted" in w for w in fit["warnings"])


def test_the_stack_swap_is_reported_and_bounding_the_share_removes_it() -> None:
    truth = _domains(False, a=(25.0, False), b=(100.0, False), share=(0.35, 0.0, 1.0),
                     b_thickness=(240.0, False))
    data = _data(truth, 3)
    both = _domains(True, a=(40.0, True), b=(80.0, True), share=(0.3, 0.0, 1.0),
                    b_thickness=(225.0, True), start=_START)
    fit = fit_reflectivity(both, data)
    swap = [w for w in fit["warnings"] if "trade places" in w]
    assert swap and "no error reported for the share" in swap[0]
    by = {p["name"]: p for p in fit["parameters"]}
    for name in ("mix.fraction", "L1.mangle", "B.L1.mangle", "L1.thickness", "B.L1.thickness"):
        assert by[name]["stderr"] is None and by[name]["not_determined"], name
    assert by["L1.msld"]["stderr"]  # shared by both stacks: not swapped
    # the share bounded to one side of 50 % names the minority domain: no second solution
    one_side = _domains(True, a=(40.0, True), b=(80.0, True), share=(0.3, 0.0, 0.5),
                        b_thickness=(225.0, True), start=_START)
    fit = fit_reflectivity(one_side, data)
    assert not any("trade places" in w for w in fit["warnings"])
    assert all(p["stderr"] for p in fit["parameters"] if p["vary"]), fit["warnings"]
    by = {p["name"]: p for p in fit["parameters"]}
    assert abs(by["mix.fraction"]["value"] - 0.35) < 4 * by["mix.fraction"]["stderr"]


def test_a_fixed_angle_in_one_domain_breaks_the_swap() -> None:
    truth = _domains(False, a=(0.0, False), b=(70.0, False), share=(0.4, 0.0, 1.0),
                     b_thickness=(240.0, False))
    fit = fit_reflectivity(_domains(True, b=(55.0, True), share=(0.3, 0.0, 1.0),
                                    b_thickness=(225.0, True), start=_START), _data(truth, 4))
    assert not any("trade places" in w for w in fit["warnings"])


def test_the_sign_of_each_domains_angle_is_reported_separately() -> None:
    truth = _domains(False, a=(25.0, False), b=(100.0, False), share=(0.35, 0.0, 0.5),
                     b_thickness=(240.0, False))
    free = _domains(True, a=(40.0, True), b=(80.0, True), share=(0.3, 0.0, 0.5),
                    b_thickness=(225.0, True), start=_START, angle_bounds=(-180, 180))
    fit = fit_reflectivity(free, _data(truth, 5))
    signs = [w for w in fit["warnings"] if "sign of the angles" in w]
    assert len(signs) == 2
    assert any("first stack (L1.mangle)" in w for w in signs)
    assert any("second stack (B.L1.mangle)" in w for w in signs)


def test_opposite_angle_domains_leave_the_share_unfixed() -> None:
    """+angle and -angle of the same layers are one stack: the share has no effect."""
    one = _domains(False, a=(35.0, False), b=(-35.0, False), share=(0.1, 0.0, 1.0))
    other = _domains(False, a=(35.0, False), b=(-35.0, False), share=(0.7, 0.0, 1.0))
    q = np.linspace(0.01, 0.2, 40).tolist()
    np.testing.assert_allclose(model_curves(one, q, ["+-", "+"]),
                               model_curves(other, q, ["+-", "+"]), rtol=1e-9, atol=1e-18)


def test_the_response_names_both_stacks_in_the_magnetic_profiles() -> None:
    truth = _domains(False, b=(70.0, False), share=(0.4, 0.0, 1.0))
    fit = fit_reflectivity(_domains(True, b=(55.0, True), share=(0.3, 0.0, 1.0),
                                                start=_START), _data(truth, 7))
    prof = fit["magnetic_profiles"]
    assert [p["stack"][:7] for p in prof] == ["stack 1", "stack 2"]
    assert prof[0]["z"] == prof[1]["z"]  # one depth axis
    angles = {p["stack"][:7]: {a for a in p["angle"] if a is not None} for p in prof}
    assert angles["stack 1"] == {0.0} and len(angles["stack 2"]) == 1
    assert 60 < next(iter(angles["stack 2"])) < 80


@pytest.mark.parametrize("share", [0.0, 1.0])
def test_a_share_at_the_ends_is_one_stack_in_the_fit_too(share: float) -> None:
    p = _domains(False, a=(20.0, False), b=(80.0, False), share=(share, 0.0, 1.0))
    q = np.linspace(0.01, 0.2, 30).tolist()
    mixed = model_curves(p, q, ["+-", "+"])
    alone_angle = 80.0 if share == 1.0 else 20.0
    single = [x for x in _domains(False, a=(alone_angle, False), b=(0.0, False),
                                  share=(0.0, 0.0, 1.0)) if not x["name"].startswith(("B.", "mix"))]
    for m, s in zip(mixed, model_curves(single, q, ["+-", "+"]), strict=True):
        assert np.array_equal(m, s)
