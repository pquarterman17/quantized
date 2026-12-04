"""Zero in view for bars -- screen == export, the BACKEND half (wave 52).

A bar stands on zero, so an automatic range that starts at the lowest value shows wrong lengths.
``tests/fixtures/wire/bar_zero.json`` states, per case, the Y range an automatic axis must have
(zero in view, unpadded below when every value is positive, above when every one is negative);
the canvas half is ``frontend/src/lib/barZeroFixture.test.ts``, which reads the same file and
asserts a real uPlot instance.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "bar_zero.json").read_text("utf-8")
)["cases"]


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def _style(case: dict[str, Any], i: int) -> dict[str, Any] | None:
    if not case["bars"][i]:
        return None
    style: dict[str, Any] = {"bars": "horizontal" if case.get("horizontal") else True}
    if "floats" in case:
        style["float"] = case["floats"][i]
    if case.get("stack"):
        style["stack"] = True
    return style


def request(case: dict[str, Any]) -> dict[str, Any]:
    cols = case["columns"]
    err = {"y": {"plus": [1.0] * 5, "minus": [1.0] * 5}}
    return {
        "dataset": {
            "time": [1, 2, 3, 4, 5],
            "values": [[col[r] for col in cols] for r in range(5)],
            "labels": [f"S{i}" for i in range(len(cols))],
            "units": [""] * len(cols),
            "metadata": {},
        },
        "y_keys": list(range(len(cols))),
        "y2_keys": [i for i, a in enumerate(case["axes"]) if a == 1] or None,
        "fmt": "png",
        "dpi": 60,
        "filename": "f",
        "series_styles": [_style(case, i) for i in range(len(cols))],
        "error_spans": [err] if case.get("errors") else None,
    }


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_a_bar_curve_brings_zero_into_an_automatic_range(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig = _figure(monkeypatch, request(case))
    ax = fig.axes[0]
    got = {"value": list(ax.get_xlim())} if case.get("horizontal") else {"y": list(ax.get_ylim())}
    if "y2" in case["expect"]:
        got["y2"] = list(fig.axes[1].get_ylim())
    assert got.keys() == case["expect"].keys()
    for key, want in case["expect"].items():
        assert got[key] == pytest.approx(want, abs=1e-6), (case["name"], key, got[key])


def test_the_rule_is_the_fixtures() -> None:
    from quantized.calc.figure_bar_kinds import zero_in_view

    rule = json.loads(
        (Path(__file__).parent / "fixtures" / "wire" / "bar_zero.json").read_text("utf-8")
    )["rule"]
    for values, want in rule:
        assert zero_in_view(values) is want, values
    assert zero_in_view([]) is False
