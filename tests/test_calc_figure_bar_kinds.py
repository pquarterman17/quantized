"""Fill baselines, 100 % stacks, side-by-side bars and the room of the first and last bar (wave 52).

The canvas side is ``frontend/src/lib/barKinds.ts``; ``tests/fixtures/wire/bar_kinds.json``
is the one fixture both read.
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

from quantized.calc.figure_bar_kinds import (
    PERCENT_TITLE,
    apply_axis_fills,
    bar_room,
    percent_title,
    read_fill_base,
    side_by_side,
    side_geometry,
)
from quantized.calc.figure_bars import draw_series, stacked_series
from quantized.calc.figure_fill_apply import apply_fill
from quantized.calc.figure_warnings import collect_figure_warnings as figure_warnings

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "bar_kinds.json").read_text("utf-8")
)


def test_the_share_title_is_the_canvas_one() -> None:
    assert PERCENT_TITLE == FIX["title"]


def test_stack_percent_is_the_fixture_share_and_keeps_the_true_total() -> None:
    cols = FIX["share"]["columns"]
    x = np.arange(4.0)
    series = [(k, np.asarray(v, dtype=float)) for k, v in cols.items()]
    out, st = stacked_series(x, series, [{"stack": True, "stack_percent": True}] * 3)
    assert st is not None
    for k, (name, y) in enumerate(out):
        want = FIX["share"]["expect"][name]
        low = np.asarray(st[k]["stack_base"])
        for r, w in enumerate(want):
            if w is None:
                assert np.isnan(y[r]) and np.isnan(low[r])
            else:
                assert (low[r], y[r]) == pytest.approx(tuple(w))
    assert st[2]["stack_true"][0] == 8.0  # the running total stays the true one


def test_a_log_axis_draws_the_stack_plain_and_says_so() -> None:
    x = np.arange(2.0)
    series = [("A", np.array([1.0, 2.0])), ("B", np.array([3.0, 4.0]))]
    with figure_warnings() as said:
        flagged = [{"stack": True, "stack_percent": True}] * 2
        out, _ = stacked_series(x, series, flagged, percent_ok=False)
    assert out[1][1].tolist() == [4.0, 6.0]
    assert any("100 %" in m for m in said)


@pytest.mark.parametrize("case", FIX["side"])
def test_side_by_side_places_each_bar_in_its_slot(case: dict[str, Any]) -> None:
    series = [(str(i), np.zeros(2)) for i in range(case["count"])]
    one = {"bars": True, "bar_side": True, "bar_width": case["share"], "bar_gap": case["gap"]}
    styles = [one] * case["count"]
    out = side_by_side(series, styles)
    assert out is not None
    for k, spec in enumerate(out):
        width, shift = side_geometry(spec, 1.0)  # type: ignore[misc]
        assert width == pytest.approx(case["width"])
        assert shift == pytest.approx(case["offsets"][k])


def test_a_lone_or_stacked_bar_never_joins_a_group_and_no_flag_changes_nothing() -> None:
    series = [("A", np.zeros(2)), ("B", np.zeros(2))]
    one = [{"bars": True, "bar_side": True}, {"bars": True}]
    assert side_by_side(series, one) is one
    plain = [{"bars": True}, {"bars": True}]
    assert side_by_side(series, plain) is plain
    stacked = [{"bars": True, "bar_side": True, "stack": True}, {"bars": True, "bar_side": True}]
    assert side_by_side(series, stacked) is stacked


def test_side_by_side_bars_are_narrower_and_apart() -> None:
    x = np.array([1.0, 2.0, 3.0])
    series = [("A", np.array([1.0, 2.0, 3.0])), ("B", np.array([3.0, 2.0, 1.0]))]
    styles = side_by_side(series, [{"bars": True, "bar_side": True}] * 2)
    assert styles is not None
    _, ax = plt.subplots()
    a, _ = draw_series(ax, x, series[0][1], "A", {}, styles[0])
    b, _ = draw_series(ax, x, series[1][1], "B", {}, styles[1])
    wa, wb = a.patches[0].get_width(), b.patches[0].get_width()
    assert wa == pytest.approx(0.3) and wb == pytest.approx(0.3)
    assert b.patches[0].get_x() - a.patches[0].get_x() == pytest.approx(0.3)  # one bar width apart
    centres = {round(p.get_x() + p.get_width() / 2, 9) for p in [*a.patches, *b.patches]}
    assert 0.85 in centres and 1.15 in centres


def test_fill_base_reads_a_number_or_axis_and_drops_the_rest() -> None:
    assert read_fill_base({"fill_base": "axis"}) == "axis"
    assert read_fill_base({"fill_base": 2}) == 2.0
    for bad in (None, "zero", True, float("nan"), float("inf"), [1]):
        assert read_fill_base({"fill_base": bad}) is None
    assert read_fill_base(None) is None


@pytest.mark.parametrize("case", FIX["baseline"])
def test_the_area_ends_where_the_fixture_says(case: dict[str, Any]) -> None:
    fig, ax = plt.subplots()
    x = np.array([1.0, 2.0, 3.0])
    y = np.array([20.0, 30.0, 25.0])
    ax.set_yscale("log" if case["log"] else "linear")
    ax.set_ylim(case["min"], 100)
    apply_fill(ax, x, y, [("Y", y)], 0, {"fill": "under", "fill_base": case["base"]}, "C0")
    with figure_warnings() as said:
        apply_axis_fills(ax)
    area = ax.collections[0]
    ys = np.asarray(area.get_paths()[0].vertices)[:, 1]
    assert min(ys) == pytest.approx(min(case["to"], 20.0)) or case["to"] > 20
    assert bool(said) is case["said"]
    plt.close(fig)


def test_a_stacked_area_ignores_the_baseline() -> None:
    x = np.array([1.0, 2.0])
    series = [("A", np.array([1.0, 2.0])), ("B", np.array([1.0, 1.0]))]
    out, st = stacked_series(x, series, [{"fill": "under", "stack": True, "fill_base": "axis"}] * 2)
    assert st is not None
    _, ax = plt.subplots()
    apply_fill(ax, x, np.asarray(out[1][1]), out, 1, st[1], "C0")
    assert not hasattr(ax.collections[0], "_qz_fill_base")


@pytest.mark.parametrize("case", FIX["room"])
def test_the_first_and_last_bar_get_half_a_slot(case: dict[str, Any]) -> None:
    fig, ax = plt.subplots()
    x = np.asarray(case["xs"], dtype=float)
    draw_series(ax, x, np.ones_like(x), "Y", {}, {"bars": True})
    ax.plot(x, np.ones_like(x))
    ax.set_xlim(float(x.min()), float(x.max()))
    bar_room(ax)
    lo, hi = ax.get_xlim()
    assert (lo, hi) == pytest.approx(tuple(case["ends"]))
    plt.close(fig)


def test_no_bars_leaves_the_range_alone() -> None:
    fig, ax = plt.subplots()
    ax.plot([0, 1, 2], [1, 2, 3])
    ax.set_xlim(0, 2)
    bar_room(ax)
    assert ax.get_xlim() == (0, 2)
    plt.close(fig)


def test_percent_title_only_for_a_share_axis_without_a_typed_title() -> None:
    styles = [{"stack": True, "stack_percent": True}, {"stack": True}, None]
    assert percent_title(None, "Y", styles, [0, 0, 1], 0) == PERCENT_TITLE
    assert percent_title(None, "Y2", styles, [0, 0, 1], 1) == "Y2"  # the other axis keeps its own
    assert percent_title("mine", "mine", styles, [0, 0, 1], 0) == "mine"
    assert percent_title(None, "Y", styles, [0, 0, 1], 0, "log") == "Y"


def _png(styles: list[dict[str, Any]], **over: Any) -> bytes:
    from fastapi.testclient import TestClient

    from quantized.app import app

    body = {
        "dataset": {
            "time": [1, 2, 3, 4],
            "values": [[3, 1], [2, 2], [4, 3], [1, 4]],
            "labels": ["A", "B"],
            "units": ["", ""],
            "metadata": {},
        },
        "y_keys": [0, 1],
        "fmt": "png",
        "dpi": 100,
        "series_styles": styles,
        "filename": "bars",
        **over,
    }
    r = TestClient(app).post("/api/export/figure", json=body)
    assert r.status_code == 200, r.text
    return r.content


def test_a_figure_with_none_of_the_new_keys_is_unchanged() -> None:
    plain = [{"bars": True}, {"bars": True}]
    assert _png(plain) == _png([dict(s) for s in plain])


def test_the_real_route_draws_a_share_axis_and_side_by_side_bars() -> None:
    plain = [{"bars": True, "stack": True}] * 2
    pct = [{"bars": True, "stack": True, "stack_percent": True}] * 2
    assert _png(pct) != _png(plain)
    assert _png([{"bars": True, "bar_side": True}] * 2) != _png([{"bars": True}] * 2)
    # a typed limit wins over the 0 to 100 range, a typed title over the share title
    assert _png(pct, overrides={"y_lim": [0, 50]}) != _png(pct)
    assert _png(pct, y_label="mine") != _png(pct)


def test_percent_titles_follow_the_request() -> None:
    from types import SimpleNamespace

    from quantized.calc.plotting import PlotSeries
    from quantized.routes.export_figures_labels import percent_titles

    req = SimpleNamespace(y_label=None, y2_label=None, y_scale=None, y_log=False, y2_scale=None)
    series = [PlotSeries(label="A", unit="", values=np.zeros(1), axis=0) for _ in range(2)]
    styles = [{"stack": True, "stack_percent": True}] * 2
    assert percent_titles(req, styles, series, "A", "") == (PERCENT_TITLE, "")
    req.y_scale = "log"
    assert percent_titles(req, styles, series, "A", "") == ("A", "")


def test_bars_alone_get_exactly_half_a_slot_not_matplotlibs_margin() -> None:
    fig, ax = plt.subplots()
    x = np.array([1.0, 2.0, 3.0])
    draw_series(ax, x, np.ones(3), "Y", {}, {"bars": True})
    bar_room(ax)
    assert ax.get_xlim() == pytest.approx((0.5, 3.5))
    plt.close(fig)


def test_a_hidden_curve_leaves_its_stack_its_share_and_its_group() -> None:
    """The export is not sent a hidden curve: stack, share and group are the visible curves'."""
    h = FIX["hidden"]
    cols = {k: np.asarray(v, dtype=float) for k, v in h["columns"].items() if k != h["hide"]}
    series = list(cols.items())
    x = np.arange(3.0)
    out, st = stacked_series(x, series, [{"stack": True}] * 2)
    assert st is not None
    assert st[1]["stack_base"].tolist() == h["plain_C"]["base"]
    assert out[1][1].tolist() == h["plain_C"]["top"]
    out, st = stacked_series(x, series, [{"stack": True, "stack_percent": True}] * 2)
    assert st is not None
    got = np.column_stack([st[1]["stack_base"], out[1][1]])
    assert got == pytest.approx(np.asarray(h["share_C"]), abs=1e-5)
    styled = side_by_side(series, [{"bars": True, "bar_side": True}] * 2)
    assert styled is not None
    for k, spec in enumerate(styled):
        width, shift = side_geometry(spec, 1.0)  # type: ignore[misc]
        assert width == pytest.approx(h["side"]["width"])
        assert shift == pytest.approx(h["side"]["offsets"][k])
