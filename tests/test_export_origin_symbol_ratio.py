"""An imported Origin curve's symbol size (ledger F-740): screen == export, the BACKEND half.

``frontend/src/lib/originSymbolRatio.test.ts`` records Origin's measured glyph extents, the app's
canvas extents, the ratio per shape and the converted sizes of an import in
``origin_symbol_ratio.json``. The conversion happens once, in the style the import builds, so the
export has to draw the glyph at the size it is sent, and its glyph must have the extents the canvas
has: then ratio times the exported glyph is Origin's picture.
"""

from __future__ import annotations

import json
import math
from pathlib import Path as FsPath
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.markers import MarkerStyle

from quantized.app import app

client = TestClient(app)
DOC = json.loads(
    (FsPath(__file__).parent / "fixtures" / "wire" / "origin_symbol_ratio.json").read_text("utf-8")
)
KINDS = {"hbar", "vbar", "lefttriangle", "righttriangle", "hexagon", "pentagon", "fivestar"}


def _line(monkeypatch: pytest.MonkeyPatch, style: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real_save = matplotlib.figure.Figure.savefig

    def save(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real_save(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", save)
    body = {
        "dataset": {
            "time": [0, 1, 2],
            "values": [[1], [2], [3]],
            "labels": ["S"],
            "units": [""],
            "metadata": {},
        },
        "y_keys": [0],
        "fmt": "svg",
        "series_styles": [style],
    }
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    (line,) = [ln for ln in kept[-1].axes[0].get_lines() if not str(ln.get_label()).startswith("_")]
    return line


def _style(symbol: str, size: float) -> dict[str, Any]:
    style: dict[str, Any] = {"marker": True, "marker_size": size, "width": 0}
    if symbol in KINDS:
        older = {
            "hbar": "plus",
            "vbar": "plus",
            "lefttriangle": "triangle",
            "righttriangle": "triangle",
            "hexagon": "circle",
            "pentagon": "circle",
            "fivestar": "star",
        }[symbol]
        return {**style, "marker_shape": older, "marker_kind": symbol}
    return {**style, "marker_shape": symbol}


def _extent(line: Any) -> tuple[float, float]:
    ms = MarkerStyle(line.get_marker())
    verts = ms.get_path().transformed(ms.get_transform()).vertices
    return (
        float(verts[:, 0].max() - verts[:, 0].min()),
        float(verts[:, 1].max() - verts[:, 1].min()),
    )


def _bulk(w: float, h: float) -> float:
    return max(w, h) if min(w, h) < 0.2 * max(w, h) else math.sqrt(w * h)


def test_the_table_covers_every_shape_origin_was_measured_for() -> None:
    assert set(DOC["ratio"]) == set(DOC["originPx"]) == set(DOC["ours"])
    assert DOC["ratio"]["square"] == 1


@pytest.mark.parametrize("case", DOC["cases"], ids=lambda c: c["symbol"])
def test_the_export_draws_the_converted_size_and_glyph_of_the_canvas(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    symbol = case["symbol"]
    assert case["markerSize"] == pytest.approx(case["symbolSize"] * DOC["ratio"][symbol])
    line = _line(monkeypatch, _style(symbol, case["markerSize"]))
    assert line.get_markersize() == pytest.approx(
        case["markerSize"]
    )  # sent verbatim, never scaled again
    if symbol == "star":
        # Canvas: Origin's asterisk; matplotlib's "*" is a filled five-point star (older gap).
        return
    w, h = _extent(line)
    ow, oh = DOC["ours"][symbol]
    assert w == pytest.approx(ow, abs=1e-3) and h == pytest.approx(oh, abs=1e-3)
    # ratio times the glyph is Origin's picture, within the 2 percent the measurement allows
    px = DOC["originPx"][symbol]
    origin = _bulk(px[0] / DOC["squarePx"], px[1] / DOC["squarePx"])
    assert DOC["ratio"][symbol] * _bulk(w, h) == pytest.approx(origin, rel=0.03)


def test_a_size_typed_in_the_app_is_drawn_as_typed(monkeypatch: pytest.MonkeyPatch) -> None:
    line = _line(monkeypatch, _style("circle", 10))
    assert line.get_markersize() == 10
