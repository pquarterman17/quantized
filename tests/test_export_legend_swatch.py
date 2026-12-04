"""The legend swatch's kind per curve kind: screen == export (the export half).

``tests/fixtures/wire/legend_swatch.json`` is the one table both sides read; the canvas half is
``frontend/src/components/Stage/LegendSample.kind.test.tsx``. Here: the handle matplotlib lists for
each curve kind is a line, a line with symbols, or a box.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.lines import Line2D

from quantized.app import app

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
CASES = json.loads((WIRE / "legend_swatch.json").read_text(encoding="utf-8"))["cases"]
BASE = json.loads((WIRE / "legend_look.json").read_text(encoding="utf-8"))["cases"][0]["request"]


def _legend(monkeypatch: pytest.MonkeyPatch, wire: dict[str, Any], both: bool) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    # the styled curve first, a plain line beside it: the legend is drawn for two curves
    r = client.post(
        "/api/export/figure",
        json={**BASE, "y_keys": [0, 1], "series_styles": [wire, wire if both else {}]},
    )
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[0].axes[0].get_legend()


def _kind(handle: Any) -> str:
    if isinstance(handle, Line2D):
        return (
            "line+symbol" if handle.get_marker() not in (None, "None", "", " ", "none") else "line"
        )
    return "box"


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_swatch_kind_follows_the_curve_kind(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    legend = _legend(monkeypatch, case["wire"], bool(case.get("both")))
    assert _kind(legend.legend_handles[0]) == case["kind"]
    assert _kind(legend.legend_handles[1]) == (
        case["kind"] if case.get("both") else "line"
    )  # the curve beside it
