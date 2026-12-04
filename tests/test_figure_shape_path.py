"""The many-point shapes in the export: polyline, polygon, curve, freehand (plan item 56, P75)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pytest

from quantized.calc.figure_shape_heads import EndMarker, head_outline
from quantized.calc.figure_shape_path import PathHead, ShapePath, path_ends, path_segments
from quantized.calc.figure_shapes import _apply_shapes, _validate_shapes

FIX = json.loads((Path(__file__).parent / "fixtures" / "wire" / "shape_path.json").read_text())


def _same(a: Any, b: Any) -> None:
    if isinstance(a, dict):
        assert a.keys() == b.keys()
        for k in a:
            _same(a[k], b[k])
    elif isinstance(a, (list, tuple)):
        assert len(a) == len(b)
        for x, y in zip(a, b, strict=True):
            _same(x, y)
    elif isinstance(a, float):
        assert a == pytest.approx(b, abs=1e-6)
    else:
        assert a == b


@pytest.mark.parametrize("c", FIX["paths"], ids=lambda c: c["name"])
def test_segments_and_ends_are_the_fixtures(c: dict[str, Any]) -> None:
    segs = path_segments(c["kind"], c["pts"])
    _same(segs, c["segments"])
    _same(path_ends(segs), c["ends"])


@pytest.mark.parametrize("c", FIX["arrow_heads"], ids=lambda c: c["name"])
def test_arrow_head_outlines_are_the_fixtures(c: dict[str, Any]) -> None:
    _same(
        head_outline(c["kind"], tuple(c["tip"]), tuple(c["from"]), c["len"], c["wid"]), c["outline"]
    )


def _fig(shape: dict[str, Any], **kw: Any) -> Any:
    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 10)
    for k, v in kw.items():
        getattr(ax, f"set_{k}")(v)
    _apply_shapes(fig, ax, [shape])
    fig.canvas.draw()
    return fig, ax


def _shape(kind: str, pts: list[list[float]], **kw: Any) -> dict[str, Any]:
    return {
        "kind": kind,
        "x1": pts[0][0],
        "y1": pts[0][1],
        "x2": pts[-1][0],
        "y2": pts[-1][1],
        "pts": pts,
        **kw,
    }


PTS = [[1, 1], [4, 6], [7, 2], [9, 8]]


def test_each_kind_draws_one_path_in_its_own_kind_of_artist() -> None:
    for kind in ("polyline", "polygon", "curve", "freehand"):
        fig, ax = _fig(_shape(kind, PTS))
        paths = [a for a in ax.get_children() if isinstance(a, ShapePath)]
        assert len(paths) == 1 and paths[0].get_gid() == "shape:0"
        plt.close(fig)


def test_a_curve_passes_through_every_clicked_point_in_display_space() -> None:
    fig, ax = _fig(_shape("curve", PTS))
    (p,) = [a for a in ax.get_children() if isinstance(a, ShapePath)]
    verts = p.get_path().vertices
    ends = [tuple(v) for v in verts[[0, 3, 6, 9]]]  # M, then each Bezier's end
    want = [tuple(ax.transData.transform(q)) for q in PTS]
    np.testing.assert_allclose(ends, want, atol=1e-6)
    plt.close(fig)


def test_a_polygon_is_closed_and_filled_and_the_others_are_not() -> None:
    fig, ax = _fig(_shape("polygon", PTS, fill="#336699"))
    (p,) = [a for a in ax.get_children() if isinstance(a, ShapePath)]
    assert p.get_path().codes[-1] == 79 and p.get_facecolor()[3] > 0
    plt.close(fig)
    fig, ax = _fig(_shape("polyline", PTS))
    (p,) = [a for a in ax.get_children() if isinstance(a, ShapePath)]
    assert p.get_facecolor()[3] == 0
    plt.close(fig)


def test_heads_stand_on_the_ends_of_an_open_path_and_a_polygon_has_none() -> None:
    fig, ax = _fig(_shape("curve", PTS, heads="se", head_len=10, head_wid=8))
    assert len([a for a in ax.get_children() if isinstance(a, PathHead)]) == 2
    plt.close(fig)
    fig, ax = _fig(_shape("polygon", PTS, heads="se"))
    assert not [a for a in ax.get_children() if isinstance(a, EndMarker)]
    plt.close(fig)
    fig, ax = _fig(_shape("polyline", PTS, heads="e", head_kind="sq"))
    assert len([a for a in ax.get_children() if isinstance(a, PathHead)]) == 1
    plt.close(fig)


def test_a_page_anchored_shape_is_in_figure_fractions_with_y_flipped() -> None:
    fig, ax = _fig(_shape("polyline", [[0.1, 0.1], [0.9, 0.9]], anchor="page"))
    (p,) = [a for a in ax.get_children() if isinstance(a, ShapePath)]
    first = p.get_path().vertices[0]
    w, h = fig.get_size_inches() * fig.dpi
    np.testing.assert_allclose(first, [0.1 * w, 0.9 * h], atol=1e-6)
    plt.close(fig)


def test_a_point_off_a_log_axis_leaves_the_shape_out() -> None:
    fig, ax = _fig(_shape("polyline", [[1, 0], [4, 6]]), yscale="log", ylim=(1, 100))
    assert not [a for a in ax.get_children() if isinstance(a, ShapePath)]
    plt.close(fig)


def test_a_damaged_point_list_is_refused() -> None:
    for pts in (None, [[1, 1]], [[1, 1], [float("nan"), 2]], [[1, 1], "x"], [[0, 0]] * 1001):
        with pytest.raises(ValueError, match="pts"):
            _validate_shapes([_shape("polyline", PTS) | {"pts": pts}])
    with pytest.raises(ValueError, match="pts"):
        _validate_shapes([_shape("polygon", [[0, 0], [1, 1]])])
    _validate_shapes([_shape("freehand", PTS)])


def test_the_export_route_draws_every_kind_and_refuses_a_damaged_list_as_a_client_error() -> None:
    """Through ``/api/export/figure``: shapes tagged by gid; a damaged list is a 4xx, not a 500."""
    import re

    from fastapi.testclient import TestClient

    from quantized.app import app

    client = TestClient(app)
    body = {
        "dataset": {
            "time": [0, 1, 2, 3, 4],
            "values": [[0], [1], [4], [9], [16]],
            "labels": ["y"],
            "units": [""],
            "metadata": {},
        },
        "y_keys": [0],
        "fmt": "svg",
        "overrides": {
            "shapes": [
                _shape("curve", [[0.5, 2], [1.5, 8], [3, 4]], heads="e"),
                _shape("polygon", [[0.5, 10], [2, 14], [3, 10]], fill="#336699"),
                _shape("freehand", [[1, 12], [1.5, 13], [2.5, 12.5]]),
            ]
        },
    }
    resp = client.post("/api/export/figure", json=body)
    assert resp.status_code == 200, resp.text
    ids = re.findall(r'<g id="(shape:\d+)"', resp.content.decode("utf-8", "ignore"))
    assert ids == ["shape:0", "shape:1", "shape:2"]
    body["overrides"]["shapes"][0]["pts"] = [[1, 1]]  # type: ignore[index]
    bad = client.post("/api/export/figure", json=body)
    assert 400 <= bad.status_code < 500, bad.text
