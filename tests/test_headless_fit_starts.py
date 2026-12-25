"""``qz.fit_model`` (so ``qz run`` and exported scripts) starts and holds as the app does."""

from __future__ import annotations

import json
import subprocess
import sys
import warnings
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

import quantized.api as qz
from quantized.app import app
from quantized.auth import TOKEN_HEADER
from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_models import FIT_MODELS, evaluate
from quantized.calc.fitting import curve_fit
from quantized.datastruct import DataStruct
from quantized.recipe_run import parse_recipe, run_recipe

FIXTURE = (
    Path(__file__).resolve().parents[1]
    / "frontend" / "src" / "lib" / "__fixtures__" / "pipelineFitFallback.json"
)


def _route(body: dict[str, object]) -> dict[str, object]:
    reply = TestClient(app).post(
        "/api/fitting/fit", json=body, headers={TOKEN_HEADER: app.state.api_token}
    )
    assert reply.status_code == 200, reply.text
    return reply.json()  # type: ignore[no-any-return]


def _recipe(params: dict[str, object]) -> str:
    step = {"id": "1", "kind": "fit", "label": "Fit", "code": "qz.fit()", "enabled": True,
            "params": {"statsVersion": 2, "yKey": 0, **params}}
    return json.dumps({"version": 1, "name": "r", "steps": [step]})


def _run(params: dict[str, object], x: np.ndarray, y: np.ndarray) -> dict[str, object]:
    data = DataStruct(time=x, values=y[:, None], labels=("signal",), units=("",), metadata={})
    return run_recipe(parse_recipe(_recipe(params)), data).fits[0][1]


def test_exported_script_uses_the_apps_fallback_start(tmp_path: Path) -> None:
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    x, y = (np.asarray(fixture["request"][k]) for k in ("x", "y"))
    in_app = _route(fixture["request"])
    # The case is a real one: the automatic guess alone lands far from the data's A=0.71, tau=0.76.
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        alone = curve_fit(x, y, lambda a, p: evaluate("Exponential Growth", a, p),
                          auto_guess("Exponential Growth", x, y))
    assert abs(float(alone["params"][0]) - 0.71) > 100
    assert in_app["params"][:2] == pytest.approx([0.71, 0.76], rel=0.06)

    (tmp_path / "growth.csv").write_text(fixture["csv"], encoding="utf-8")
    (tmp_path / "pipeline.py").write_text(fixture["script"], encoding="utf-8")
    run = subprocess.run(
        [sys.executable, "pipeline.py", "growth.csv", "--out", "o.csv"],
        cwd=tmp_path, capture_output=True, text=True, timeout=300, check=False,
    )  # fmt: skip
    assert run.returncode == 0, run.stderr
    line = next(ln for ln in run.stdout.splitlines() if ln.startswith("2. Fit Exponential"))
    printed = [float(v.split("=")[1]) for v in line.split("  R2=")[0].split(": ", 1)[1].split(", ")]
    assert printed == pytest.approx(in_app["params"], rel=1e-5)
    # ... and `qz run` of the same recorded step.
    assert _run({"model": "Exponential Growth", "p0": None}, x, y)["params"] == pytest.approx(
        np.asarray(in_app["params"]), rel=1e-9
    )


HOLDING = next(n for n, s in FIT_MODELS.items() if s.get("hold"))


def _held_case() -> tuple[np.ndarray, np.ndarray, list[bool]]:
    spec = FIT_MODELS[HOLDING]
    x = np.linspace(0.01, 0.3, 50)
    y = np.asarray(evaluate(HOLDING, x, np.asarray(spec["p0"], dtype=float)))
    return x, y, [i in spec["hold"] for i in range(spec["nParams"])]


def test_fit_model_applies_the_models_default_holds_unless_told_otherwise() -> None:
    x, y, holds = _held_case()
    default = qz.fit_model(HOLDING, x, y)
    assert default["nFree"] == holds.count(False)
    assert qz.fit_model(HOLDING, x, y, fixed=[False] * len(holds))["nFree"] == len(holds)


def test_recipe_replays_an_all_free_hold_list() -> None:
    x, y, holds = _held_case()
    p0 = list(FIT_MODELS[HOLDING]["p0"])
    free = _run({"model": HOLDING, "p0": p0, "fixed": [False] * len(holds)}, x, y)
    assert free["nFree"] == len(holds)
    assert _run({"model": HOLDING, "p0": p0}, x, y)["nFree"] == holds.count(False)


def test_recipe_guesses_automatic_starts_again_from_the_new_data() -> None:
    x = np.linspace(0, 100, 201)
    y = 5.0 * np.exp(-0.5 * ((x - 70.0) / 2.0) ** 2)
    # Recorded on another file (peak at 20): every start was automatic.
    step = {"model": "Gaussian", "p0": [5.0, 20.0, 2.0], "autoStart": [0, 1, 2],
            "lower": [None, None, 0.0], "upper": [None, None, None]}
    assert _run(step, x, y)["params"] == pytest.approx([5.0, 70.0, 2.0], rel=1e-6)


def test_a_tied_fit_gets_the_apps_fallback_start_too() -> None:
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    x, y = (np.asarray(fixture["request"][k]) for k in ("x", "y"))
    ties = ["", "", "0"]  # no offset
    in_app = _route({**fixture["request"], "constraints": ties})
    assert in_app["params"][:2] == pytest.approx([0.71, 0.76], rel=0.06)
    headless = qz.fit_model("Exponential Growth", x, y, constraints=ties)
    assert headless["params"] == pytest.approx(np.asarray(in_app["params"]), rel=1e-9)


def test_a_tied_model_with_default_holds_matches_the_app() -> None:
    x, y, holds = _held_case()
    ties = ["", "", "3", "", ""]  # ties one of the two default-held parameters
    p0 = list(FIT_MODELS[HOLDING]["p0"])
    body = {"model": HOLDING, "x": x.tolist(), "y": y.tolist(), "p0": p0, "constraints": ties}
    in_app = _route(body)
    headless = _run({"model": HOLDING, "p0": p0, "constraints": ties}, x, y)
    assert headless["nFree"] == in_app["nFree"] == holds.count(False)
    assert headless["params"] == pytest.approx(np.asarray(in_app["params"]), rel=1e-9)


def test_the_ecs_model_says_its_area_is_not_a() -> None:
    x = np.linspace(-12.0, 12.0, 4001)
    y = np.asarray(evaluate("ECS", x, np.array([0.0, 0.0, 1.0, 1.0, 0.3, 0.2])))
    assert float(np.trapezoid(y, x)) == pytest.approx(1.0 + 0.2 / 4, rel=1e-9)
    assert "A(1 + a4/4)" in FIT_MODELS["ECS"]["note"]
