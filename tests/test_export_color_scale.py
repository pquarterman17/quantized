"""Colour by column with its own scale (wave 53) -- screen == export, the BACKEND half.

``frontend/src/lib/colorScaleFixture.test.ts`` records, per case, the export request the app sends
and what the canvas paints (the fill of
every row, the colour key's entry). Here each request is posted to the real route and the saved
matplotlib figure must draw the same fill
for every row it draws, and the colour bar exactly when the canvas shows the key (its title too).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.colors import to_hex

from quantized.app import app
from quantized.calc.figure_color_scale import scale_spec

client = TestClient(app)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "color_scale.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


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


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_export_draws_what_the_canvas_paints(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig = _figure(monkeypatch, case["request"])
    ax = fig.axes[0]
    drawn = [to_hex(c) for coll in ax.collections for c in coll.get_facecolors()]
    want = [f for f in case["canvas"]["fills"] if f is not None]
    assert drawn == want
    key = case["canvas"]["key"]
    assert len(fig.axes) == 1 + len(key)  # a colour bar exactly when the canvas shows the key
    if key:
        assert fig.axes[1].get_ylabel() == key[0]["label"]
        lo, hi = fig.axes[1].get_ylim()
        assert (lo, hi) == pytest.approx((key[0]["lo"], key[0]["hi"]))


def test_invalid_scale_reads_as_none() -> None:
    z = np.array([1.0, 2.0])
    assert scale_spec({"stops": ["#000000"]}, z) is None
    assert scale_spec({"stops": ["#000000", "red"]}, z) is None
    assert scale_spec("viridis", z) is None
    assert scale_spec({"stops": ["#000000", "#ffffff"]}, np.array([np.nan])) is None
    ok = scale_spec({"stops": ["#000000", "#ffffff"], "min": 5, "max": 1, "levels": 1}, z)
    assert (
        ok is not None and ok["color_lim"] == [1.0, 2.0] and "color_levels" not in ok
    )  # min >= max and one level read as absent


def test_axis_break_panels_read_the_same_scale() -> None:
    from quantized.calc.figure_break_marks import series_marks

    case = CASES[0]
    style = case["request"]["series_styles"][0]
    values = [row[1] for row in case["request"]["dataset"]["values"]]
    spec = {
        "color_by": [np.nan if v is None else v for v in values],
        "color_scale": style["color_scale"],
    }
    marks = series_marks(spec, len(values))
    assert marks is not None and marks.base is not None
    assert marks.base == case["canvas"]["fills"]
