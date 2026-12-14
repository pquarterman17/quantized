"""Side-by-side (clustered) histogram of several columns: the geometry rule, the matplotlib export
and the request wire. The canvas twin is ``frontend/src/lib/statHistSide.ts``; both read
``tests/fixtures/wire/stat_sidehist.json`` (frontend half: ``lib/statHistSide.test.ts``)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.app import app
from quantized.calc.figure_hist_multi import draw_histogram_multi
from quantized.calc.statplots import histogram_multi
from quantized.calc.statplots_stack import side_geometry

client = TestClient(app)
FX: dict[str, Any] = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_sidehist.json").read_text(encoding="utf-8")
)


def _ax() -> Any:
    fig = Figure()
    FigureCanvasAgg(fig)
    return fig.subplots()


def _close(a: Any, b: Any) -> None:
    if isinstance(a, dict):
        assert isinstance(b, dict) and a.keys() == b.keys()
        for k in a:
            _close(a[k], b[k])
    elif isinstance(a, list):
        assert isinstance(b, list) and len(a) == len(b)
        for x, y in zip(a, b, strict=True):
            _close(x, y)
    elif isinstance(a, float) or isinstance(b, float):
        assert a == pytest.approx(b, rel=1e-9, abs=1e-12)
    else:
        assert a == b


def test_hand_worked_bin() -> None:
    """One bin of width 3 and three series: each part is 1 wide, a bar 0.9 of it, centred."""
    hand = FX["hand"]
    geo = side_geometry({"edges": hand["edges"], "series": hand["series"]})
    _close(geo["bars"], hand["bars"])
    assert geo["y_max"] == 5.0


def test_the_fixture_is_the_calc() -> None:
    h = histogram_multi(FX["request"]["data"], bins=FX["request"]["bins"])
    _close(h, FX["response"])
    _close(side_geometry(h), FX["geometry"])


def test_bars_stay_in_their_bin_and_do_not_overlap() -> None:
    bars, edges = FX["geometry"]["bars"], FX["geometry"]["edges"]
    for i in range(len(edges) - 1):
        spans = sorted((row[i][0], row[i][1]) for row in bars)
        assert spans[0][0] >= edges[i] and spans[-1][1] <= edges[i + 1]
        for (_, e0), (s1, _) in zip(spans, spans[1:], strict=False):
            assert e0 < s1  # a gap between neighbours
        widths = {round(b - a, 9) for a, b in spans}
        assert len(widths) == 1  # every bar of a bin is as wide as the others


def test_export_draws_the_side_by_side_fixture() -> None:
    req, geo = FX["request"], FX["geometry"]
    ax = _ax()
    draw_histogram_multi(ax, req["data"], req["labels"], req["bins"], None, opts=req["dist3"])
    for k, row in enumerate(geo["bars"]):
        patches = [p for p in ax.patches if p.get_gid() == f"hist-bar-{k}"]
        assert len(patches) == len(row)
        for p, (x0, x1, base, top) in zip(patches, row, strict=True):
            assert p.get_x() == pytest.approx(x0)
            assert p.get_x() + p.get_width() == pytest.approx(x1)
            assert p.get_y() == pytest.approx(base)
            assert p.get_y() + p.get_height() == pytest.approx(top)


def test_one_column_side_by_side_is_the_plain_histogram() -> None:
    ax = _ax()
    draw_histogram_multi(ax, [[1.0, 2.0, 2.5, 3.0]], ["a"], 3, None, side=True)
    edges = histogram_multi([[1.0, 2.0, 2.5, 3.0]], bins=3)["edges"]
    assert [p.get_x() for p in ax.patches] == pytest.approx(edges[:-1])


def test_a_stack_cannot_also_be_side_by_side() -> None:
    with pytest.raises(ValueError, match="not both"):
        draw_histogram_multi(_ax(), FX["request"]["data"], None, 4, None, stack=True, side=True)


def _post(dist3: dict[str, Any]) -> Any:
    return client.post("/api/export/statplot-figure", json={**FX["request"], "dist3": dist3})


def test_route_renders_side_by_side_and_refuses_the_contradictions() -> None:
    ok = _post({"type": "stack", "stack": False, "side": True})
    assert ok.status_code == 200, ok.text
    side = {"type": "stack", "stack": False, "side": True}
    assert _post({**side, "stack": True}).status_code == 422
    assert _post({**side, "cumulative": True}).status_code == 422
    assert _post({**side, "percent": True}).status_code == 422
