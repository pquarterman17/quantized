"""The notes and shapes of a statistics figure (``stat_notes``, ``calc.figure_stat_notes``).

The request half is ``fixtures/wire/stat_notes.json`` (``components/Stage/statNotes.test.ts`` builds
``wire`` from ``store``); here the same ``wire`` goes through the real routes and is drawn.
A request with none is byte-identical to what it always was.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import matplotlib
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

matplotlib.use("Agg")
client = TestClient(app)
FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_notes.json").read_text(encoding="utf-8")
)
WIRE = FIX["wire"]
G1, G2 = [1.0, 2.0, 3.5, 4.0, 5.5], [2.0, 3.0, 4.5, 6.0, 7.5]
STAT, CAT = "/api/export/statplot-figure", "/api/export/categorical-figure"
REQUESTS = {
    "box": (STAT, {"kind": "box", "data": [G1, G2], "labels": FIX["labels"]}),
    "histogram": (STAT, {"kind": "histogram", "data": [G1, G2], "labels": ["u", "v"], "bins": 4}),
    "bar": (CAT, {"groups": ["a", "b"], "series": ["m1"], "values": [[1.0], [3.0]]}),
}


def _texts(svg: str) -> list[str]:
    return re.findall(r"<text\b[^>]*>([^<]*)</text>", svg)


@pytest.mark.parametrize("kind", list(REQUESTS))
def test_notes_and_shapes_reach_the_figure(kind: str) -> None:
    route, body = REQUESTS[kind]
    plain = client.post(route, json={**body, "fmt": "svg"})
    res = client.post(route, json={**body, "fmt": "svg", "stat_notes": WIRE})
    assert res.status_code == 200, res.text
    texts = _texts(res.text)
    assert "AB" in texts and "(c)" in texts, texts
    assert "AB" not in _texts(plain.text)
    # the shape: one more drawn path than the same figure without notes
    assert res.text.count("<path") > plain.text.count("<path")


@pytest.mark.parametrize("kind", list(REQUESTS))
def test_no_notes_is_byte_identical(kind: str) -> None:
    route, body = REQUESTS[kind]
    plain = client.post(route, json={**body, "fmt": "png", "dpi": 60})
    explicit = client.post(route, json={**body, "fmt": "png", "dpi": 60, "stat_notes": None})
    nothing = {"annotations": [], "shapes": []}
    empty = client.post(route, json={**body, "fmt": "png", "dpi": 60, "stat_notes": nothing})
    assert plain.status_code == explicit.status_code == empty.status_code == 200
    assert plain.content == explicit.content == empty.content


def test_a_size_share_keeps_its_share_of_the_plot() -> None:
    route, body = REQUESTS["box"]
    note = {"x": 1, "y": 5, "text": "BIGNOTE", "corner": True}
    big = {"annotations": [{**note, "size_frac": 0.2}]}
    small = {"annotations": [{**note, "size_frac": 0.02}]}
    a = client.post(route, json={**body, "fmt": "svg", "stat_notes": big})
    b = client.post(route, json={**body, "fmt": "svg", "stat_notes": small})
    assert a.status_code == b.status_code == 200
    assert a.text != b.text  # the glyph outlines differ with the size


def test_a_malformed_shape_is_refused() -> None:
    route, body = REQUESTS["box"]
    bad = {"shapes": [{"kind": "blob", "x1": 0, "y1": 0, "x2": 1, "y2": 1}]}
    res = client.post(route, json={**body, "fmt": "svg", "stat_notes": bad})
    assert res.status_code in (400, 422), res.text


def test_a_title_share_follows_the_figures_own_title_size() -> None:
    route, body = REQUESTS["box"]
    note = {"x": 1, "y": 5, "text": "TITLESHARE", "corner": True}
    small = {"annotations": [{**note, "size_title": 0.5}]}
    large = {"annotations": [{**note, "size_title": 1.5}]}
    a = client.post(route, json={**body, "fmt": "svg", "stat_notes": small})
    b = client.post(route, json={**body, "fmt": "svg", "stat_notes": large})
    assert a.status_code == b.status_code == 200
    assert a.text != b.text


@pytest.mark.parametrize("kind", ["box", "bar"])
def test_a_notes_formatted_parts_reach_the_figure(kind: str) -> None:
    route, body = REQUESTS[kind]
    note = {"x": 1, "y": 3, "text": "AB", "corner": True}
    plain = client.post(route, json={**body, "fmt": "svg", "stat_notes": {"annotations": [note]}})
    rich = {**note, "rich": "<color=#ff0000>A</color>B"}
    res = client.post(route, json={**body, "fmt": "svg", "stat_notes": {"annotations": [rich]}})
    assert res.status_code == 200, res.text
    assert "#ff0000" in res.text.lower() and "#ff0000" not in plain.text.lower()

