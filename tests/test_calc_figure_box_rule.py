"""The exported box under a quantile / whisker rule (``calc.figure_box_draw``): the drawn artists
carry the numbers of ``calc.statplots.box_stats`` under the same rule, and a request without a
rule still goes through matplotlib's own ``boxplot`` (today's figure)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.figure import Figure

from quantized.app import app
from quantized.calc.figure_box_draw import draw_boxes
from quantized.calc.figure_statplots import _draw_statplot
from quantized.calc.figure_styles import figure_style
from quantized.calc.statplots import box_stats

client = TestClient(app)
GROUPS = [
    np.array([1.0, 2.0, 2.5, 3.0, 3.2, 12.0]),
    np.array([4.0, 5.0, 5.5, 6.0, 20.0]),
    np.array([1, 2, 4, 8, 16, 32, 64, 128, 256, 512], float),
]
LABELS = ["A", "B", "C"]
KW: dict[str, Any] = {"showmeans": False, "showfliers": True, "patch_artist": False}
RULES: list[dict[str, Any] | None] = [
    None,
    {},
    {"quantile": "avg"},
    {"whisker": "range"},
    {"whisker": "pct", "lo": 10, "hi": 90},
    {"whisker": "sd", "k": 1},
    {"whisker": "iqr", "k": 3, "quantile": "weibull"},
    {"whisker": "none"},
    {"box_lo": 10, "box_hi": 90},
    {"box_lo": 5, "box_hi": 95, "whisker": "pct", "lo": 1, "hi": 99},
    {"box_lo": 40, "box_hi": 60, "quantile": "avg"},
]


def _parts(rule: dict[str, Any] | None) -> Any:
    ax = Figure().subplots()
    return draw_boxes(ax, GROUPS, [1.0, 2.0, 3.0], LABELS, False, rule, dict(KW))


@pytest.mark.parametrize("rule", RULES, ids=str)
def test_the_drawn_box_is_the_numbers_under_the_rule(rule: dict[str, Any] | None) -> None:
    parts = _parts(rule)
    for i, g in enumerate(GROUPS):
        b = box_stats(g, rule=rule)
        assert float(parts["medians"][i].get_ydata()[0]) == pytest.approx(b["median"])
        assert float(parts["whiskers"][2 * i].get_ydata()[1]) == pytest.approx(b["whislo"])
        assert float(parts["whiskers"][2 * i + 1].get_ydata()[1]) == pytest.approx(b["whishi"])
        assert sorted(parts["fliers"][i].get_ydata()) == pytest.approx(b["fliers"])
        q = sorted(float(v) for v in parts["boxes"][i].get_ydata())
        assert q[0] == pytest.approx(b["q1"]) and q[-1] == pytest.approx(b["q3"])


def test_a_rule_moves_the_whiskers_and_outliers_the_default_draws() -> None:
    """Min to max draws no outlier where 1.5 x IQR draws one; Origin's quartile rule moves Q3."""
    default, wide = _parts(None), _parts({"whisker": "range"})
    assert list(default["fliers"][0].get_ydata()) == [12.0]
    assert len(wide["fliers"][0].get_ydata()) == 0
    assert float(wide["whiskers"][1].get_ydata()[1]) == 12.0
    twelve = box_stats(GROUPS[2], rule={"quantile": "avg"})
    assert twelve["q3"] != box_stats(GROUPS[2])["q3"]


def test_the_whole_panel_carries_the_rule_into_its_outlier_dots() -> None:
    ax = Figure().subplots()
    _draw_statplot(
        ax,
        "box",
        [list(g) for g in GROUPS],
        list(LABELS),
        "norm",
        "fd",
        None,
        figure_style("default"),
        marks={"points": "outliers", "summary": "none", "box_rule": {"whisker": "range"}},
    )
    dots = [ln for ln in ax.lines if ln.get_marker() == "o" and ln.get_linestyle() == "None"]
    assert all(len(ln.get_ydata()) == 0 for ln in dots)


def test_the_request_takes_a_rule_and_refuses_a_wrong_one() -> None:
    base = {
        "kind": "box",
        "data": [list(g) for g in GROUPS],
        "labels": LABELS,
        "fmt": "svg",
        "points": "outliers",
        "summary": "none",
        "jitter_width": 0.5,
    }
    ok = client.post("/api/export/statplot-figure", json={**base, "box_rule": {"whisker": "range"}})
    assert ok.status_code == 200, ok.text
    bad = client.post("/api/export/statplot-figure", json={**base, "box_rule": {"whisker": "x"}})
    assert bad.status_code == 422


def test_the_box_edges_are_the_chosen_percentiles_and_the_wire_spells_them() -> None:
    """S4: the box edges are the box_lo / box_hi percentiles and the median stays the 50th (the
    drawn artists: ``test_the_drawn_box_is_the_numbers_under_the_rule``); the request spells them
    ``boxLo`` / ``boxHi`` and refuses a pair the median does not stand inside."""
    g = GROUPS[0]
    b = box_stats(g, rule={"box_lo": 10, "box_hi": 90})
    assert b["q1"] == pytest.approx(float(np.percentile(g, 10)))
    assert b["q3"] == pytest.approx(float(np.percentile(g, 90)))
    assert b["median"] == pytest.approx(float(np.median(g)))
    base = {
        "kind": "box",
        "data": [list(x) for x in GROUPS],
        "labels": LABELS,
        "fmt": "svg",
        "points": "outliers",
        "summary": "none",
        "jitter_width": 0.5,
    }
    ok = client.post(
        "/api/export/statplot-figure", json={**base, "box_rule": {"boxLo": 10, "boxHi": 90}}
    )
    assert ok.status_code == 200, ok.text
    for bad in ({"boxLo": 60, "boxHi": 90}, {"boxLo": 10, "boxHi": 40}):
        r = client.post("/api/export/statplot-figure", json={**base, "box_rule": bad})
        assert r.status_code == 422
