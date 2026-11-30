# ruff: noqa: E501
"""The magnifier inset on a statistics plot (item 51): refusals, the export twin, the routes.

Shared rules live in ``tests/fixtures/wire/stat_inset.json`` (the TS half is
``frontend/src/lib/statInset.test.ts``).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.patches import Rectangle

from quantized.app import create_app
from quantized.calc.figure_categorical import _draw_categorical_bars
from quantized.calc.figure_stat_inset import draw_stat_inset
from quantized.calc.figure_statplots import _draw_statplot, render_statplot_figure
from quantized.calc.figure_styles import figure_style
from quantized.calc.statplots_inset import inset_refusal, validate_stat_inset

FX = json.loads((Path(__file__).parent / "fixtures" / "wire" / "stat_inset.json").read_text("utf-8"))
client = TestClient(create_app())
AT = [0.5, 0.1, 0.4, 0.4]
INSET = {"x": [0.5, 2.5], "y": [1, 3], "domain": {"x": [0.5, 2.5], "y": [0, 10]}, "at": AT, "lines": True}
URL = "/api/export/statplot-figure"


@pytest.mark.parametrize("case", FX["refusals"], ids=lambda c: f"{c['kind']}-{c['message'] is None}")
def test_refusal_words_match_the_fixture(case):
    got = inset_refusal(
        case["kind"], faceted=case.get("faceted", False), nested=case.get("nested", False),
        broken=case.get("broken", False),
    )
    assert got == case["message"]


def _draw(case: dict[str, Any]):
    fig, ax = plt.subplots()
    if case["kind"] == "bar":
        vals = np.array([[1.0], [3.0], [5.0]])

        def draw(a: Any) -> Any:
            return _draw_categorical_bars(a, list("abc"), ["s"], vals, None, False)
    elif case["kind"] == "box":
        rng = np.random.default_rng(1)
        data = [rng.normal(i, 1, 30) for i in range(case["n"])]

        def draw(a: Any) -> Any:
            return _draw_statplot(a, "box", data, list("abc"), "norm", "fd", None, figure_style("default"))
    else:
        sample = np.random.default_rng(2).normal(5, 2, 200)

        def draw(a: Any) -> Any:
            return _draw_statplot(a, "histogram", sample, None, "norm", 12, None, figure_style("default"))
    draw(ax)
    spec = {"x": case["window"]["x"], "y": case["window"]["y"], "domain": case["domain"], "at": AT, "lines": True}
    return fig, ax, draw_stat_inset(ax, spec, draw)


@pytest.mark.parametrize("case", FX["windows"], ids=lambda c: c["kind"])
def test_window_maps_to_the_fixture_fractions_on_the_main_axes(case):
    fig, ax, ins = _draw(case)
    assert ax.get_xlim() == tuple(case["domain"]["x"])
    assert ax.get_ylim() == tuple(case["domain"]["y"])
    assert ins.get_xlim() == pytest.approx(case["window"]["x"])
    assert ins.get_ylim() == pytest.approx(case["window"]["y"])
    outline = next(a for a in ax.get_children() if isinstance(a, Rectangle) and a.get_fill() is False)
    to_frac = ax.transData + ax.transAxes.inverted()
    (x0, y0), (x1, y1) = to_frac.transform(
        [outline.get_xy(), (outline.get_x() + outline.get_width(), outline.get_y() + outline.get_height())]
    )
    np.testing.assert_allclose([x0, y0, x1, y1], case["fractions"], atol=1e-9)
    # the inset's plot area is `at` (top-origin) of the main axes
    left, top, w, h = AT
    mp = ax.get_position()
    want = (mp.x0 + left * mp.width, mp.y0 + (1 - top - h) * mp.height, w * mp.width, h * mp.height)
    np.testing.assert_allclose(ins.get_position().bounds, want, atol=1e-9)
    plt.close(fig)


@pytest.mark.parametrize("case", [c for c in FX["windows"] if "ticks" in c], ids=lambda c: c["kind"])
def test_category_k_sits_where_the_domain_says(case):
    fig, _ax, ins = _draw(case)
    lo, hi = case["window"]["x"]
    assert [int(t) for t in ins.get_xticks() if lo <= t <= hi] == case["ticks"]
    plt.close(fig)


def test_connectors_are_drawn_between_the_outline_and_the_inset():
    fig, ax, _ins = _draw(FX["windows"][0])
    labels = [getattr(c, "get_label", lambda: "")() for c in ax.get_children()]
    assert "_inset_connector" in labels
    plt.close(fig)


def test_validate_requires_the_window_and_domain():
    ok = {"x": [0, 1], "y": [0, 1], "domain": {"x": [0, 2], "y": [0, 2]}, "at": AT}
    assert validate_stat_inset(ok) is None
    assert "inset.x" in str(validate_stat_inset({**ok, "x": [1, 0]}))
    assert "inset.y" in str(validate_stat_inset({k: v for k, v in ok.items() if k != "y"}))
    assert "domain" in str(validate_stat_inset({**ok, "domain": {"x": [0, 2]}}))
    assert "inset.at" in str(validate_stat_inset({**ok, "at": [0.1, 0.1, 0, 0.3]}))


def _box_body(**extra: Any) -> dict[str, Any]:
    return {"kind": "box", "data": [[1, 2, 3, 4], [2, 3, 4, 9]], "labels": ["a", "b"], "fmt": "png", **extra}


def test_route_draws_an_inset_on_box_histogram_and_bar():
    plain = client.post(URL, json=_box_body())
    box = client.post(URL, json=_box_body(inset=INSET))
    assert box.status_code == 200 and box.content != plain.content
    hist = client.post(URL, json={
        "kind": "histogram", "data": [float(v) for v in np.linspace(0, 9, 40)], "fmt": "png",
        "inset": {**INSET, "x": [2, 4], "domain": {"x": [0, 9], "y": [0, 10]}},
    })
    assert hist.status_code == 200
    bar = client.post("/api/export/categorical-figure", json={
        "groups": ["a", "b"], "series": ["s"], "values": [[1], [2]], "fmt": "png",
        "inset": {**INSET, "x": [-0.5, 1.5], "domain": {"x": [-0.5, 1.5], "y": [0, 3]}},
    })
    assert bar.status_code == 200


@pytest.mark.parametrize("kind", ["strip", "qq"])
def test_route_refuses_a_plot_that_takes_none_with_the_screens_words(kind):
    body = {"kind": kind, "data": [[1.0, 2.0, 3.0], [2.0, 3.0, 5.0]] if kind == "strip" else [1.0, 2.0, 3.0, 4.0],
            "fmt": "png", "inset": INSET}
    want = next(c["message"] for c in FX["refusals"] if c["kind"] == kind and not c.get("faceted"))
    r = client.post(URL, json=body)
    assert r.status_code == 422 and r.json()["detail"] == want


def test_route_refuses_nested_axis_facets_and_malformed():
    nested = client.post(URL, json=_box_body(inset=INSET, axis_style={"tiered": True}))
    assert nested.status_code == 422 and "nested" in nested.json()["detail"]
    facets = [{"label": "p", "kind": "box", "data": [[1, 2, 3]], "labels": ["a"]}]
    facet = client.post(URL, json=_box_body(inset=INSET, facets=facets))
    assert facet.status_code == 422 and "facet grid" in facet.json()["detail"]
    bad = client.post(URL, json=_box_body(inset={**INSET, "y": [3, 1]}))
    assert bad.status_code == 422 and "inset.y" in bad.json()["detail"]


def test_renderer_refuses_what_the_predicate_refuses():
    with pytest.raises(ValueError, match="available"):
        render_statplot_figure("strip", [[1.0, 2.0], [2.0, 3.0]], inset=INSET)


# -- a category plot windows a contiguous run of categories (stat-legends2) ----------------------

CATS = FX["category_windows"]


@pytest.mark.parametrize("case", CATS, ids=lambda c: f"{c['kind']}-{c['x']}")
def test_category_window_rule_matches_the_fixture(case):
    got = inset_refusal(case["kind"], x=case["x"], domain_x=case["domain"]["x"])
    assert got == case["message"]


def _cat_window(case: dict[str, Any]) -> dict[str, Any]:
    return {"x": case["x"], "y": [1.0, 3.0], "domain": {"x": case["domain"]["x"], "y": [0.0, 10.0]}, "at": AT, "lines": True}


def _cat_request(case: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    n = round(case["domain"]["x"][1] - case["domain"]["x"][0])
    if case["kind"] == "bar":
        return "/api/export/categorical-figure", {
            "groups": [f"g{i}" for i in range(n)], "series": ["s"], "values": [[1.0 + i] for i in range(n)], "fmt": "png",
            "inset": _cat_window(case),
        }
    return URL, {
        "kind": case["kind"], "data": [[1.0 + i, 2.0 + i, 3.5 + i, 5.0 + i] for i in range(n)],
        "labels": [f"g{i}" for i in range(n)], "fmt": "png", "inset": _cat_window(case),
    }


@pytest.mark.parametrize("case", [c for c in CATS if c["kind"] != "histogram"], ids=lambda c: f"{c['kind']}-{c['x']}")
def test_route_draws_or_refuses_a_category_window_with_the_screens_words(case):
    url, body = _cat_request(case)
    r = client.post(url, json=body)
    if case["message"] is None:
        assert r.status_code == 200, r.text
    else:
        assert r.status_code == 422 and r.json()["detail"] == case["message"]


def test_a_category_window_is_a_different_picture_than_the_whole_axis():
    whole = next(c for c in CATS if c["kind"] == "box" and c["run"] == [0, 4])
    part = next(c for c in CATS if c["kind"] == "box" and c["run"] == [1, 3])
    a = client.post(URL, json=_cat_request(whole)[1]).content
    b = client.post(URL, json=_cat_request(part)[1]).content
    assert a != b


@pytest.mark.parametrize("case", [c for c in CATS if c["run"] and c["kind"] in ("box", "bar")], ids=lambda c: f"{c['kind']}-{c['run']}")
def test_the_inset_shows_exactly_the_windowed_categories(case):
    """The magnifier's axes run over the window: the tick marks inside it are the run's categories."""
    n = round(case["domain"]["x"][1] - case["domain"]["x"][0])
    first = 1 if case["kind"] == "box" else 0  # category k sits at k + 1 (box, violin) or k (bar)
    names = [f"g{i}" for i in range(n)]
    fig, ax = plt.subplots()
    if case["kind"] == "bar":
        vals = np.array([[1.0 + i] for i in range(n)])

        def draw(a: Any) -> Any:
            return _draw_categorical_bars(a, names, ["s"], vals, None, False)
    else:
        data = [np.random.default_rng(i).normal(i, 1, 30) for i in range(n)]

        def draw(a: Any) -> Any:
            return _draw_statplot(a, "box", data, names, "norm", "fd", None, figure_style("default"))
    draw(ax)
    spec = {"x": case["x"], "y": [0, 5], "domain": {"x": case["domain"]["x"], "y": [0, 10]}, "at": AT, "lines": True}
    ins = draw_stat_inset(ax, spec, draw)
    lo, hi = case["x"]
    shown = [int(t) for t in ins.get_xticks() if lo <= t <= hi]
    assert shown == [first + k for k in range(case["run"][0], case["run"][1])]
    plt.close(fig)


def test_the_renderers_refuse_what_the_route_refuses():
    bad = {**INSET, "x": [1.0, 2.0], "domain": {"x": [0.5, 2.5], "y": [0, 10]}}
    with pytest.raises(ValueError, match="whole categories"):
        render_statplot_figure("box", [[1.0, 2.0], [2.0, 3.0]], inset=bad)
    from quantized.calc.figure_categorical import render_categorical_figure

    with pytest.raises(ValueError, match="whole categories"):
        render_categorical_figure(["a", "b"], ["s"], [[1.0], [2.0]], inset={**bad, "domain": {"x": [-0.5, 1.5], "y": [0, 3]}})


CARRIED = [c for c in FX["carried_windows"] if c["kind"] != "histogram"]  # a histogram window is the route test's


@pytest.mark.parametrize("case", CARRIED, ids=lambda c: f"{c['kind']}-from-{c['saved'].get('stat', 'untagged')}")
def test_the_export_inset_shows_the_fixture_window_never_a_carried_one(case):
    """C2: the screen resolves a saved window to the fixture's `window`; the export draws exactly that, so the
    inset's axes are it (a Histogram's 4-16 count window never reaches a Bar whose domain ends at 10)."""
    fig, ax = plt.subplots()
    n = round(case["domain"]["x"][1] - case["domain"]["x"][0])
    names = [f"g{i}" for i in range(n)]
    if case["kind"] == "bar":
        vals = np.array([[1.0 + i] for i in range(n)])

        def draw(a: Any) -> Any:
            return _draw_categorical_bars(a, names, ["s"], vals, None, False)
    elif case["kind"] == "box":
        data = [np.random.default_rng(i).normal(i, 1, 30) for i in range(n)]

        def draw(a: Any) -> Any:
            return _draw_statplot(a, "box", data, names, "norm", "fd", None, figure_style("default"))
    draw(ax)
    win = case["window"]
    spec = {"x": win["x"], "y": win["y"], "domain": case["domain"], "at": AT, "lines": True}
    ins = draw_stat_inset(ax, spec, draw)
    np.testing.assert_allclose(ins.get_ylim(), win["y"], rtol=1e-9)
    np.testing.assert_allclose(ins.get_xlim(), win["x"], rtol=1e-9)
    plt.close(fig)
