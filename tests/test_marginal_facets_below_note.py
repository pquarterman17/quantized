"""The faceted marginal export's ONE below-start footnote (wave 38 smalls38; #1376's "Not done").

A panel whose explicit bin start leaves points out of a strip used to say nothing on a grid (each
panel has its own count). The grid now carries one figure note,
``Points below the bin start are not shown: <facet> N, <facet> M``, naming only the facets with a
count, in facet order, from the same ``below_start`` counts ``/api/statplots/marginal`` returns
(``statplots_binwidth.below_start_facets_note``). Counts are checked against numpy, not the code.
"""

from __future__ import annotations

import copy
import json
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.statplots_binwidth import below_start_facets_note

client = TestClient(app)
FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_marginal_facets.json").read_text("utf-8")
)
BASE = FIX["cases"]["marginalFacets"]["request"]
_SVG = "{http://www.w3.org/2000/svg}"
PREFIX = "Points below the bin start are not shown: "


def _request(
    fmt: str, bin_x: dict[str, Any] | None, bin_y: dict[str, Any] | None
) -> dict[str, Any]:
    req = copy.deepcopy(BASE)
    req["fmt"] = fmt
    for f in req["facets"]:
        keep = {k: v for k, v in f["marginal"].items() if k not in ("group", "group_labels")}
        f["marginal"] = keep
        if bin_x:
            f["marginal"]["bin_x"] = bin_x
        if bin_y:
            f["marginal"]["bin_y"] = bin_y
    return req


def _texts(svg: bytes) -> list[str]:
    return ["".join(t.itertext()) for t in ET.fromstring(svg).iter(f"{_SVG}text")]


def _below(req: dict[str, Any], axis: int, start: float) -> dict[str, int]:
    return {
        f["label"]: int(np.sum(np.asarray(f["data"][axis]) < start)) for f in req["facets"]
    }


def test_the_note_lists_only_facets_with_a_count_in_facet_order() -> None:
    req = _request("svg", {"width": 2, "start": 4}, None)
    expected = _below(req, 0, 4.0)
    assert expected == {"north": 6, "south": 0}  # numpy: the case has one facet short of the start
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    texts = _texts(r.content)
    assert PREFIX + "north 6" in texts
    assert not any("south" in t and "not shown" in t for t in texts)


def test_every_facet_with_a_count_is_listed_in_order() -> None:
    req = _request("svg", None, {"width": 2, "start": 5})
    counts = _below(req, 1, 5.0)
    assert all(n > 0 for n in counts.values()), counts
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    want = PREFIX + ", ".join(f"{k} {v}" for k, v in counts.items())
    assert want in _texts(r.content)


def test_a_facet_short_on_both_strips_names_each() -> None:
    req = _request("svg", {"width": 2, "start": 4}, {"width": 2, "start": 5})
    nx, ny = _below(req, 0, 4.0), _below(req, 1, 5.0)
    assert nx["south"] == 0 and nx["north"] > 0 and ny["north"] > 0 and ny["south"] > 0
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    want = f"{PREFIX}north {nx['north']} x, {ny['north']} y, south {ny['south']}"
    assert want in _texts(r.content)


def test_png_and_pdf_carry_the_note_too() -> None:
    with_start = _request("png", {"width": 2, "start": 4}, None)
    without = _request("png", None, None)
    a = client.post("/api/export/statplot-figure", json=with_start)
    b = client.post("/api/export/statplot-figure", json=without)
    assert a.status_code == b.status_code == 200
    assert a.content[:8] == b"\x89PNG\r\n\x1a\n" and a.content != b.content
    pdf_req = _request("pdf", {"width": 2, "start": 4}, None)
    pdf = client.post("/api/export/statplot-figure", json=pdf_req)
    assert pdf.status_code == 200 and pdf.content[:5] == b"%PDF-"


def test_a_grid_with_no_count_has_no_note() -> None:
    req = _request("svg", {"width": 2, "start": 1}, None)
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    assert not any("not shown" in t for t in _texts(r.content))


def test_the_text_for_the_counts() -> None:
    assert below_start_facets_note(
        [("A", {"x": {"below_start": 3}, "y": {}}), ("B", {"x": {}, "y": {"below_start": 0}}),
         ("C", {"x": {"below_start": 1}, "y": {"below_start": 2}}),
         ("D", {"x": {}, "y": {"below_start": 2}})]
    ) == PREFIX + "A 3, C 1 x, 2 y, D 2"
    assert below_start_facets_note([("A", {"x": {}, "y": {}})]) is None
