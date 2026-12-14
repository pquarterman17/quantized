"""Signed stacks -- screen == export, the BACKEND half.

A bar stack keeps its negative values apart from its positive ones (the diverging stack of
Origin, Excel and matplotlib): ``stack_signed`` puts positives on one running total from zero
up and negatives on another from zero down.
``tests/fixtures/wire/bar_signed_stack.json`` states each bar's [low, high] per row; the
canvas half is ``frontend/src/lib/signedStackFixture.test.ts``, which reads the same file.
All-positive stacks, and a stack without the flag (a file saved earlier), are unchanged.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_bars import stacked_series

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "bar_signed_stack.json").read_text("utf-8")
)["cases"]
IDS = [c["name"] for c in CASES]
ROWS = 5


def _nan(col: list[Any]) -> list[float]:
    return [math.nan if v is None else float(v) for v in col]


def _edges_of(case: dict[str, Any]) -> list[list[list[float] | None]]:
    cols = case["columns"]
    styles = [
        {
            "bars": "horizontal" if case.get("horizontal") else True,
            "stack": True,
            **({"stack_signed": True} if case["signed"] else {}),
        }
        for _ in cols
    ]
    xv = np.arange(1, ROWS + 1, dtype=float)
    series, out_styles = stacked_series(
        xv, [(f"S{i}", _nan(c)) for i, c in enumerate(cols)], styles
    )
    assert out_styles is not None
    edges: list[list[list[float] | None]] = []
    for (_, top), spec in zip(series, out_styles, strict=True):
        base = np.asarray(spec["stack_base"], dtype=float)
        edges.append(
            [
                None if not np.isfinite(t) else sorted([float(b), float(t)])
                for t, b in zip(np.asarray(top, dtype=float), base, strict=True)
            ]
        )
    return edges


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_stacked_series_puts_each_bar_where_the_fixture_says(case: dict[str, Any]) -> None:
    got = _edges_of(case)
    for s, (g_s, w_s) in enumerate(zip(got, case["edges"], strict=True)):
        for r, (g, w) in enumerate(zip(g_s, w_s, strict=True)):
            if w is None:
                assert g is None, (s, r, g)
            else:
                assert g == pytest.approx(w, abs=1e-9), (case["name"], s, r)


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


def _body(case: dict[str, Any]) -> dict[str, Any]:
    cols = case["columns"]
    style: dict[str, Any] = {
        "bars": "horizontal" if case.get("horizontal") else True,
        "stack": True,
    }
    if case["signed"]:
        style["stack_signed"] = True
    return {
        "dataset": {
            "time": [1, 2, 3, 4, 5],
            "values": [[col[r] for col in cols] for r in range(ROWS)],
            "labels": [f"S{i}" for i in range(len(cols))],
            "units": [""] * len(cols),
            "metadata": {},
        },
        "y_keys": list(range(len(cols))),
        "fmt": "png",
        "dpi": 60,
        "filename": "f",
        "series_styles": [dict(style) for _ in cols],
    }


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_the_exported_bars_stand_where_the_fixture_says(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    ax = _figure(monkeypatch, _body(case)).axes[0]
    boxes = [p for p in ax.patches if hasattr(p, "get_width") and p.get_visible()]
    horizontal = bool(case.get("horizontal"))
    want = [e for series in case["edges"] for e in series if e is not None]
    got = []
    for p in boxes:
        lo, size = (p.get_x(), p.get_width()) if horizontal else (p.get_y(), p.get_height())
        got.append(sorted([lo, lo + size]))
    assert len(got) == len(want)
    key = lambda e: (round(e[0], 6), round(e[1], 6))  # noqa: E731
    flat = lambda es: [v for e in sorted(es, key=key) for v in e]  # noqa: E731
    assert flat(got) == pytest.approx(flat(want), abs=1e-6)


def test_an_all_positive_stack_is_identical_with_or_without_the_flag() -> None:
    a, b = CASES[3], CASES[4]
    assert _edges_of(a) == _edges_of(b)


def test_a_line_stack_ignores_the_flag() -> None:
    xv = np.arange(1, 4, dtype=float)
    cols = [("a", [1.0, -2.0, 3.0]), ("b", [-1.0, 1.0, 1.0])]
    styles = [{"stack": True, "stack_signed": True}, {"stack": True, "stack_signed": True}]
    out, _ = stacked_series(xv, cols, styles)
    assert list(out[1][1]) == [0.0, -1.0, 4.0]  # one running total: not a bar stack
