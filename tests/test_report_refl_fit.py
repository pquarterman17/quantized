"""Reflectivity fit -> report (P2.2 slice 3): ``calc.report_emit.from_refl_fit``
and its ``/api/report/emit`` kind.

The frontend sends a saved fit record's result (``fit_reflectivity``'s dict
minus its curves) through the same emit route the peak tables use; these pin
what the report says: value and standard error per parameter with "—" where
the fit reports none, the objective under its honest label, points / free /
convergence, and the warnings.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.refl_fit import fit_reflectivity
from quantized.calc.report import validate_report
from quantized.calc.report_emit import from_refl_fit
from quantized.io.report_export import to_latex

client = TestClient(app)

FIXTURES = Path(__file__).parent / "fixtures" / "baselines"


def _p(name: str, value: float, stderr: float | None, *, vary: bool = True,
       tie: str | None = None, at_bound: bool = False) -> dict[str, Any]:
    return {"name": name, "value": value, "stderr": stderr, "vary": vary, "tie": tie,
            "at_bound": at_bound}


def _result(**over: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "parameters": [
            _p("L1.thickness", 187.5, 0.8),
            _p("L1.roughness", 15.0, None, at_bound=True),
            _p("L2.sld", 2.1e-5, None, vary=False),
            _p("L2.roughness", 15.0, None, vary=False, tie="L1.roughness"),
            _p("scale", 0.97, 0.01),
        ],
        "free": ["L1.thickness", "L1.roughness", "scale"],
        "correlation": [],
        "chi2": 12.0,
        "reduced_chi2": 1.25,
        "sum_sq_log": None,
        "reduced_sum_sq_log": None,
        "n_points": 60,
        "n_free": 3,
        "success": True,
        "message": "ftol satisfied",
        "n_evaluations": 42,
        "weighting": "dr",
        "warnings": ["parameters ended on a bound (errors not reported): L1.roughness"],
    }
    base.update(over)
    return base


def _blocks(sheet: dict[str, Any]) -> list[dict[str, Any]]:
    return [b for s in sheet["sections"] for b in s["blocks"]]


def _table(sheet: dict[str, Any]) -> dict[str, Any]:
    return next(b for b in _blocks(sheet) if b["type"] == "table")


def _texts(sheet: dict[str, Any]) -> list[str]:
    return [b["text"] for b in _blocks(sheet) if b["type"] == "text"]


def test_parameter_table_reports_value_stderr_and_a_dash_for_none() -> None:
    sheet = from_refl_fit(_result(), title="Reflectivity fit #2").to_dict()
    validate_report(sheet)
    table = _table(sheet)
    assert table["columns"] == ["Parameter", "Value", "Unit", "± stderr", "Status"]
    rows = {r[0]: r for r in table["rows"]}
    assert rows["L1.thickness"][1:] == [187.5, "Å", 0.8, "free"]
    assert rows["L1.roughness"][1:] == [15.0, "Å", "—", "at bound"]  # null stays "not reported"
    assert rows["L2.sld"][1:] == [2.1e-5, "1/Å²", "—", "fixed"]
    assert rows["L2.roughness"][4] == "tied to L1.roughness"
    assert rows["scale"][2] == ""  # no unit
    assert [r[0] for r in table["rows"]] == [p["name"] for p in _result()["parameters"]]


def test_a_parameter_the_data_do_not_determine_is_named_in_the_status() -> None:
    res = _result()
    for p in res["parameters"]:
        if p["name"] == "L1.roughness":
            p["not_determined"], p["at_bound"] = True, False
    rows = {r[0]: r for r in _table(from_refl_fit(res).to_dict())["rows"]}
    assert rows["L1.roughness"][4] == "not determined"


def test_stats_line_names_the_chi_square_only_for_dr_weighting() -> None:
    texts = _texts(from_refl_fit(_result()).to_dict())
    stats = "Reduced χ² = 1.25 · points = 60 · free parameters = 3 · "
    assert stats + "optimizer stopped normally: yes" in texts
    assert "Warning: parameters ended on a bound (errors not reported): L1.roughness" in texts
    assert "Optimizer: ftol satisfied" in texts

    log = _result(weighting="log", chi2=None, reduced_chi2=None, sum_sq_log=0.5,
                  reduced_sum_sq_log=0.0089, success=False, warnings=[])
    texts = _texts(from_refl_fit(log).to_dict())
    assert (
        "Reduced Σ(Δlog₁₀R)² = 0.0089 · points = 60 · free parameters = 3 · "
        "optimizer stopped normally: no"
    ) in texts
    assert not any("χ²" in t for t in texts)
    assert not any(t.startswith("Warning") for t in texts)


def test_a_missing_objective_reads_as_a_dash_not_zero() -> None:
    texts = _texts(from_refl_fit(_result(reduced_chi2=None)).to_dict())
    assert any(t.startswith("Reduced χ² = — ·") for t in texts)


def test_a_real_fit_result_reports_every_parameter() -> None:
    q, r, dr, dq = np.loadtxt(FIXTURES / "xrr_bilayer_kiessig.refl", comments="#").T
    params: list[dict[str, Any]] = [
        {"name": "L0.sld", "value": 0.0}, {"name": "L0.isld", "value": 0.0},
        {"name": "L1.thickness", "value": 295.0, "vary": True, "min": 250.0, "max": 350.0},
        {"name": "L1.sld", "value": 3.0e-6}, {"name": "L1.isld", "value": 0.05e-6},
        {"name": "L1.roughness", "value": 6.0},
        {"name": "L2.thickness", "value": 150.0}, {"name": "L2.sld", "value": 5.5e-6},
        {"name": "L2.isld", "value": 0.08e-6}, {"name": "L2.roughness", "value": 4.0},
        {"name": "L3.sld", "value": 2.07e-6}, {"name": "L3.isld", "value": 0.02e-6},
        {"name": "L3.roughness", "value": 3.0},
        {"name": "scale", "value": 1.0},
        {"name": "background", "value": 0.0, "vary": True, "min": 0.0, "max": 1e-4},
    ]
    channel = {"q": q, "r": r, "dr": dr, "dq": dq, "label": "xrr"}
    out = fit_reflectivity(params, [channel], max_nfev=60)
    out.pop("curves")
    out.pop("sld_profiles")
    sheet = from_refl_fit(out).to_dict()
    validate_report(sheet)
    rows = {row[0]: row for row in _table(sheet)["rows"]}
    assert set(rows) == {p["name"] for p in out["parameters"]}
    assert rows["L1.sld"][3] == "—" and rows["L1.sld"][4] == "fixed"
    assert isinstance(rows["L1.thickness"][3], float)
    assert any(t.startswith("Reduced χ² = ") for t in _texts(sheet))


def test_emit_route_builds_the_refl_fit_report_from_wire_json() -> None:
    body = {
        "kind": "refl_fit",
        "result": {**_result(), "objective": {"label": "reduced χ²", "value": 1.25}},
        "title": "Reflectivity fit #1 — film.refl",
        "source_refs": [{"kind": "dataset", "id": "ds-1", "name": "film.refl"}],
    }
    resp = client.post("/api/report/emit", json=body)
    assert resp.status_code == 200, resp.text
    report = resp.json()["report"]
    validate_report(report)
    assert report["title"] == "Reflectivity fit #1 — film.refl"
    assert report["source_refs"][0]["id"] == "ds-1"
    assert _table(report)["rows"][1][3] == "—"


def test_emit_route_refuses_a_result_without_a_weighting_with_ascii_text() -> None:
    for bad in (_result(weighting="chi"), _result(parameters=[])):
        resp = client.post("/api/report/emit", json={"kind": "refl_fit", "result": bad})
        assert resp.status_code == 422
        assert resp.json()["detail"].isascii()


def test_the_latex_render_is_pure_ascii_for_both_weightings() -> None:
    # io.report_export promises output that compiles under plain pdfLaTeX, so
    # every glyph the refl-fit report emits (chi, Sigma, subscript digits, the
    # em dash of an unreported error) must be mapped to a LaTeX token.
    log = _result(weighting="log", chi2=None, reduced_chi2=None, sum_sq_log=0.5,
                  reduced_sum_sq_log=0.0089)
    for result in (_result(), log, _result(reduced_chi2=None)):
        tex = to_latex(from_refl_fit(result, title="Reflectivity fit #1 — film.refl").to_dict())
        bad = sorted({ch for ch in tex if not ch.isascii()})
        assert bad == [], bad
    tex = to_latex(from_refl_fit(log).to_dict())
    assert r"$\Sigma$" in tex and r"log$_1$$_0$R" in tex
    assert "---" in tex  # the unreported stderr


# ── with a DREAM posterior (P2.2 slice 4) ────────────────────────────────────


def _posterior(**conv: Any) -> dict[str, Any]:
    """A saved record's compact posterior summary (no chains, no bands)."""
    convergence: dict[str, Any] = {
        "converged": True, "rhat_threshold": 1.2, "rhat_max": 1.04, "flagged": [],
        "stopped": "completed", "burn": 300, "thin": 2, "n_chains": 27, "n_draws": 27000,
    }
    convergence.update(conv)
    return {
        "parameters": [
            {"name": "L1.thickness", "median": 187.4, "interval68": [186.6, 188.2],
             "interval95": [185.9, 189.0], "rhat": 1.01},
            {"name": "scale", "median": 0.97, "interval68": [0.96, 0.98],
             "interval95": [0.95, 0.99], "rhat": 1.04},
            {"name": "L2.roughness", "median": 15.0, "interval68": [None, 15.2],
             "interval95": [14.0, 15.4], "rhat": None},
        ],
        "convergence": convergence,
    }


