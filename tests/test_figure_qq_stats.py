"""The statistics box of a Q-Q plot (``calc.figure_qq_stats``), pinned by the wire fixture
``tests/fixtures/wire/stat_qq_box.json`` that the canvas side loads too: the same lines, A2 equal to
scipy's, the p-value the cited formula's, and the export carrying the box through the real route."""

from __future__ import annotations

import json
import re
import warnings
from pathlib import Path
from typing import Any

import pytest
import scipy.stats as sps
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_qq_stats import (
    ad_p_value,
    anderson_darling_a2,
    qq_stats_lines,
)

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_qq_box.json").read_text(encoding="utf-8")
)
client = TestClient(app)


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["name"])
def test_the_lines_are_the_fixtures(case: dict[str, Any]) -> None:
    assert qq_stats_lines(case["obs"], case["rows"], case["dist"]) == case["lines"]


@pytest.mark.parametrize("case", [c for c in FIX["cases"] if "a2" in c], ids=lambda c: c["name"])
def test_a2_is_scipys_and_p_is_the_formulas(case: dict[str, Any]) -> None:
    obs = case["obs"]
    assert anderson_darling_a2(obs) == pytest.approx(case["scipy_a2"], rel=1e-9)
    assert ad_p_value(case["a2"], len(obs)) == pytest.approx(case["p"], rel=1e-12)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        lib = float(sps.anderson(obs, "norm", method="interpolate").pvalue)
    if 0.011 < lib < 0.149:  # the library's table is clipped to 0.01 .. 0.15
        assert ad_p_value(case["a2"], len(obs)) == pytest.approx(lib, abs=0.01)


def test_a_far_outlier_keeps_a2_finite() -> None:
    obs = [(i * 37) % 101 / 10 for i in range(1999)] + [5000.0]  # the vitest's twin
    assert anderson_darling_a2(obs) == pytest.approx(725.115774353575, rel=1e-9)


def test_the_published_breakpoints() -> None:
    for b in FIX["breakpoints"]:
        assert ad_p_value(b["astar"] / (1 + 0.75 / 20 + 2.25 / 400), 20) == pytest.approx(
            b["p"], rel=1e-12
        )
    assert ad_p_value(0.752, 10**9) == pytest.approx(0.05, abs=0.005)


def _svg(stats: list[str] | None, dist: str = "norm") -> str:
    obs = FIX["cases"][0]["obs"]
    opts: dict[str, Any] = {"type": "qq"}
    if stats is not None:
        opts["stats"] = stats
    r = client.post(
        "/api/export/statplot-figure",
        json={
            "kind": "qq",
            "data": obs,
            "dist": dist,
            "fmt": "svg",
            "dist3": opts,
        },
    )
    assert r.status_code == 200, r.text
    return r.text


def test_the_export_draws_the_box_and_an_untouched_plot_does_not() -> None:
    plain = _svg(None)
    boxed = _svg(["mean", "n", "p"])
    assert 'id="qq-stats"' not in plain
    assert 'id="qq-stats"' in boxed
    ids = re.compile(r'(id="|#)(m|p)?[0-9a-f]{8,10}')  # matplotlib's random glyph ids
    flat = _svg([])  # an empty list is the plot as it was
    assert len(ids.sub("", plain)) == len(ids.sub("", flat))
    assert len(boxed) > len(plain)


def test_the_route_refuses_an_unknown_row() -> None:
    r = client.post(
        "/api/export/statplot-figure",
        json={
            "kind": "qq",
            "data": [1, 2, 3, 4],
            "fmt": "svg",
            "dist3": {"type": "qq", "stats": ["bogus"]},
        },
    )
    assert r.status_code == 422
