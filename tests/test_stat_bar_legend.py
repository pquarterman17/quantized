"""Acceptance pass 22, W2: a two-column Bar drew a legend in the export and none on screen.

The rule both sides follow is the plot's own legend setting: the series legend is drawn only when
``showLegend`` is on and there is more than one series (``fixtures/wire/stat_bar_legend.json``;
the screen half is ``Stage/statBarLegend.test.tsx``). A request that carries no ``show_legend``
keeps the legend, as every earlier client did.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
FIX = json.loads((WIRE / "stat_bar_legend.json").read_text(encoding="utf-8"))
CAT = "/api/export/categorical-figure"


def _svg(series: list[str], **extra: Any) -> str:
    values = [[1.0 + i + j for j in range(len(series))] for i in range(2)]
    body = {"groups": ["g1", "g2"], "series": series, "values": values, "fmt": "svg", **extra}
    res = client.post(CAT, json=body)
    assert res.status_code == 200, res.text
    return res.text


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["name"])
def test_legend_follows_the_wire_fixture(case: dict[str, Any]) -> None:
    text = _svg(case["series"], show_legend=case["showLegend"])
    for name in case["series"]:
        assert (name in text) is case["drawn"], name


def test_absent_flag_keeps_the_legend() -> None:
    text = _svg(FIX["series"])
    assert all(name in text for name in FIX["series"])


def test_facet_grid_follows_the_same_flag() -> None:
    facet = {"label": "f1", "groups": ["g1", "g2"], "series": FIX["series"],
             "values": [[1.0, 2.0], [3.0, 4.0]]}
    for flag, drawn in ((True, True), (False, False)):
        body = {"groups": ["g1"], "series": FIX["series"], "values": [[1.0, 2.0]], "fmt": "svg",
                "facets": [facet], "show_legend": flag}
        res = client.post(CAT, json=body)
        assert res.status_code == 200, res.text
        assert all((name in res.text) is drawn for name in FIX["series"])
