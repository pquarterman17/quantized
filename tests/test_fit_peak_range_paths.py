"""The peak-range note on every peak-fit path (calc.fit_peak_range_paths).

Each path is judged per peak against THAT fit's x range, with a flagged case and a good case
that must stay silent. The fit itself (exitFlag, warnings, parameters) is never touched.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from _per_test_rng import per_test_rng
from quantized.app import app
from quantized.calc.batch_fit import batch_fit
from quantized.calc.fit_models import FIT_MODELS, evaluate
from quantized.calc.fit_peak_range import PEAK_SPECS, peak_notes_from_names

client = TestClient(app)
RNG = per_test_rng(7)
X = np.linspace(0, 10, 201)


def _line() -> np.ndarray:
    return 3 + 2 * X + RNG.normal(0, 0.1, X.size)


def _peak(c: float = 5.0, s: float = 0.6, h: float = 40.0) -> np.ndarray:
    return h * np.exp(-0.5 * ((X - c) / s) ** 2) + 2 + RNG.normal(0, 0.4, X.size)


def _codes(notes: list[dict[str, Any]]) -> set[str]:
    return {n["code"] for n in notes}


def _post(path: str, body: dict[str, Any]) -> dict[str, Any]:
    r = client.post(path, json=body)
    assert r.status_code == 200, r.text
    out: dict[str, Any] = r.json()
    return out


# -- the per-model width table: every FWHM factor is checked against the model itself ------------


def _numeric_fwhm(model: str, params: list[float], names: list[str]) -> float:
    xs = np.linspace(-200, 200, 400_001)
    c = names.index(PEAK_SPECS[model][0])
    p = np.array(params, dtype=float)
    p[c] = 0.0
    y = np.asarray(evaluate(model, xs, p), dtype=float)
    above = xs[y - y.min() >= 0.5 * (y.max() - y.min())]
    return float(above.max() - above.min())


@pytest.mark.parametrize("model", [m for m, (_, w) in PEAK_SPECS.items() if w and len(w) == 1])
def test_width_factor_is_the_models_real_fwhm(model: str) -> None:
    names = list(FIT_MODELS[model]["paramNames"])
    p0 = [float(v) for v in FIT_MODELS[model]["p0"]]
    ((wname, factor),) = PEAK_SPECS[model][1].items()
    p = list(p0)
    p[names.index(wname)] = 2.0
    for i, n in enumerate(names):
        if n in ("y0", "x0"):
            p[i] = 0.0
        if n in ("A", "H"):
            p[i] = 10.0
        if n in ("mu", "η"):
            p[i] = 0.5 if model in ("Pseudo-Voigt", "PsdVoigt1") else p[i]
    pure = model not in (
        "Pseudo-Voigt",
        "PsdVoigt1",
    )  # mixed shapes: FWHM is the same by construction
    if pure:
        assert _numeric_fwhm(model, p, names) == pytest.approx(factor * 2.0, rel=2e-3)
    else:  # both pure limits share the FWHM, so the factor must hold at eta/mu 0.5 too
        assert _numeric_fwhm(model, p, names) == pytest.approx(factor * 2.0, rel=2e-2)


def test_non_peak_models_are_never_judged() -> None:
    for m in ("Logistic", "Tanh", "Sine", "SLogistic1", "Power1", "ExpGrowDec", "Linear"):
        names = list(FIT_MODELS[m]["paramNames"])
        assert peak_notes_from_names(names, [1e6] * len(names), 0.0, 1.0, model=m) == []


# -- 1. Quick Fit: the gadget posts the ROI rows to /api/fitting/fit ----------------------------


def test_quick_fit_judges_the_roi_it_posts() -> None:
    roi = (X >= 4.0) & (X <= 6.0)
    y = _peak()
    out = _post(
        "/api/fitting/fit", {"model": "Gaussian", "x": X[roi].tolist(), "y": y[roi].tolist()}
    )
    assert "peakRangeNotes" not in out  # a good peak inside the ROI
    far = (X >= 0.0) & (X <= 2.0)  # an ROI that holds only the foot of the peak at 5
    out2 = _post(
        "/api/fitting/fit", {"model": "Gaussian", "x": X[far].tolist(), "y": _line()[far].tolist()}
    )
    assert any(
        "outside the fitted range (0 to 2)" in n["text"] for n in out2.get("peakRangeNotes", [])
    )


# -- 2. the equation route: no named centre, so nothing is judged --------------------------------


def test_equation_fit_is_not_judged() -> None:
    out = _post(
        "/api/fitting/equation/fit",
        {
            "equation": "A*exp(-(x-mu)^2/(2*s^2))",
            "x": X.tolist(),
            "y": _line().tolist(),
        },
    )
    assert "peakRangeNotes" not in out


# -- 3. batch fit (calc): one list per dataset, aligned ------------------------------------------


def test_batch_fit_notes_are_aligned_per_dataset() -> None:
    sets = [(X, _peak()), (X, _line()), (X, _peak(c=4.0))]
    p0 = [float(v) for v in FIT_MODELS["Gaussian"]["p0"]]
    out = batch_fit(sets, lambda x, p: evaluate("Gaussian", x, p), p0, model_name="Gaussian")
    notes = out["peakRangeNotes"]
    assert len(notes) == 3
    assert notes[0] == [] and notes[2] == []
    assert notes[1] and _codes(notes[1]) <= {"peak-centre-outside-range", "peak-wider-than-range"}
    assert len(out["converged"]) == 3


def test_batch_fit_judges_the_restricted_x_range() -> None:
    p0 = [float(v) for v in FIT_MODELS["Gaussian"]["p0"]]
    out = batch_fit(
        [(X, _line())],
        lambda x, p: evaluate("Gaussian", x, p),
        p0,
        model_name="Gaussian",
        x_range=[2.0, 4.0],
    )
    assert any("(2 to 4)" in n["text"] for n in out["peakRangeNotes"][0])


# -- 4. global fit: per dataset, shared or local -------------------------------------------------


def _gseries(ys: list[np.ndarray]) -> list[dict[str, Any]]:
    return [{"x": X.tolist(), "y": y.tolist()} for y in ys]


def test_global_fit_good_peaks_have_no_note() -> None:
    out = _post(
        "/api/fitting/global",
        {
            "model": "Gaussian",
            "datasets": _gseries([_peak(), _peak(s=0.7)]),
            "constraints": [{"param_name": "μ", "datasets": [0, 1]}],
        },
    )
    assert "peakRangeNotes" not in out


def test_global_fit_flags_only_the_dataset_with_the_stray_peak() -> None:
    out = _post(
        "/api/fitting/global",
        {
            "model": "Gaussian",
            "datasets": _gseries([_peak(), _line()]),
        },
    )
    notes = out["peakRangeNotes"]
    assert notes and {n["dataset"] for n in notes} == {1}
    assert notes[0]["text"].startswith("Dataset 2:")
    assert out["exitFlag"] in (0, 1)  # present and untouched by the note


def test_global_fit_with_per_dataset_models_judges_registry_models_only() -> None:
    out = _post(
        "/api/fitting/global",
        {
            "dataset_models": [{"model": "Gaussian"}, {"equation": "a*x+b", "p0": [1.0, 1.0]}],
            "datasets": _gseries([_line(), _line()]),
        },
    )
    assert {n["dataset"] for n in out.get("peakRangeNotes", [])} <= {0}


# -- 5. compare datasets ------------------------------------------------------------------------


def test_compare_datasets_notes_sit_on_each_fit() -> None:
    good = _post(
        "/api/fitting/compare-datasets",
        {
            "model": "Gaussian",
            "datasets": _gseries([_peak(), _peak(c=5.2)]),
            "constraints": [{"param_name": "σ", "datasets": [0, 1]}],
        },
    )
    assert "peakRangeNotes" not in good["sharedFit"] and "peakRangeNotes" not in good["separateFit"]
    bad = _post(
        "/api/fitting/compare-datasets",
        {
            "model": "Gaussian",
            "datasets": _gseries([_peak(), _line()]),
            "constraints": [{"param_name": "σ", "datasets": [0, 1]}],
        },
    )
    assert any(n["dataset"] == 1 for n in bad["separateFit"]["peakRangeNotes"])


# -- 6. the peak workshop -----------------------------------------------------------------------


def test_single_peak_fit_good_and_window_judged() -> None:
    good = _post(
        "/api/peaks/fit",
        {
            "x": X.tolist(),
            "y": _peak().tolist(),
            "x_lo": 3.0,
            "x_hi": 7.0,
            "seed_center": 5.0,
            "model": "Gaussian",
        },
    )
    assert good["success"] and "peakRangeNotes" not in good


def test_single_peak_fit_wider_than_its_window_is_noted() -> None:
    # A broad hump (FWHM 8) fitted in a 2-wide window: the window cannot hold the peak.
    y = 30 * np.exp(-4 * math.log(2) * ((X - 5) / 8.0) ** 2) + RNG.normal(0, 0.05, X.size)
    out = _post(
        "/api/peaks/fit",
        {
            "x": X.tolist(),
            "y": y.tolist(),
            "x_lo": 4.0,
            "x_hi": 6.0,
            "seed_center": 5.0,
            "model": "Gaussian",
        },
    )
    if out["success"]:  # the fit may instead refuse (fwhm-too-wide): then there is nothing to judge
        assert "peak-wider-than-range" in _codes(out.get("peakRangeNotes", []))


def test_single_peak_notes_judge_the_window_and_skip_failed_fits() -> None:
    from quantized.calc.fit_peak_range_paths import single_peak_notes

    ok = {"success": True, "center": 5.0, "fwhm": 9.0}
    assert _codes(single_peak_notes(ok, X, 4.0, 6.0)) == {"peak-wider-than-range"}
    assert single_peak_notes({**ok, "fwhm": 0.5}, X, 4.0, 6.0) == []
    assert _codes(single_peak_notes({**ok, "center": 8.0, "fwhm": 0.5}, X, 4.0, 6.0)) == {
        "peak-centre-outside-range"
    }
    assert single_peak_notes({"success": False, "center": math.nan}, X, 4.0, 6.0) == []


def test_multi_peak_fit_good_has_no_note() -> None:
    y = _peak(c=3.0) + (_peak(c=7.0) - 2)
    out = _post(
        "/api/peaks/fit-multi",
        {
            "x": X.tolist(),
            "y": y.tolist(),
            "model": "Gaussian",
            "peaks": [
                {"center": 3.0, "fwhm": 1.4, "height": 38.0},
                {"center": 7.0, "fwhm": 1.4, "height": 38.0},
            ],
        },
    )
    assert "peakRangeNotes" not in out


def test_multi_peak_note_names_the_peak() -> None:
    from quantized.calc.fit_peak_range_paths import multi_peak_notes

    res = {"peaks": [{"center": 5.0, "fwhm": 1.0}, {"center": 343.0, "fwhm": 2.0}]}
    notes = multi_peak_notes(res, X)
    assert [n["peak"] for n in notes] == ["2"] and notes[0]["text"].startswith(
        "The fitted peak centre (343) of peak 2 is outside"
    )


def _model_item(y: np.ndarray, c0: float) -> dict[str, Any]:
    return {
        "x": X.tolist(),
        "y": y.tolist(),
        "shapes": ["gaussian"],
        "background": "constant",
        "parameters": [
            {"name": "p0.center", "value": c0, "vary": True},
            {"name": "p0.height", "value": 20.0, "vary": True},
            {"name": "p0.fwhm", "value": 1.4, "vary": True},
            {"name": "bg.c0", "value": 1.0, "vary": True},
        ],
    }


def test_model_fit_good_and_stray() -> None:
    good = _post("/api/peaks/model-fit", _model_item(_peak(), 5.2))
    assert good["peak_range_notes"] == [] and good["success"]
    wide = _model_item(
        30 * np.exp(-4 * math.log(2) * ((X - 5) / 40.0) ** 2) + RNG.normal(0, 0.05, X.size), 5.0
    )
    wide["parameters"][2]["value"] = 30.0
    out = _post("/api/peaks/model-fit", wide)
    assert out["peaks"][0]["fwhm"] > 10
    assert "peak-wider-than-range" in _codes(out["peak_range_notes"])
    assert out["peak_range_notes"][0]["peak"] == out["peaks"][0]["id"]


def test_model_fit_batch_rows_carry_the_notes() -> None:
    from quantized.calc.peak_model_batch import fit_peak_model_batch

    rows = fit_peak_model_batch([{"id": "ok", **_model_item(_peak(), 5.2)}])["rows"]
    assert rows[0]["status"] == "ok" and rows[0]["fit"]["peak_range_notes"] == []


# -- false-positive sweep: realistic good peaks never get a note ---------------------------------


@pytest.mark.parametrize("model", ["Gaussian", "Lorentzian", "Pseudo-Voigt"])
def test_no_false_positive_on_realistic_peaks(model: str) -> None:
    flagged = 0
    for seed in range(40):
        rng = np.random.default_rng(seed)
        c = rng.uniform(2.5, 7.5)
        w = rng.uniform(0.3, 1.2)
        base = {
            "Gaussian": np.exp(-0.5 * ((X - c) / w) ** 2),
            "Lorentzian": 1 / (1 + ((X - c) / w) ** 2),
            "Pseudo-Voigt": 0.5 * np.exp(-0.5 * ((X - c) / w) ** 2)
            + 0.5 / (1 + ((X - c) / w) ** 2),
        }[model]
        y = 50 * base + 3 + rng.normal(0, 0.8, X.size)
        out = _post("/api/fitting/fit", {"model": model, "x": X.tolist(), "y": y.tolist()})
        flagged += "peakRangeNotes" in out
    assert flagged == 0
