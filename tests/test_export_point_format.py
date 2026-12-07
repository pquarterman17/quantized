"""Format this point (wave 53) -- screen == export, the BACKEND half.

``frontend/src/lib/pointFormatFixture.test.ts`` builds, from ONE row style, the canvas' per-row
diameters and the real export request (the excluded row pruned) and pins them as
``tests/fixtures/wire/point_format.json``. Here the request is posted to the real route and the
saved matplotlib figure must draw each kept row with its colour, glyph and size: the formatted
rows in their own, the others as the series.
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
from quantized.calc.figure_sizes import size_diameters

client = TestClient(app)
FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "point_format.json").read_text(encoding="utf-8")
)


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


def test_export_draws_each_point_with_the_size_the_canvas_gives_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ax = _axes(monkeypatch, FIXTURE["request"])
    points: dict[float, tuple[str, float]] = {}
    for coll in ax.collections:
        sizes = coll.get_sizes()
        for i, (x, _y) in enumerate(coll.get_offsets()):
            colour = to_hex(coll.get_facecolors()[min(i, len(coll.get_facecolors()) - 1)])
            points[float(x)] = (colour, float(np.sqrt(sizes[min(i, len(sizes) - 1)])))
    assert sorted(points) == [0.0, 1.0, 2.0, 3.0, 4.0]  # the excluded row is not drawn
    want = FIXTURE["screen"]["diam"]
    for x, d in zip(sorted(points), want, strict=True):
        assert points[x][1] == pytest.approx(d, abs=1e-6)
    assert points[1.0][0] == "#d62728"
    assert points[4.0][0] == "#1f77b4"
    assert points[0.0][0] == "#336699"  # an unformatted row keeps the series colour


def test_row_sizes_read_only_valid_cells() -> None:
    spec: dict[str, Any] = {"row_sizes": [None, 3.0, 99.0, "x", True], "marker_size": 6}
    got = size_diameters(spec, 5)
    assert got is not None
    assert list(got) == [
        6.0,
        3.0,
        6.0,
        6.0,
        6.0,
    ]  # only 0.5..40 numbers count; the rest read the series' size
    assert size_diameters({"row_sizes": [None, None]}, 2) is None  # nothing sized: no bubbles
    assert size_diameters({"row_sizes": [1.0]}, 3) is None  # a wrong length fails closed
