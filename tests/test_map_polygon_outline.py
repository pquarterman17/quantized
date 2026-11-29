"""The 2-D map's polygon ROI outline: the ring against the shared table
(``tests/fixtures/wire/map_polygon_outline.json``, also asserted by
``frontend/src/lib/roiPolygon.ring.test.ts``), then the map export drawing it."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
from fastapi.testclient import TestClient

import quantized.calc.figure_map as map_mod
from quantized.app import app
from quantized.calc.figure_map import render_map_figure
from quantized.calc.map_polygon import check_polygon, polygon_ring

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "map_polygon_outline.json").read_text(
        encoding="utf-8"
    )
)
client = TestClient(app)


@pytest.mark.parametrize("c", FIXTURE["cases"], ids=lambda c: c["name"])
def test_ring_matches_the_screen_table(c: dict[str, Any]) -> None:
    if c["ring"] is None:
        with pytest.raises(ValueError):
            polygon_ring(c["points"])
    else:
        np.testing.assert_allclose(polygon_ring(c["points"]), c["ring"], rtol=0, atol=1e-12)


def test_a_non_finite_vertex_and_a_bad_pair_are_refused() -> None:
    with pytest.raises(ValueError, match="finite"):
        check_polygon([[0, 0], [1, 0], [float("nan"), 1]])
    with pytest.raises(ValueError, match="pair"):
        check_polygon([[0, 0], [1, 0, 5], [0, 1]])
    check_polygon(None)  # no polygon is fine


def _render(polygon: Any, **kw: Any) -> Any:
    captured: dict[str, Any] = {}

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        captured["fig"] = fig
        return b""

    x, y = np.linspace(0.0, 100.0, 11), np.linspace(0.0, 60.0, 7)
    z = np.add.outer(y, x)
    with patch.object(map_mod, "savefig_bytes", grab):
        render_map_figure(x, y, z, kind="heatmap", fmt="svg", polygon=polygon, **kw)
    fig = captured["fig"]
    fig.canvas.draw()
    return fig


def _outline(fig: Any) -> list[Any]:
    return [a for a in fig.axes[0].get_lines() if a.get_gid() == "map-polygon-roi"]


def test_export_draws_the_closed_ring_in_data_coordinates() -> None:
    tri = [[10.0, 10.0], [60.0, 10.0], [10.0, 40.0]]
    fig = _render(tri)
    (line,) = _outline(fig)
    np.testing.assert_allclose(
        np.column_stack([line.get_xdata(), line.get_ydata()]), polygon_ring(tri), atol=1e-12
    )
    ax = fig.axes[0]
    # the outline never widens the frame
    assert ax.get_xlim() == pytest.approx((0.0, 100.0))
    assert ax.get_ylim() == pytest.approx((0.0, 60.0))


def test_no_polygon_draws_nothing_and_a_bad_one_is_refused() -> None:
    assert _outline(_render(None)) == []
    with pytest.raises(ValueError, match="at least 3"):
        _render([[0.0, 0.0], [1.0, 1.0]])


def _body(polygon: Any) -> dict[str, Any]:
    return {
        "x_axis": [0.0, 1.0, 2.0], "y_axis": [0.0, 1.0], "z_grid": [[1, 2, 3], [4, 5, 6]],
        "kind": "heatmap", "fmt": "svg", "polygon": polygon,
    }


def test_route_draws_the_outline_and_refuses_a_bad_polygon_with_422() -> None:
    ok = client.post("/api/export/map-figure", json=_body([[0.2, 0.1], [1.8, 0.1], [1.0, 0.9]]))
    assert ok.status_code == 200, ok.text
    assert "map-polygon-roi" in ok.text
    plain = client.post("/api/export/map-figure", json=_body(None))
    assert plain.status_code == 200 and "map-polygon-roi" not in plain.text
    for bad in ([[0, 0], [1, 1]], [[0, 0], [1, 1], [2, 2]], [[0, 0], [1, 0, 3], [0, 1]]):
        r = client.post("/api/export/map-figure", json=_body(bad))
        assert r.status_code == 422, (bad, r.status_code)
