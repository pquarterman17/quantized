"""A marginal plot's right strip may have its own kind (ledger F-891, F-899).

Origin lets the top and right strips differ (``top:=box right:=hist``); ``marginal_series`` takes
an opt-in ``kind_right``. Without it both strips follow ``kind``, so every result is unchanged.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.app import app
from quantized.calc.figure_dist2 import draw_marginal
from quantized.calc.statplots_marginal import marginal_geometry, marginal_series

client = TestClient(app)


def _xy() -> tuple[list[float], list[float]]:
    r = np.random.default_rng(35)
    x = np.round(r.normal(0, 1, 60), 4)
    y = [round(float(v), 4) for v in 0.6 * x + r.normal(0, 0.8, 60)]
    return [float(v) for v in x], y


def test_unset_or_equal_right_kind_is_the_unchanged_result() -> None:
    x, y = _xy()
    for kind in ("histogram", "box", "rug", "density", "violin"):
        base = marginal_series(x, y, kind=kind)
        assert marginal_series(x, y, kind=kind, kind_right=None) == base
        assert marginal_series(x, y, kind=kind, kind_right=kind) == base
        assert "kind_right" not in base


def test_each_strip_gets_its_own_kind() -> None:
    x, y = _xy()
    s = marginal_series(x, y, kind="box", kind_right="histogram")
    assert (s["kind"], s["kind_right"]) == ("box", "histogram")
    assert "q3" in s["marginals"]["x"] and "edges" in s["marginals"]["y"]
    geo = marginal_geometry(s)
    assert (geo["strips"]["x"]["kind"], geo["strips"]["y"]["kind"]) == ("box", "histogram")
    # each strip is exactly what a one-kind plot draws on that axis
    assert geo["strips"]["x"] == marginal_geometry(marginal_series(x, y, kind="box"))["strips"]["x"]
    assert geo["strips"]["y"] == marginal_geometry(marginal_series(x, y))["strips"]["y"]
    flip = marginal_geometry(marginal_series(x, y, kind="histogram", kind_right="box"))
    assert (flip["strips"]["x"]["kind"], flip["strips"]["y"]["kind"]) == ("histogram", "box")


def test_box_rule_and_bins_reach_only_their_own_strip() -> None:
    x, y = _xy()
    s = marginal_series(
        x, y, kind="box", kind_right="histogram", box_rule={"quantile": "avg"},
        bin_y={"width": 0.5, "start": -3.0},
    )
    assert round(s["marginals"]["x"]["q3"], 4) == 0.6896
    edges = s["marginals"]["y"]["edges"]
    assert edges[0] == -3.0 and edges[1] == pytest.approx(-2.5)


def test_group_split_uses_each_axis_kind() -> None:
    x, y = _xy()
    g = [i % 2 for i in range(60)]
    s = marginal_series(x, y, kind="histogram", kind_right="box", group=g)
    geo = marginal_geometry(s)
    assert {st["kind"] for st in geo["group_strips"]["x"] if st} == {"histogram"}
    assert {st["kind"] for st in geo["group_strips"]["y"] if st} == {"box"}
    assert all("band" in st for st in geo["group_strips"]["y"] if st)


def test_unknown_right_kind_is_refused() -> None:
    x, y = _xy()
    with pytest.raises(ValueError, match="marginal kind"):
        marginal_series(x, y, kind_right="bogus")


def test_route_takes_kind_right() -> None:
    x, y = _xy()
    body = {"x": x, "y": y, "kind": "box", "kind_right": "histogram"}
    r = client.post("/api/statplots/marginal", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["kind_right"] == "histogram" and "edges" in r.json()["marginals"]["y"]
    plain = client.post("/api/statplots/marginal", json={"x": x, "y": y})
    assert "kind_right" not in plain.json()
    bad = client.post("/api/statplots/marginal", json={"x": x, "y": y, "kind_right": "bogus"})
    assert bad.status_code == 422


def test_export_draws_a_strip_of_each_kind() -> None:
    x, y = _xy()
    fig = Figure()
    FigureCanvasAgg(fig)
    draw_marginal(fig, x, y, kind="box", kind_right="histogram")
    gids = {c.get_gid() for ax in fig.axes for c in ax.collections}
    assert {"marginal-x-box", "marginal-y-bars"} <= gids
    assert "marginal-x-bars" not in gids and "marginal-y-box" not in gids


def test_export_route_accepts_kind_right() -> None:
    x, y = _xy()
    case: dict[str, Any] = {
        "kind": "marginal", "data": [x, y], "format": "svg",
        "marginal": {"kind": "box", "kind_right": "histogram"},
    }
    assert client.post("/api/export/statplot-figure", json=case).status_code == 200
    bad = {**case, "marginal": {"kind": "box", "kind_right": "bogus"}}
    assert client.post("/api/export/statplot-figure", json=bad).status_code == 422


def _fixture() -> dict[str, Any]:
    p = Path(__file__).parent / "fixtures" / "wire" / "stat_marginal_kinds.json"
    return dict(json.loads(p.read_text(encoding="utf-8"))["cases"])


@pytest.mark.parametrize("name", ["box_hist", "hist_box"])
def test_wire_fixture_is_what_the_calc_makes_and_the_export_draws(name: str) -> None:
    case = _fixture()[name]
    req = case["request"]
    opts = req["marginal"]
    x, y = req["data"]
    series = marginal_series(
        x, y, kind=opts["kind"], kind_right=opts["kind_right"], bins=req["bins"],
        box_rule=opts["box_rule"],
    )
    assert json.loads(json.dumps(series)) == case["response"]
    assert json.loads(json.dumps(marginal_geometry(series))) == case["geometry"]
    fig = Figure()
    FigureCanvasAgg(fig)
    axes = draw_marginal(
        fig, x, y, kind=opts["kind"], kind_right=opts["kind_right"], bins=req["bins"],
        box_rule=opts["box_rule"],
    )
    for axis, kind in (("x", opts["kind"]), ("y", opts["kind_right"])):
        gids = {c.get_gid() for c in axes[axis].collections}
        assert (f"marginal-{axis}-box" in gids) == (kind == "box")
        assert (f"marginal-{axis}-bars" in gids) == (kind == "histogram")
