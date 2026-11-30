"""Opt-in Stat Stage options: the marginal plot's explicit bin width per axis, and the ridgeline's
per-ridge colours, legend (and x title, which rides the request's ``x_label``).

Every count is checked against ``np.histogram`` on edges written out by hand, never against the
module's own helper; the screen's twin is ``Stage/statDist2Extra.test.ts``, pinned to the wire
fixture ``tests/fixtures/wire/stat_dist2_extra.json``.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.figure import Figure

from quantized.app import app
from quantized.calc.figure_dist2 import draw_marginal, draw_ridgeline
from quantized.calc.statplots import histogram
from quantized.calc.statplots_binwidth import MAX_WIDTH_BINS, bin_spec, width_edges
from quantized.calc.statplots_marginal import marginal_geometry, marginal_series
from quantized.calc.statplots_ridge_style import ridge_legend_rows, ridge_palette

client = TestClient(app)
FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_dist2_extra.json").read_text("utf-8")
)
X, Y = FX["marginal"]["request"]["data"]
OPTS = FX["marginal"]["request"]["marginal"]
BIN_X, BIN_Y = OPTS["bin_x"], OPTS["bin_y"]


# -- the edges --------------------------------------------------------------------------------


def test_width_edges_are_the_grid_up_to_the_maximum() -> None:
    v = np.array([-2.5, -1.2, 0.0, 0.3, 2.5])
    assert width_edges(v, 0.5, -2.5).tolist() == [-2.5 + 0.5 * k for k in range(11)]
    # no start: the smallest value; the last edge reaches the largest
    e = width_edges(np.array([1.0, 2.2, 3.1]), 1.0)
    assert e.tolist() == [1.0, 2.0, 3.0, 4.0]


def test_a_value_on_the_last_edge_stays_in_the_last_bin() -> None:
    e = width_edges(np.array([0.0, 0.3]), 0.1)  # 0.3 / 0.1 = 2.9999999999999996 in floats
    assert e.size == 4 and e[-1] >= 0.3 - 1e-12
    assert np.histogram([0.0, 0.3], bins=e)[0].sum() == 2


def test_a_start_above_the_minimum_drops_the_values_below_it() -> None:
    v = np.array([0.0, 1.0, 2.0, 3.0])
    e = width_edges(v, 1.0, 1.0)
    assert e.tolist() == [1.0, 2.0, 3.0]
    assert np.histogram(v, bins=e)[0].tolist() == [1, 2]  # 0.0 is outside; 3.0 closes the last bin


@pytest.mark.parametrize("width", [0, -1, float("nan"), float("inf"), True, "1"])
def test_a_bad_width_is_refused(width: Any) -> None:
    with pytest.raises(ValueError):
        bin_spec({"width": width})


def test_a_bad_start_a_start_past_the_data_and_too_many_bins_are_refused() -> None:
    with pytest.raises(ValueError):
        bin_spec({"width": 1, "start": float("nan")})
    with pytest.raises(ValueError, match="above every value"):
        width_edges(np.array([1.0, 2.0]), 1.0, 5.0)
    with pytest.raises(ValueError, match="bins"):
        width_edges(np.array([0.0, float(MAX_WIDTH_BINS)]), 0.5)


# -- the marginal series ----------------------------------------------------------------------


def test_marginal_counts_equal_numpy_on_the_same_edges() -> None:
    r = marginal_series(X, Y, kind="histogram", bins="sturges", bin_x=BIN_X, bin_y=BIN_Y)
    ex = [float(k) for k in range(13)]  # start 0, width 1, to 12 (the data's maximum)
    assert r["marginals"]["x"]["edges"] == ex
    assert r["marginals"]["x"]["counts"] == np.histogram(X, bins=ex)[0].tolist()
    ymin = min(Y)  # no start: the axis's smallest value, then steps of 2
    edges_y = r["marginals"]["y"]["edges"]
    assert edges_y[0] == pytest.approx(ymin) and np.diff(edges_y) == pytest.approx(2.0)
    assert edges_y[-1] >= max(Y) and edges_y[-2] < max(Y)
    assert r["marginals"]["y"]["counts"] == np.histogram(Y, bins=edges_y)[0].tolist()
    assert sum(r["marginals"]["x"]["counts"]) == len(X) == sum(r["marginals"]["y"]["counts"])


def test_the_fixture_response_is_what_the_calc_returns() -> None:
    r = marginal_series(X, Y, kind="histogram", bins="sturges", bin_x=BIN_X, bin_y=BIN_Y)
    assert r["marginals"] == FX["marginal"]["response"]["marginals"]
    assert marginal_geometry(r)["strips"] == FX["marginal"]["geometry"]["strips"]


def test_no_width_is_the_named_rule_unchanged() -> None:
    plain = marginal_series(X, Y, kind="histogram", bins="sturges")
    h = histogram(X, bins="sturges")
    assert plain["marginals"]["x"] == {"edges": h["edges"], "counts": h["counts"]}
    off = marginal_series(X, Y, kind="histogram", bins="sturges", bin_x=None, bin_y=None)
    assert off["marginals"] == plain["marginals"]


def test_one_axis_can_take_a_width_while_the_other_keeps_the_rule() -> None:
    r = marginal_series(X, Y, kind="histogram", bins="sturges", bin_x=BIN_X)
    assert r["marginals"]["y"]["edges"] == histogram(Y, bins="sturges")["edges"]
    assert r["marginals"]["x"]["edges"][:3] == [0.0, 1.0, 2.0]


def test_a_group_split_keeps_the_pooled_width_edges() -> None:
    g = [i % 2 for i in range(len(X))]
    r = marginal_series(X, Y, kind="histogram", bins="sturges", group=g, bin_x=BIN_X)
    pooled = r["marginals"]["x"]
    groups = r["marginals"]["groups"]["x"]
    assert all(d["edges"] == pooled["edges"] for d in groups)
    assert [sum(c) for c in zip(*(d["counts"] for d in groups), strict=True)] == pooled["counts"]


def test_box_and_rug_strips_ignore_a_width() -> None:
    a = marginal_series(X, Y, kind="box", bin_x=BIN_X)
    assert a["marginals"] == marginal_series(X, Y, kind="box")["marginals"]
    with pytest.raises(ValueError):  # but a malformed spec is refused whatever the strip
        marginal_series(X, Y, kind="rug", bin_x={"width": 0})


# -- the routes -------------------------------------------------------------------------------


def test_route_takes_the_width_and_refuses_a_bad_one() -> None:
    body = {"x": X, "y": Y, "kind": "histogram", "bins": "sturges", "bin_x": BIN_X, "bin_y": BIN_Y}
    r = client.post("/api/statplots/marginal", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["marginals"] == FX["marginal"]["response"]["marginals"]
    for bad in ({"width": 0}, {"width": -1}, {"width": 1, "start": 99.0}, {"width": 1e-9}):
        resp = client.post("/api/statplots/marginal", json={**body, "bin_x": bad})
        assert resp.status_code == 422, bad


def _export(req: dict[str, Any]) -> Any:
    return client.post("/api/export/statplot-figure", json=req)


def test_export_draws_the_same_bars_as_the_series() -> None:
    axes = draw_marginal(Figure(), X, Y, kind="histogram", bins="sturges", bin_x=BIN_X, bin_y=BIN_Y)
    bars = next(c for c in axes["x"].collections if c.get_gid() == "marginal-x-bars")
    assert [p.vertices[0][0] for p in bars.get_paths()] == [float(k) for k in range(12)]
    strip = FX["marginal"]["geometry"]["strips"]["x"]["bars"]
    assert [p.vertices[2][1] for p in bars.get_paths()] == pytest.approx([b[2] for b in strip])


def test_export_route_accepts_the_width_and_refuses_a_bad_one() -> None:
    req = FX["marginal"]["request"]
    ok = _export({**req, "fmt": "svg"})
    assert ok.status_code == 200, ok.text
    plain = _export({**req, "marginal": {"kind": "histogram"}, "fmt": "svg"})
    assert plain.status_code == 200 and plain.content != ok.content  # the width changed the bars
    bad = _export({**req, "marginal": {"kind": "histogram", "bin_x": {"width": 0}}})
    assert bad.status_code == 422


# -- ridgeline colours and legend -------------------------------------------------------------


def test_ridge_palette_replaces_entries_by_index() -> None:
    pal = ["#111111", "#222222", "#333333", "#444444"]
    assert ridge_palette(pal, ["#abcdef", None, "#000000"]) == [
        "#abcdef", "#222222", "#000000", "#444444",
    ]
    assert ridge_palette(pal, None) == pal and ridge_palette(None, None) is None
    assert ridge_palette(pal, [None, None]) == pal  # an all-default list changes nothing


def test_ridge_palette_refuses_what_screen_and_export_could_not_agree_on() -> None:
    with pytest.raises(ValueError, match="at most"):
        ridge_palette(None, ["#000000"] * 9)
    with pytest.raises(ValueError, match="hex"):
        ridge_palette(None, ["red"])
    with pytest.raises(ValueError, match="palette"):
        ridge_palette(["#111111"], ["#000000", "#000001"])


def test_legend_rows_follow_the_ridges() -> None:
    assert ridge_legend_rows(["A", "B"], ["#111111", None], 3) == [
        ("A", "#111111"), ("B", "C1"), ("group 3", "C2"),
    ]


def test_an_empty_ridge_label_reads_group_k_like_the_screen() -> None:
    fx = FX["ridgeline"]["legend_rows_blank_label"]
    rows = ridge_legend_rows(fx["labels"], fx["colors"], 2)
    assert [list(r) for r in rows] == fx["rows"]


@pytest.mark.parametrize("width", [1e-300, 1e-320, 5e-324])
def test_a_width_far_below_the_spread_is_refused_by_number_not_by_a_python_error(
    width: float,
) -> None:
    with pytest.raises(ValueError, match=r"makes more than .* bins; at most 10000"):
        width_edges(np.array([0.0, 1e300]), width)
    with pytest.raises(ValueError, match="at most 10000") as exc:
        width_edges(np.array([0.0, 1.0]), width, -1e300)
    assert len(str(exc.value)) < 100  # no 300-digit bin count


def _ridge_request(**ridge: Any) -> dict[str, Any]:
    req = FX["ridgeline"]["request"]
    return {**req, "ridgeline": {**req["ridgeline"], **ridge}}


def _svg(resp: Any) -> str:
    assert resp.status_code == 200, resp.text
    return str(resp.content.decode("utf-8"))


def test_export_paints_each_ridge_in_its_final_colour() -> None:
    svg = _svg(_export(_ridge_request()))
    for color in FX["ridgeline"]["colors_final"]:
        assert color in svg
    # the replaced entry shows only where asked: without colours the palette's own is drawn
    plain = _svg(_export(_ridge_request(colors=None, legend=False)))
    assert "#515151" not in plain and "#4e79a7" in plain


def test_export_legend_names_every_ridge_and_follows_the_switch() -> None:
    on = _svg(_export(_ridge_request()))
    off = _svg(_export(_ridge_request(legend=False)))
    assert 'id="ridge-legend"' in on and 'id="ridge-legend"' not in off
    ax = Figure().subplots()
    draw_ridgeline(
        ax, [[1, 2, 3, 4], [2, 3, 4, 9]], ["A", "B"], colors=["#111111", "#222222"], legend=True
    )
    leg = ax.get_legend()
    assert leg is not None
    assert [t.get_text() for t in leg.get_texts()] == ["A", "B"]
    got = [h.get_facecolor()[:3] for h in leg.legend_handles]
    assert np.allclose(got, [(17 / 255,) * 3, (34 / 255,) * 3])
    rows = ridge_legend_rows(["A", "B", "C"], FX["ridgeline"]["colors_final"], 3)
    assert FX["ridgeline"]["legend_rows"] == [list(r) for r in rows]


def test_export_refuses_a_bad_ridge_colour() -> None:
    assert _export(_ridge_request(colors=["red"])).status_code == 422
    assert _export(_ridge_request(colors=["#000000"] * 9)).status_code == 422


def test_a_facet_grid_shares_the_replaced_entries() -> None:
    req = FX["ridgeline"]["request"]
    groups = req["data"]
    panel = {"type": "ridgeline", "overlap": 1.0, "bw": "scott", "colors": ["#515151"],
             "legend": True}
    facets = [
        {"label": f"p{i}", "kind": "ridgeline", "data": groups, "labels": req["labels"],
         "color_levels": [0, 1, 2], "dist3": panel}
        for i in range(2)
    ]
    body = {"kind": "ridgeline", "data": groups, "facets": facets, "fmt": "svg",
            "palette": req["palette"]}
    svg = _svg(_export(body))
    assert svg.count("#515151") >= 2 and svg.count('id="ridge-legend"') == 2
