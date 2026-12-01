"""A faceted ridgeline's export draws the legend on the panels that ask for it (wave 34 stat-look34, C5):
the Stat Stage asks for it on the first panel only (``statFacetRidge.ts``), so the figure names its groups
once. Read back from the REAL export route's SVG."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from typing import Any

from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
_DATA = [[1.0, 2.0, 2.5, 3.0, 4.0], [3.0, 4.0, 4.5, 5.5, 6.0], [5.0, 6.0, 7.0, 7.5, 9.0]]


def _panel(label: str, legend: bool) -> dict[str, Any]:
    return {
        "label": label, "kind": "ridgeline", "data": _DATA, "labels": ["a", "b", "c"],
        "dist3": {"type": "ridgeline", "legend": True} if legend else {"type": "ridgeline"},
    }


def _legends(panels: list[dict[str, Any]]) -> int:
    r = client.post("/api/export/statplot-figure", json={
        "kind": "ridgeline", "data": _DATA, "labels": ["a", "b", "c"], "fmt": "svg",
        "x_label": "val", "facets": panels,
    })
    assert r.status_code == 200, r.text
    return sum(1 for e in ET.fromstring(r.text).iter() if e.get("id") == "ridge-legend")


def test_one_legend_when_only_the_first_panel_asks() -> None:
    assert _legends([_panel("S1", True), _panel("S2", False)]) == 1


def test_a_legend_per_panel_that_asks() -> None:
    assert _legends([_panel("S1", True), _panel("S2", True)]) == 2
