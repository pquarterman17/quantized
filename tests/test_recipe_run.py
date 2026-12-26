"""``qz run`` and ``quantized.recipe_run`` (gap audit 5 #6): a template saved
in the app re-runs headless on new files, refusing what it cannot replay
exactly. The numbers against the APP are pinned by
``tests/test_pipeline_round_trip.py``; this covers the runner's own rules."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest

import quantized.api as qz
from quantized.cli import main
from quantized.cli_run import run_command
from quantized.recipe_run import extract_outputs, parse_recipe, recipe_problems, run_recipe


def _step(
    kind: str, label: str, params: dict[str, Any], code: str = "", **extra: Any
) -> dict[str, Any]:
    return {
        "id": "",
        "kind": kind,
        "label": label,
        "code": code,
        "params": params,
        "enabled": True,
        **extra,
    }


def _recipe(*steps: dict[str, Any], outputs: list[str] | None = None) -> str:
    return json.dumps(
        {"version": 1, "name": "Peak", "steps": list(steps), "outputs": outputs or []}
    )


FIT = _step(
    "fit",
    "Fit Gaussian",
    {"model": "Gaussian", "yKey": 0, "xKey": None, "p0": None, "statsVersion": 2},
)


def _peak(path: Path, centre: float) -> None:
    x = np.round(np.linspace(0.0, 10.0, 101), 10)
    y = 2.0 + 40.0 * np.exp(-0.5 * ((x - centre) / 0.8) ** 2)
    path.write_text(
        "x,signal\n" + "".join(f"{float(a)!r},{float(b)!r}\n" for a, b in zip(x, y, strict=True)),
        "utf-8",
    )


def test_parse_refuses_what_the_app_refuses() -> None:
    for text, msg in [
        ("{", "bad JSON"),
        (json.dumps({"version": 2, "name": "x", "steps": []}), "version"),
        (json.dumps({"version": 1, "name": " ", "steps": []}), "name"),
        (json.dumps({"version": 1, "name": "x", "steps": [{"kind": "warp"}]}), "malformed"),
    ]:
        with pytest.raises(ValueError, match=msg):
            parse_recipe(text)
    r = parse_recipe(_recipe(FIT, outputs=["A", 3, "R2"]))  # type: ignore[list-item]
    assert r.name == "Peak" and r.outputs == ("A", "R2")


def test_every_unreplayable_step_is_listed_up_front() -> None:
    steps = [
        _step("expression", "Add column t", {"name": "t", "expr": "if(A > 0, A, 0)"}),
        _step("expression", "Add column u", {"name": "u", "expr": "A*2", "derived": True}),
        _step("expression", "Edit column t", {"name": "t", "expr": "A"}),
        _step("fit", "Weighted", {"model": "Linear", "yKey": 0, "weight": {"mode": "column"}}),
        _step("fit", "Template", {"model": "Linear", "fitTemplate": {}}),
        _step("transform", "Join", {"op": "join"}),
        _step("transform", "Resample", {"op": "resample", "mode": "match"}),
        {**_step("transform", "Off", {"op": "join"}), "enabled": False},
        _step(
            "transform", "Median", {"op": "sigop", "method": "median", "channels": [0], "args": {}}
        ),
    ]
    probs = recipe_problems(parse_recipe(_recipe(*steps)))
    assert [p.split(" (")[0] for p in probs] == [f"step {n}" for n in range(1, 8)]
    assert "edited formula" in probs[2]
    with pytest.raises(ValueError, match="cannot run headless"):
        run_recipe(parse_recipe(_recipe(*steps)), qz.DataStruct.create([0.0], [1.0]))


def test_a_smeared_small_angle_fit_is_refused_not_run_unsmeared() -> None:
    smeared = {"model": "SANS sphere", "yKey": 0, "smearing": {"kind": "pinhole", "column": "Qdev"}}
    probs = recipe_problems(parse_recipe(_recipe(_step("fit", "Sphere", smeared))))
    assert len(probs) == 1 and "smeared small-angle fit" in probs[0]


def test_one_background_file_per_background_step_in_order() -> None:
    def bg_step(interp: str) -> dict[str, Any]:
        bg = {"datasetId": "d", "interp": interp}
        return _step("correction", "Corrections", {"params": {}, "bg": bg})

    recipe = parse_recipe(_recipe(bg_step("linear"), bg_step("linear")))
    assert "2 background-subtraction step(s)" in recipe_problems(recipe, backgrounds=1)[0]
    assert recipe_problems(recipe, backgrounds=2) == []
    data = qz.DataStruct.create([0.0, 1.0, 2.0], [10.0, 10.0, 10.0])
    first = qz.DataStruct.create([0.0, 2.0], [1.0, 1.0])
    second = qz.DataStruct.create([0.0, 2.0], [3.0, 3.0])
    run = run_recipe(recipe, data, backgrounds=[first, second])
    # Each correction starts from the uncorrected base: the LAST one (second) wins.
    np.testing.assert_allclose(run.data.column(0), [7.0, 7.0, 7.0])
    with pytest.raises(ValueError, match="background"):
        run_recipe(recipe, data, backgrounds=[first])


def test_a_disabled_transform_blocks_every_later_step() -> None:
    off = {
        **_step("transform", "Resample", {"op": "resample", "mode": "n_points"}),
        "enabled": False,
    }
    run = run_recipe(parse_recipe(_recipe(off, FIT)), qz.DataStruct.create([0.0, 1.0], [1.0, 2.0]))
    assert run.fits == [] and "follows the disabled step 1" in run.log[1]


def test_a_reversed_or_partial_fit_window_fits_every_row() -> None:
    x = np.linspace(0.0, 10.0, 101)
    data = qz.DataStruct.create(x, 1.0 + 2.0 * x)
    for rng in ([5, 1], [0, None], [None, 3]):
        step = _step("fit", "Fit", {"model": "Linear", "yKey": 0, "p0": None, "range": rng})
        run = run_recipe(parse_recipe(_recipe(step)), data)
        assert "fit 101 points" in run.log[0], rng
    step = _step("fit", "Fit", {"model": "Linear", "yKey": 0, "p0": None, "range": [2, 4]})
    assert "fit 21 points" in run_recipe(parse_recipe(_recipe(step)), data).log[0]


def test_run_replays_formulas_corrections_and_the_fit() -> None:
    x = np.linspace(0.0, 10.0, 101)
    data = qz.DataStruct.create(x, 2.0 + 40.0 * np.exp(-0.5 * ((x - 4.0) / 0.8) ** 2), labels=["s"])
    steps = [
        _step("import", "Import a.csv", {"name": "a.csv"}),
        _step("expression", "Add column t", {"name": "t", "expr": "A * 3"}),
        _step("correction", "Corrections", {"params": {"yOff": 2}, "bg": None}),
        _step("ui", "Sort", {}, code='qz.sortRows("d", 0, "asc")'),
        _step("ui", "Log", {}, code='qz.setYScale("log")'),
        FIT,
    ]
    run = run_recipe(parse_recipe(_recipe(*steps)), data)
    assert run.data.labels == ("s", "t")
    np.testing.assert_allclose(run.data.column(1), 3 * (data.column(0) - 2))  # recomputed after
    # No recorded input columns: the run says it matched by position, besides the step note.
    assert len(run.warnings) == 2 and "not replayed" in run.warnings[1]
    assert "matched by position" in run.warnings[0]
    ((label, fit),) = run.fits
    assert label == "6. Fit Gaussian" and fit["params"][1] == pytest.approx(4.0, abs=1e-6)
    assert extract_outputs(["A", "μ", "σ", "R2"], fit)[3] == fit["R2"]
    assert all(math.isnan(v) for v in extract_outputs(["A", "R2"], None))


def test_a_failing_step_names_itself() -> None:
    steps = [_step("expression", "Add column t", {"name": "t", "expr": "Q + 1"})]
    with pytest.raises(ValueError, match=r"1\. Add column t failed: unknown variable"):
        run_recipe(parse_recipe(_recipe(*steps)), qz.DataStruct.create([0.0, 1.0], [1.0, 2.0]))


def test_qz_run_writes_data_summary_figures_and_report(tmp_path: Path) -> None:
    _peak(tmp_path / "a.csv", 4.0)
    _peak(tmp_path / "b.csv", 6.0)
    (tmp_path / "broken.csv").write_text("", "utf-8")  # unreadable
    (tmp_path / "r.json").write_text(_recipe(FIT, outputs=["A", "μ", "σ", "R2"]), "utf-8")
    out = tmp_path / "out"
    args = [
        str(tmp_path / "r.json"),
        str(tmp_path / "*.csv"),
        "--out",
        str(out),
        "--figures",
        "pdf",
    ]
    assert run_command(args) == 1  # broken.csv fails, the others still run
    report = json.loads((out / "run-report.json").read_text("utf-8"))
    assert [e["status"] for e in report["inputs"]] == ["ok", "ok", "failed"]
    assert (out / "a - Peak.csv").exists() and (out / "b - Peak.pdf").read_bytes()[:5] == b"%PDF-"
    summary = qz.load(out / "Peak summary.csv")
    np.testing.assert_allclose(summary.column(1)[:2], [4.0, 6.0], atol=1e-6)
    assert math.isnan(summary.column(1)[2])
    assert report["inputs"][2]["outputs"] == []  # nothing listed for a failed input
    assert not list(out.glob("broken*"))
    # Nothing is overwritten without --overwrite: refused up front, nothing touched.
    before = (out / "run-report.json").read_text("utf-8")
    assert run_command(args) == 2
    assert (out / "run-report.json").read_text("utf-8") == before
    assert run_command([*args, "--overwrite"]) == 1  # still only broken.csv


def test_qz_run_never_reads_its_own_earlier_outputs(tmp_path: Path) -> None:
    _peak(tmp_path / "a.csv", 4.0)
    (tmp_path / "r.json").write_text(_recipe(FIT, outputs=["A"]), "utf-8")
    args = [str(tmp_path / "r.json"), str(tmp_path / "*.csv"), "--out", str(tmp_path)]
    assert run_command(args) == 0
    assert (tmp_path / "a - Peak.csv").exists() and (tmp_path / "Peak summary.csv").exists()
    assert run_command([*args, "--overwrite"]) == 0
    report = json.loads((tmp_path / "run-report.json").read_text("utf-8"))
    assert [Path(e["input"]).name for e in report["inputs"]] == ["a.csv"]
    assert {Path(p).name for p in report["skipped_previous_outputs"]} == {
        "a - Peak.csv",
        "Peak summary.csv",
    }


def test_qz_run_reports_an_unwritable_out_cleanly(tmp_path: Path) -> None:
    _peak(tmp_path / "a.csv", 4.0)
    (tmp_path / "r.json").write_text(_recipe(FIT), "utf-8")
    (tmp_path / "file").write_text("x", "utf-8")
    out = tmp_path / "file" / "sub"  # a file where a folder must go
    assert run_command([str(tmp_path / "r.json"), str(tmp_path / "a.csv"), "--out", str(out)]) == 2


def test_recorded_transform_settings_are_validated_as_the_app_does() -> None:
    bad = [
        _step("transform", "R", {"op": "resample", "mode": "n_points", "nPoints": 1}),
        _step("transform", "R", {"op": "resample", "mode": "step", "method": "cubic", "step": 1}),
        _step("transform", "S", {"op": "sigop", "method": "warp", "channels": [0]}),
        _step("transform", "S", {"op": "sigop", "method": "median", "channels": ["a"]}),
        _step("correction", "C", {"params": {}, "bg": "ds-2"}),
    ]
    probs = recipe_problems(parse_recipe(_recipe(*bad)))
    assert [p.split(" (")[0] for p in probs] == [f"step {n}" for n in range(1, 6)]
    ok = _step("transform", "R", {"op": "resample", "mode": "step", "step": 0.5, "nPoints": 3})
    run = run_recipe(
        parse_recipe(_recipe(ok)), qz.DataStruct.create([0.0, 1.0, 2.0], [1.0, 2.0, 3.0])
    )
    assert run.data.n_points == 5  # the step grid; the stray nPoints is ignored, as in the app


def _expects_recipe(expects: dict[str, object], step: str = "") -> object:
    legacy = _step("fit", "Fit", {"model": "Linear", "yKey": 0, "p0": None})
    doc = json.loads(_recipe(legacy))
    doc["expects"] = expects
    return parse_recipe(json.dumps(doc))


_MOMENT = {"columns": [{"name": "Moment", "unit": "emu", "required": True}]}


def test_input_with_another_column_is_refused_not_read_by_position() -> None:
    """The recorded fit reads column 0 by position: a file whose column 0 is another quantity fails
    (it used to run with a warning; same rule as the app's Batch, lib/recipeBatchBind.ts)."""
    recipe = _expects_recipe(_MOMENT)
    xs, ys = [0.0, 1.0, 2.0], [1.0, 2.0, 3.5]
    field = qz.DataStruct.create(xs, ys, labels=["Field"])
    with pytest.raises(ValueError, match="needs Moment .emu. as column 1; this file has Field"):
        run_recipe(recipe, field)
    kemu = qz.DataStruct.create(xs, ys, labels=["Moment"], units=["kemu"])
    with pytest.raises(ValueError, match="this file has Moment .kemu."):
        run_recipe(recipe, kemu)
    ok = run_recipe(recipe, qz.DataStruct.create(xs, ys, labels=["moment"], units=["emu"]))
    assert not ok.warnings or all("legacy" in w for w in ok.warnings)


def test_input_position_match_notes_names_but_still_compares_units() -> None:
    recipe = _expects_recipe(_MOMENT)
    xs, ys = [0.0, 1.0, 2.0], [1.0, 2.0, 3.5]
    run = run_recipe(recipe, qz.DataStruct.create(xs, ys, labels=["Field"]), match="position")
    assert any('"Field" as "Moment"' in w for w in run.warnings)
    with pytest.raises(ValueError, match="kemu"):
        run_recipe(
            recipe, qz.DataStruct.create(xs, ys, labels=["F"], units=["kemu"]), match="position"
        )


def test_input_x_column_and_missing_recorded_names() -> None:
    recipe = _expects_recipe({**_MOMENT, "x": {"name": "T", "unit": "K"}})
    d = qz.DataStruct.create(
        [0.0, 1.0, 2.0],
        [1.0, 2.0, 3.5],
        labels=["Moment"],
        units=["emu"],
        metadata={"x_column_name": "T", "x_column_unit": "mK"},
    )
    with pytest.raises(ValueError, match="needs X column T .K.; this file has X column T .mK."):
        run_recipe(recipe, d)
    bare = parse_recipe(_recipe(_step("fit", "Fit", {"model": "Linear", "yKey": 0, "p0": None})))
    run = run_recipe(bare, d)
    assert "this recipe has no recorded column names" in " ".join(run.warnings)


def test_legacy_statistics_are_reported() -> None:
    legacy = _step("fit", "Fit", {"model": "Linear", "yKey": 0, "p0": None})
    run = run_recipe(
        parse_recipe(_recipe(legacy)),
        qz.DataStruct.create([0.0, 1.0, 2.0], [1.0, 2.0, 3.5], labels=["Field"]),
    )
    assert any("legacy (v1) fit statistics" in w for w in run.warnings)


def test_qz_run_dwk_project_reads_back(tmp_path: Path) -> None:
    _peak(tmp_path / "a.csv", 5.0)
    (tmp_path / "r.json").write_text(_recipe(FIT, outputs=["A", "μ"]), "utf-8")
    args = [str(tmp_path / "r.json"), str(tmp_path / "a.csv"), "--out", str(tmp_path / "o")]
    code = run_command([*args, "--format", "dwk"])
    assert code == 0
    ws = qz.read_workspace(tmp_path / "o" / "Peak.dwk")
    assert [d.name for d in ws.datasets] == ["a.csv (Peak)", "Peak summary"]
    assert ws.datasets[0].source_path == str((tmp_path / "a.csv").resolve())


@pytest.mark.parametrize(
    "expr", ['len(col("Sample"))', "year(A)", 'datediff(A, B, "day")', 'num("12") + A']
)
def test_text_and_date_formula_steps_are_refused_with_their_name(expr: str) -> None:
    """G16: text/date functions are app-only; the headless recipe says so up front."""
    step = _step("expression", "Add column t", {"name": "t", "expr": expr})
    probs = recipe_problems(parse_recipe(_recipe(step)))
    assert len(probs) == 1 and probs[0].startswith("step 1 (Add column t)")
    assert "only in the app" in probs[0]


def test_qz_run_refuses_an_unreplayable_recipe_before_touching_anything(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _peak(tmp_path / "a.csv", 5.0)
    bad = _step("expression", "Add column t", {"name": "t", "expr": "mean(A)"})
    (tmp_path / "r.json").write_text(_recipe(bad), "utf-8")
    with pytest.raises(SystemExit) as stop:
        main(
            ["run", str(tmp_path / "r.json"), str(tmp_path / "a.csv"), "--out", str(tmp_path / "o")]
        )
    assert stop.value.code == 2
    assert "step 1 (Add column t)" in capsys.readouterr().err
    assert not (tmp_path / "o").exists()


def test_qz_run_usage_errors(tmp_path: Path) -> None:
    (tmp_path / "r.json").write_text(_recipe(FIT), "utf-8")
    assert run_command([str(tmp_path / "missing.json"), "x.csv", "--out", str(tmp_path)]) == 2
    assert (
        run_command([str(tmp_path / "r.json"), str(tmp_path / "*.nothing"), "--out", str(tmp_path)])
        == 2
    )


_TIED = {
    "model": "Gaussian", "yKey": 0, "xKey": None, "p0": [1.0, 0.0, 1.0],
    "lower": [None, None, None], "upper": [None, None, None], "fixed": [False, False, False],
    "constraints": ["", "", "A/2"], "statsVersion": 2,
}  # fmt: skip


def test_a_tied_fit_step_is_fitted_with_its_tie() -> None:
    x = np.linspace(-4.0, 4.0, 81)
    y = 3.0 * np.exp(-0.5 * (x - 0.3) ** 2)
    data = qz.DataStruct.create(x, y)
    _, fit = run_recipe(parse_recipe(_recipe(_step("fit", "Tied", dict(_TIED)))), data).fits[0]
    params = fit["params"]
    assert params[2] == pytest.approx(params[0] / 2)
    want = qz.fit_model("Gaussian", x, y, p0=[1, 0, 1], constraints=["", "", "A/2"])
    assert params == pytest.approx(want["params"])


@pytest.mark.parametrize(
    ("kind", "params", "why"),
    [
        ("fit", {**_TIED, "robust": "huber"}, "unsupported parameter.*robust"),
        ("fit", {**_TIED, "constraints": "A/2"}, "must be a list"),
        ("fit", {**_TIED, "p0": None}, "without the channels and start values"),
        ("correction", {"params": {}, "bg": None, "mask": [1]}, "unsupported parameter.*mask"),
        ("expression", {"name": "t", "expr": "A", "where": "A>0"}, "unsupported parameter.*where"),
    ],
)
def test_a_step_parameter_the_runner_does_not_know_fails_the_run(
    kind: str, params: dict[str, Any], why: str
) -> None:
    recipe = parse_recipe(_recipe(_step(kind, "Step", params)))
    with pytest.raises(ValueError, match=why):
        run_recipe(recipe, qz.DataStruct.create([0.0, 1.0, 2.0], [1.0, 2.0, 3.0]))


def test_an_automatic_start_is_guessed_from_each_input_not_reused() -> None:
    x = np.linspace(0.0, 10.0, 101)
    y = 5.0 * np.exp(-0.5 * ((x - 8.0) / 0.5) ** 2)
    step = _step("fit", "Fit", {
        "model": "Gaussian", "yKey": 0, "xKey": None, "statsVersion": 2,
        "p0": [5.0, 1.0, 0.1], "autoStart": [1, 2],  # the first file's peak was at 1
    })  # fmt: skip
    _, fit = run_recipe(parse_recipe(_recipe(step)), qz.DataStruct.create(x, y)).fits[0]
    assert fit["params"][1] == pytest.approx(8.0, abs=1e-3)


def test_an_unconverged_or_out_of_range_fit_is_reported() -> None:
    """The app's batch flags these steps; headless they read as a clean ok."""
    x = np.linspace(0.0, 10.0, 41)
    data = qz.DataStruct.create(x, np.exp(-0.5 * ((x - 30.0) / 8.0) ** 2), labels=["s"])
    run = run_recipe(parse_recipe(_recipe(FIT)), data)
    ((_, fit),) = run.fits
    expected = [n["text"] for n in fit.get("peakRangeNotes", [])]
    if fit["exitFlag"] == 0:
        expected.append("did not converge")
    assert expected  # a peak centred at 30 on data from 0 to 10
    for text in expected:
        assert any(text in w and w.startswith("1. Fit Gaussian") for w in run.warnings)