def test_a_posterior_adds_interval_columns_and_the_run_notes() -> None:
    sheet = from_refl_fit(_result(posterior=_posterior())).to_dict()
    validate_report(sheet)
    table = _table(sheet)
    assert table["columns"] == [
        "Parameter", "Value", "Unit", "± stderr", "68% interval", "95% interval", "Status",
    ]
    rows = {r[0]: r for r in table["rows"]}
    assert rows["L1.thickness"][1:] == [187.5, "Å", 0.8, "[186.6, 188.2]", "[185.9, 189]", "free"]
    assert rows["L2.sld"][4:6] == ["—", "—"]  # fixed: not sampled
    assert rows["L2.roughness"][4:6] == ["—", "[14, 15.4]"]  # a null end is not a number
    texts = _texts(sheet)
    assert (
        "Posterior (DREAM): 27000 draws from 27 chains after 300 burn-in generations, "
        "thinned by 2; the intervals are central credible intervals of the draws."
    ) in texts
    assert "R-hat max = 1.04 (all at or below 1.2): the chains have mixed." in texts


def test_an_r_hat_flag_and_an_early_stop_are_said_plainly() -> None:
    post = _posterior(flagged=["L1.thickness"], rhat_max=1.6, converged=False,
                      stopped="deadline")
    texts = _texts(from_refl_fit(_result(posterior=post)).to_dict())
    note = next(t for t in texts if t.startswith("R-hat"))
    assert note.startswith("R-hat above 1.2 for L1.thickness: those chains have not mixed")
    assert "Sampling stopped early (deadline)" in note
    texts = _texts(from_refl_fit(_result(posterior=_posterior(rhat_max=None))).to_dict())
    assert any(t.startswith("R-hat: not available") for t in texts)
    post = _posterior(unmeasured=["scale"], rhat_max=1.01, converged=False)
    note = next(t for t in _texts(from_refl_fit(_result(posterior=post)).to_dict())
                if t.startswith("R-hat"))
    assert note.startswith("R-hat could not be computed for scale")


