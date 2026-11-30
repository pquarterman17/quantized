"""Acceptance pass 22, U1: the plot title and its font never reached a flat Stat figure.

The request now carries ``title`` (the plot's title) beside ``text_fonts.title``; every flat
kind draws it with that font (``fixtures/wire/stat_plot_title.json``; the screen and the
request half is ``Stage/statPlotTitle.test.tsx``).
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
FIX = json.loads((WIRE / "stat_plot_title.json").read_text(encoding="utf-8"))
G1, G2 = [1.0, 2.0, 3.5, 4.0, 5.5], [2.0, 3.0, 4.5, 6.0, 7.5]
FONTS = {"title": {k: v for k, v in FIX["titleFont"].items()}}
STAT = "/api/export/statplot-figure"
CAT = "/api/export/categorical-figure"
REQUESTS = {
    "box": (STAT, {"kind": "box", "data": [G1, G2], "labels": ["a", "b"]}),
    "violin": (STAT, {"kind": "violin", "data": [G1, G2], "labels": ["a", "b"]}),
    "histogram": (STAT, {"kind": "histogram", "data": [G1, G2], "labels": ["u", "v"], "bins": 4}),
    "bar": (CAT, {"groups": ["a", "b"], "series": ["m1"], "values": [[1.0], [3.0]]}),
}


def _title_style(svg: str) -> str:
    """The inline style of the SVG text element that holds the title."""
    for match in re.finditer(r"<text\b([^>]*)>([^<]*)</text>", svg):
        if FIX["title_wire"] in match.group(2):
            return match.group(1)
    raise AssertionError("the title is not in the figure")


@pytest.mark.parametrize("kind", list(REQUESTS))
def test_flat_figure_draws_the_title_in_its_font(kind: str) -> None:
    route, body = REQUESTS[kind]
    req = {**body, "fmt": "svg", "title": FIX["title_wire"], "text_fonts": FONTS}
    res = client.post(route, json=req)
    assert res.status_code == 200, res.text
    style = _title_style(res.text)
    assert "italic" in style and "700" in style, style
    assert "22px" in style or "22pt" in style or re.search(r"font:[^\"]*22", style), style


@pytest.mark.parametrize("kind", list(REQUESTS))
def test_no_title_draws_none(kind: str) -> None:
    route, body = REQUESTS[kind]
    res = client.post(route, json={**body, "fmt": "svg"})
    assert res.status_code == 200, res.text
    assert FIX["title_wire"] not in res.text

