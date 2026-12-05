"""The bar rule of a statistics bar chart (``fixtures/wire/bar_geometry.json``; the canvas half is
``lib/barGeometry.test.ts``): the figure draws its bars where the fixture says."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest

from quantized.calc.figure_bar_geometry import BAR_CAP, BAR_CLUSTER, BAR_FILL, bar_geometry
from quantized.calc.figure_categorical import _draw_categorical_bars

matplotlib.use("Agg")
FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "bar_geometry.json").read_text(encoding="utf-8")
)
CASES = FIX["cases"]


def _ids(case: dict[str, Any]) -> str:
    return f"{case['n_series']}{'-stacked' if case['stacked'] else ''}"


def test_the_constants_are_the_fixtures() -> None:
    assert (BAR_CLUSTER, BAR_FILL, BAR_CAP) == (FIX["cluster"], FIX["fill"], FIX["cap"])


@pytest.mark.parametrize("case", CASES, ids=_ids)
def test_bar_geometry_is_the_fixture(case: dict[str, Any]) -> None:
    got = bar_geometry(case["n_series"], case["stacked"])
    want = [(b["offset"], b["width"]) for b in case["bars"]]
    assert len(got) == len(want)
    for (go, gw), (wo, ww) in zip(got, want, strict=True):
        assert go == pytest.approx(wo) and gw == pytest.approx(ww)


@pytest.mark.parametrize("case", CASES, ids=_ids)
def test_the_figure_draws_its_bars_where_the_fixture_says(case: dict[str, Any]) -> None:
    from matplotlib.figure import Figure

    n = case["n_series"]
    ax = Figure().subplots()
    vals = np.arange(1.0, 2 * n + 1).reshape(2, n)
    _draw_categorical_bars(
        ax, ["a", "b"], [f"s{i}" for i in range(n)], vals, None, case["stacked"]
    )
    patches = [p for p in ax.patches if p.get_width() > 0]
    per_group = len(case["bars"])
    for gi in range(2):  # category gi stands at x = gi (the bar figure counts slots from 0)
        drawn = sorted(
            (p.get_x() + p.get_width() / 2 - gi, p.get_width())
            for p in patches
            if abs(p.get_x() + p.get_width() / 2 - gi) < 0.5
        )
        want = sorted((b["offset"], b["width"]) for b in case["bars"])
        assert len(drawn) >= per_group
        # a stack draws one patch per series at the same place
        step = max(1, len(drawn) // per_group)
        for (go, gw), (wo, ww) in zip(drawn[::step], want, strict=False):
            assert go == pytest.approx(wo) and gw == pytest.approx(ww)


_RULE_IDS = lambda c: f"{c['n_series']}-{c['cluster']}-{c['fill']}"  # noqa: E731


@pytest.mark.parametrize("case", FIX["rule_cases"], ids=_RULE_IDS)
def test_a_chosen_width_and_gap_is_the_fixtures(case: dict[str, Any]) -> None:
    rule = (case["cluster"], case["fill"])
    got = bar_geometry(case["n_series"], case["stacked"], rule)
    want = [(b["offset"], b["width"]) for b in case["bars"]]
    assert len(got) == len(want)
    for (go, gw), (wo, ww) in zip(got, want, strict=True):
        assert go == pytest.approx(wo) and gw == pytest.approx(ww)


@pytest.mark.parametrize("case", FIX["percent"], ids=lambda c: f"{c['bar_width']}-{c['bar_gap']}")
def test_the_requests_percent_become_the_rule(case: dict[str, Any]) -> None:
    from quantized.routes.export_bar_geometry import BarGeometryFields

    got = BarGeometryFields(bar_width=case["bar_width"], bar_gap=case["bar_gap"]).bar_rule()
    if case["rule"] is None:
        assert got is None
    else:
        assert got == pytest.approx(tuple(case["rule"]))


def test_the_figure_draws_the_chosen_bars() -> None:
    from matplotlib.figure import Figure

    ax = Figure().subplots()
    vals = np.arange(1.0, 5.0).reshape(2, 2)
    _draw_categorical_bars(ax, ["a", "b"], ["s0", "s1"], vals, None, False, geometry=(0.6, 1.0))
    widths = sorted({round(float(p.get_width()), 9) for p in ax.patches})
    assert widths == [0.3]
    centres = sorted(round(float(p.get_x() + p.get_width() / 2), 9) for p in ax.patches)
    assert centres == [-0.15, 0.15, 0.85, 1.15]


def test_the_route_takes_width_and_gap_and_default_is_unchanged() -> None:
    import re

    from fastapi.testclient import TestClient

    from quantized.app import app

    client = TestClient(app)
    body = {"groups": ["a", "b"], "series": ["y"], "values": [[1.0], [2.0]], "fmt": "svg"}

    def svg(**extra: Any) -> str:
        r = client.post("/api/export/categorical-figure", json={**body, **extra})
        assert r.status_code == 200, r.text
        return re.sub(r"<dc:date>[^<]*</dc:date>|[mp][0-9a-f]{10}", "", r.text)

    plain = svg()
    assert svg(bar_width=80, bar_gap=15) == plain  # the defaults draw the figure of before
    assert svg(bar_width=50) != plain
    assert svg(bar_gap=0) != plain
    for bad in ({"bar_width": 5}, {"bar_gap": 95}):
        r = client.post("/api/export/categorical-figure", json={**body, **bad})
        assert r.status_code == 422


def test_the_route_takes_the_legends_corner_and_absent_is_the_figure_of_before() -> None:
    import re

    from fastapi.testclient import TestClient

    from quantized.app import app

    client = TestClient(app)
    body = {
        "groups": ["a", "b"], "series": ["x", "y"], "values": [[1.0, 2.0], [2.0, 3.0]],
        "fmt": "svg",
    }

    def svg(**extra: Any) -> str:
        r = client.post("/api/export/categorical-figure", json={**body, **extra})
        assert r.status_code == 200, r.text
        return re.sub(r"<dc:date>[^<]*</dc:date>|[mp][0-9a-f]{10}", "", r.text)

    plain = svg()
    assert svg(legend_loc=None) == plain
    assert svg(legend_loc="lower right") != plain
    assert svg(legend_loc="upper left") != svg(legend_loc="upper right")
    assert svg(legend_loc="outside") not in (plain, svg(legend_loc="upper right"))
    r = client.post("/api/export/categorical-figure", json={**body, "legend_loc": "middle"})
    assert r.status_code == 422