def test_a_result_without_a_posterior_keeps_the_slice_3_table() -> None:
    for legacy in (_result(), _result(posterior=None), _result(posterior="garbage")):
        assert _table(from_refl_fit(legacy).to_dict())["columns"] == [
            "Parameter", "Value", "Unit", "± stderr", "Status",
        ]


def test_the_latex_render_with_a_posterior_is_pure_ascii() -> None:
    post = _posterior(flagged=["scale"], stopped="cancelled")
    tex = to_latex(from_refl_fit(_result(posterior=post), title="Fit #1 — film").to_dict())
    assert sorted({ch for ch in tex if not ch.isascii()}) == []
    assert r"68\% interval" in tex and "[185.9, 189]" in tex


def test_emit_route_carries_the_posterior_from_wire_json() -> None:
    body = {"kind": "refl_fit", "result": {**_result(), "posterior": _posterior()}}
    resp = client.post("/api/report/emit", json=body)
    assert resp.status_code == 200, resp.text
    assert "95% interval" in _table(resp.json()["report"])["columns"]


# ── the verdict, the units and the picture (sweep S20, B3) ───────────────────


def test_a_poor_fit_says_so_first_and_the_optimizer_line_does_not_say_converged() -> None:
    bad = _result(chi2=4.6 * 57, reduced_chi2=4.6, n_points=60, n_free=3)  # far above the limit
    texts = _texts(from_refl_fit(bad).to_dict())
    assert texts[0].startswith(
        "Verdict: The model does not describe the data: reduced chi-squared is 4.60"
    )
    assert any(t.startswith("Advice: Try several starting points") for t in texts)
    assert not any("converged" in t for t in texts)
    assert any("optimizer stopped normally: yes" in t for t in texts)
    good = _texts(from_refl_fit(_result(chi2=57.0, n_points=60, n_free=3)).to_dict())
    assert good[0].startswith("Verdict: Consistent with the data within its uncertainties")


def test_the_verdict_the_window_showed_is_the_one_the_report_carries() -> None:
    carried = {"status": "poor", "message": "The window said this.", "advice": None}
    texts = _texts(from_refl_fit(_result(verdict=carried)).to_dict())
    assert texts[0] == "Verdict: The window said this."
    assert not any(t.startswith("Advice") for t in texts)


