"""``qz run`` and the exported script give the app's numbers for every recorded
step (1e-9 relative), on the recording file and on second ones.

The app half, and the table of cases, is
``frontend/src/components/workshops/pipeline/replayParity.test.ts``
(``frontend/src/test/replayParityCases.ts``); it pins what the app got in
``frontend/src/lib/__fixtures__/replayParity.json``, whose header there says how
to rewrite it. ``qz run`` matches columns strictly by position and name, so a
file the app's batch would reorder is refused here, with the reason.
"""

from __future__ import annotations

import json
import re
import runpy
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

import quantized.api as qz
from quantized.app import app
from quantized.auth import TOKEN_HEADER
from quantized.datastruct import DataStruct
from quantized.recipe_run import parse_recipe, recipe_problems, run_recipe

FIXTURE = json.loads(
    (
        Path(__file__).resolve().parents[1]
        / "frontend/src/lib/__fixtures__/replayParity.json"
    ).read_text(encoding="utf-8")
)
CASES: dict[str, Any] = FIXTURE["cases"]
SECOND = [(name, f) for name, c in CASES.items() for f in c["files"]]


def _close(got: Any, want: Any, where: str) -> None:
    """Equal to 1e-9 relative; the app's JSON holds a NaN as null."""
    if isinstance(want, dict):
        assert set(got) >= set(want), where
        for k in want:
            _close(got[k], want[k], f"{where}.{k}")
    elif isinstance(want, list):
        assert len(got) == len(want), f"{where}: {len(got)} != {len(want)}"
        for i, (g, w) in enumerate(zip(got, want, strict=True)):
            _close(g, w, f"{where}[{i}]")
    elif isinstance(want, float | int) and not isinstance(want, bool):
        np.testing.assert_allclose(got, want, rtol=1e-9, atol=1e-9, err_msg=where)
    elif want is None:
        assert got is None or np.isnan(got), where
    else:
        assert got == want, where


def _sheet(data: DataStruct) -> dict[str, Any]:
    return {
        "time": data.time.tolist(),
        "values": data.values.tolist(),
        "labels": list(data.labels),
        "units": list(data.units),
    }


@pytest.fixture
def files(tmp_path: Path) -> dict[str, Path]:
    out = {}
    for name, text in FIXTURE["files"].items():
        out[name] = tmp_path / f"{name}.csv"
        out[name].write_text(text, encoding="utf-8")
    return out


def test_the_app_was_given_what_the_importer_reads(files: dict[str, Path]) -> None:
    for name, path in files.items():
        data = qz.load(path)
        want = {k: v for k, v in FIXTURE["data"][name].items() if k != "metadata"}
        _close(_sheet(data), want, name)
        for key, value in FIXTURE["data"][name]["metadata"].items():
            assert data.metadata[key] == value, (name, key)


def test_the_app_was_answered_as_the_real_routes_answer() -> None:
    client = TestClient(app)
    for exchange in FIXTURE["exchanges"]:
        r = client.post(
            exchange["path"], json=exchange["body"], headers={TOKEN_HEADER: app.state.api_token}
        )
        assert r.status_code == 200, (exchange["path"], r.text)
        got, want = r.json(), exchange["response"]
        for block in (got, want):  # file paths and timings are not the numbers
            block.pop("metadata", None)
            block.pop("resultId", None)
            block.get("report", {}).pop("created", None)
        _close(got, want, exchange["path"])


def _refusal_expected(case: dict[str, Any], file: str) -> str | None:
    if case["appOnly"]:
        return case["appOnly"]
    if file == "swapped":
        return "another order"
    return None


@pytest.mark.parametrize(("name", "file"), SECOND, ids=[f"{n} [{f}]" for n, f in SECOND])
def test_qz_run_gives_the_apps_numbers(name: str, file: str, files: dict[str, Path]) -> None:
    case, want = CASES[name], CASES[name]["files"][file]
    recipe = parse_recipe(case["template"])
    data = qz.load(files[file])
    backgrounds = [qz.load(files["bg"])] if '"bg"' in case["template"] else []
    refusal = _refusal_expected(case, file)
    if refusal:
        with pytest.raises(ValueError, match=refusal):
            run_recipe(recipe, data, backgrounds=backgrounds)
        return
    assert not recipe_problems(recipe, backgrounds=len(backgrounds))
    run = run_recipe(recipe, data, backgrounds=backgrounds)
    if case["excluded"]:  # app state, not a step: all rows, and said
        assert any("the app fit" in w for w in run.warnings), run.warnings
        return
    _close(_sheet(run.data), want["sheet"], name)
    _close([dict(f) for _, f in run.fits], want["fits"], name)


@pytest.mark.parametrize(("name", "file"), SECOND, ids=[f"{n} [{f}]" for n, f in SECOND])
def test_the_exported_script_gives_the_apps_numbers(
    name: str, file: str, files: dict[str, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    case, want = CASES[name], CASES[name]["files"][file]
    script = files[file].parent / "pipeline.py"
    script.write_text(case["script"], encoding="utf-8")
    if case["appOnly"]:
        assert re.search(rf"NOT REPRODUCED: .*{case['appOnly']}", case["script"])
        return
    fits: list[dict[str, Any]] = []
    fit_model = qz.fit_model

    def spy(*args: Any, **kwargs: Any) -> dict[str, Any]:
        fits.append(fit_model(*args, **kwargs))
        return fits[-1]

    monkeypatch.setattr(qz, "fit_model", spy)
    out = files[file].parent / "out.csv"
    argv = [str(files[file]), "--out", str(out)]
    if "--background" in case["script"]:
        argv += ["--background", str(files["bg"])]
    main = runpy.run_path(str(script))["main"]
    if _refusal_expected(case, file):
        with pytest.raises(ValueError, match="input does not match"):
            main(argv)
        assert not out.exists()
        return
    assert "NOT REPRODUCED" not in case["script"]
    assert main(argv) == 0
    if case["excluded"]:
        return
    header = out.read_text(encoding="utf-8-sig").splitlines()
    saved = qz.load(out)
    assert header and len(saved.labels) == len(want["sheet"]["labels"])
    _close(saved.time.tolist(), want["sheet"]["time"], name)
    _close(saved.values.tolist(), want["sheet"]["values"], name)
    _close(list(saved.units), want["sheet"]["units"], name)
    _close(fits, want["fits"], name)
