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
