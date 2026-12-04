"""Curve lists (wave 53) -- screen == export, the BACKEND half.

``frontend/src/lib/curveListsFixture.test.ts`` records, per case, the export request the app sends
and what the canvas draws for
each curve (stroke colour, whether it is dashed, the dash name, the older glyph). Here each
request is posted to the real route
and the saved matplotlib figure must draw the same colours and dash kinds.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.colors import to_hex

from quantized.app import app

client = TestClient(app)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "curve_lists.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]
#: The number of on / off lengths of each dash kind (Origin's own lengths, `calc/figure_dash.py`).
DASH_LENGTHS = {"solid": 0, "dashed": 2, "dotted": 2, "dashdot": 4}
MARKERS = {"square": "s", "circle": "o", "diamond": "D", "star": "*"}


def _axes(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1].axes[0]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_export_draws_what_the_canvas_draws(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    ax = _axes(monkeypatch, case["request"])
    lines = [ln for ln in ax.get_lines() if not str(ln.get_label()).startswith("_")]
    want = case["canvas"]
    assert len(lines) == len(want)
    for line, w in zip(lines, want, strict=True):
        assert to_hex(line.get_color()) == w["color"]
        seq = line._unscaled_dash_pattern[1]  # noqa: SLF001 (where matplotlib keeps the pattern)
        assert (len(seq) if seq else 0) == DASH_LENGTHS[w["line"]]
        assert line.is_dashed() == (w["line"] != "solid")
        marker = line.get_marker()
        if isinstance(marker, str) and marker not in (
            "None",
            "",
        ):  # a kind or the asterisk is a drawn Path
            assert marker == MARKERS[w["shape"]]