def _curves() -> dict[str, Any]:
    q = [0.01 + 0.01 * i for i in range(30)]
    return {
        "channels": [{
            "label": "c", "spin": None, "q": q, "r": [1.0 / (1.0 + (x / 0.03) ** 4) for x in q],
            "model": [1.0 / (1.0 + (x / 0.032) ** 4) if i != 5 else None for i, x in enumerate(q)],
            "residual": [0.5] * 30, "dr": [0.01] * 30, "total": 30,
        }],
        "sld": [{"spin": None, "z": [0.0, 50.0, 100.0], "sld": [0.0, 3e-6, 2e-6], "total": 3}],
    }


def test_saved_curves_become_three_figures_that_the_exporter_renders() -> None:
    sheet = from_refl_fit(_result(curves=_curves())).to_dict()
    validate_report(sheet)
    figs = [b for b in _blocks(sheet) if b["type"] == "figure"]
    assert [f["name"] for f in figs] == ["Data and fit", "Residual", "SLD profile"]
    spec = figs[0]["spec"]
    assert spec["y_scale"] == "log" and spec["error_spans"][0]["y"]["plus"][0] == 0.01
    assert spec["dataset"]["values"][5][1] is None  # a gap stays a gap
    assert "residual (σ)" == figs[1]["spec"]["y_label"]
    for f in figs:
        resp = client.post("/api/export/figure", json=f["spec"])
        assert resp.status_code == 200, (f["name"], resp.text)
        assert b"<svg" in resp.content[:2000]


def test_no_curves_no_figures_and_a_failed_curve_costs_only_itself() -> None:
    assert not [b for b in _blocks(from_refl_fit(_result()).to_dict()) if b["type"] == "figure"]
    broken = _curves()
    broken["channels"][0]["model"] = [1.0]  # does not line up with q
    sheet = from_refl_fit(_result(curves=broken)).to_dict()
    figs = [b for b in _blocks(sheet) if b["type"] == "figure"]
    assert [f["name"] for f in figs] == ["SLD profile"]


def test_repeated_layers_are_stated_where_the_model_is_described() -> None:
    sheet = from_refl_fit(_result(repeats_note="Ni, Ti repeated 20 times"), title="t").to_dict()
    validate_report(sheet)
    assert "Repeated layers: Ni, Ti repeated 20 times" in _texts(sheet)
    plain = _texts(from_refl_fit(_result(), title="t").to_dict())
    assert not any(t.startswith("Repeated layers") for t in plain)


def test_report_figures_draw_each_cross_section_as_the_plots_do() -> None:
    """The look the app sends (colour of its data set, mark and line of its spin) reaches the
    figure, and the table of marks is the frontend's own (lib/reflDataSets.ts), read from source."""
    import re
    from pathlib import Path

    from quantized.calc.report_emit_refl_figures import refl_fit_figure_blocks

    q = [0.01, 0.02]
    look = {"color": "#112233", "shape": "circle", "hollow": True, "width": 1.2, "dash": []}
    curve = {"label": "x", "spin": "-", "q": q, "r": [1.0, 0.5], "model": [1.0, 0.5], "look": look}
    channels = [curve, {**curve, "spin": "+"}]
    (block, *_) = refl_fit_figure_blocks({"channels": channels, "sld": []}, "dr")
    points, line = block["spec"]["series_styles"]
    assert points == {"marker": True, "width": 0, "color": "#112233", "marker_shape": "circle",
                      "marker_fill": "hollow"}
    assert line == {"color": "#112233", "width": 1.2}
    root = Path(__file__).resolve().parents[1]
    src = (root / "frontend/src/lib/reflDataSets.ts").read_text("utf8")
    table = dict(re.findall(r'"([+-]{2})": \{ shape: "(\w+)"', src))
    assert table == {"++": "circle", "--": "circle", "+-": "triangle", "-+": "downtriangle"}


def test_the_report_names_which_standard_errors_its_table_holds() -> None:
    """Scaled by the reduced chi-squared or as refl1d reports them: the heading says which. A fit
    saved without the unscaled error reads "not reported" as refl1d, never the scaled one."""
    res = _result()
    res["parameters"][0]["stderr_unscaled"] = 0.55
    scaled = _table(from_refl_fit({**res, "error_convention": "scaled"}).to_dict())
    assert scaled["columns"][3] == "± stderr (scaled by the reduced χ²)"
    assert {r[0]: r[3] for r in scaled["rows"]}["L1.thickness"] == 0.8
    refl1d = _table(from_refl_fit({**res, "error_convention": "refl1d"}).to_dict())
    assert refl1d["columns"][3] == "± stderr (as refl1d, not scaled)"
    rows = {r[0]: r[3] for r in refl1d["rows"]}
    assert rows["L1.thickness"] == 0.55
    assert rows["scale"] == "—"  # this fit stored no unscaled error for it
