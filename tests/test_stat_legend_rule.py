"""The split histogram, split violin, paired and lollipop legends follow the plot's own legend
setting (``PlotView.showLegend``), as the Bar's does (``test_stat_bar_legend.py``).

Shared rules: ``fixtures/wire/stat_legend_rule.json`` (the screen half is
``Stage/statLegendRule.test.tsx``). A request that carries no ``legend`` key keeps its legend, as
every earlier client did; the legend the key switches off is the one the plot draws, never a
marker, tick or axis text.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app

client = TestClient(create_app())
FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_legend_rule.json").read_text("utf-8")
)
URL = "/api/export/statplot-figure"
G1 = [1.0, 2.0, 3.0, 4.0, 5.0]
G2 = [2.0, 3.5, 4.0, 6.0, 7.5]


def _body(kind: str, **extra: Any) -> dict[str, Any]:
    if kind == "sideviolin":
        return {
            "kind": kind, "data": [G1, G2], "labels": ["a", "b"], "fmt": "svg",
            "dist3": {"type": "sideviolin", "style": "split", "slots": [0, 0],
                      "sides": ["left", "right"], "slot_labels": ["g"],
                      "levels": ["lvl_low", "lvl_high"], **extra},
        }
    if kind == "paired":
        return {"kind": kind, "data": [G1, G2], "fmt": "svg",
                "dist3": {"type": "paired", "direction": True, **extra}}
    if kind == "lollipop":
        return {"kind": kind, "data": [G1, G2], "labels": ["a", "b"], "fmt": "svg",
                "dist3": {"type": "lollipop", "stat": "mean", "sort": "none", "whisker": "sd",
                          **extra}}
    return {"kind": "histogram", "data": [G1, G2], "labels": ["col_alpha", "col_beta"],
            "fmt": "svg", "bins": 4, "dist3": {"type": "stack", "stack": False, **extra}}


def _svg(body: dict[str, Any]) -> str:
    res = client.post(URL, json=body)
    assert res.status_code == 200, res.text
    return res.text


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["name"])
def test_legend_follows_the_wire_fixture(case: dict[str, Any]) -> None:
    text = _svg(_body(case["kind"], legend=case["showLegend"]))
    for name in case["names"]:
        assert (name in text) is case["drawn"], name


@pytest.mark.parametrize("kind", ["sideviolin", "paired", "lollipop", "histogram"])
def test_absent_flag_keeps_the_legend(kind: str) -> None:
    names = next(c["names"] for c in FIX["cases"] if c["kind"] == kind)
    text = _svg(_body(kind))
    assert all(n in text for n in names)


@pytest.mark.parametrize("kind", ["sideviolin", "paired", "lollipop", "histogram"])
def test_legend_off_keeps_the_marks(kind: str) -> None:
    """Only the legend goes: the plot's own gids (its lines, stems, bars) are all still there."""
    on = _svg(_body(kind, legend=True))
    off = _svg(_body(kind, legend=False))
    gids = {
        "sideviolin": "sv-fill-0", "paired": "paired-lines-up",
        "lollipop": "lolli-stems", "histogram": "hist-bar-1",
    }
    assert gids[kind] in on and gids[kind] in off


def test_facet_panels_follow_the_same_flag() -> None:
    def facets(flag: bool) -> dict[str, Any]:
        panel = {"label": "p", "kind": "histogram", "data": [G1, G2],
                 "labels": ["col_alpha", "col_beta"],
                 "dist3": {"type": "stack", "stack": False, "legend": flag}}
        return {"kind": "histogram", "data": [G1, G2], "fmt": "svg", "bins": 4,
                "facets": [panel]}

    assert "col_alpha" in _svg(facets(True))
    assert "col_alpha" not in _svg(facets(False))
