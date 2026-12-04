"""The pie's options (``calc/figure_pie_options.py``, ``figure_pie.py``) and their wire.

``tests/fixtures/wire/pie_figure.json`` holds the requests the Pie window builds
(``frontend/src/lib/pieFigureFixture.test.ts`` writes and checks it). Here every
request is rendered through the route and the PNG is read back: each wedge the
map reports must stand where the options put it (angle, direction, pull-out) and
be the colour the request gave it, and Export must be the preview.
"""

from __future__ import annotations

import base64
import io
import json
import math
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from quantized.app import app
from quantized.calc.figure_pie import (  # noqa: PLC2701  (the label rule is unit-tested)
    PieOptions,
    _on_slice,
    _text,
    render_pie_figure,
    render_pie_figure_map,
)

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "pie_figure.json").read_text(encoding="utf-8")
)["cases"]
DPI = 110


def _expected_spans(req: dict[str, Any]) -> list[list[tuple[float, float]]]:
    """Each ring's wedge spans (low, high) in degrees, from the shares alone."""
    start = req.get("start_angle", 90.0)
    sign = -1.0 if req.get("clockwise", True) else 1.0
    out = []
    for row in req["rings"]:
        total = sum(row)
        at = start
        spans = []
        for v in row:
            to = at + sign * 360.0 * v / total
            spans.append((min(at, to), max(at, to)))
            at = to
        out.append(spans)
    return out


def _map(req: dict[str, Any]) -> tuple[Image.Image, list[dict[str, float]]]:
    res = client.post("/api/export/pie-figure-map", json={**req, "fmt": "png", "dpi": DPI})
    assert res.status_code == 200, res.text
    body = res.json()
    return Image.open(io.BytesIO(base64.b64decode(body["image"]))).convert("RGB"), body["wedges"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_every_wedge_stands_where_the_options_put_it(case: dict[str, Any]) -> None:
    req = case["request"]
    image, wedges = _map(req)
    spans = _expected_spans(req)
    cats = len(req["labels"])
    assert len(wedges) == len(req["rings"]) * cats
    pull = req.get("pull") or [0.0] * cats
    for w in wedges:
        lo, hi = spans[int(w["ring"])][int(w["index"])]
        assert (w["a0"], w["a1"]) == pytest.approx((lo, hi), abs=1e-6)
        # the PNG itself: a point inside the wedge has the wedge's colour
        mid = math.radians((w["a0"] + w["a1"]) / 2)
        r = w["r0"] + 0.9 * (w["r1"] - w["r0"])
        x, y = w["cx"] + r * math.cos(mid), w["cy"] - r * math.sin(mid)
        want = req["colors"][int(w["index"]) % len(req["colors"])].lstrip("#")
        got = image.getpixel((round(x), round(y)))
        assert got == tuple(int(want[i : i + 2], 16) for i in (0, 2, 4)), (case["name"], w)
    if any(pull):  # a pulled slice's centre has left the pie's centre by pull x the outer radius
        outer = max(w["r1"] for w in wedges)
        for w in wedges:
            ring0 = next(v for v in wedges if v["ring"] == w["ring"] and pull[int(v["index"])] == 0)
            moved = math.hypot(w["cx"] - ring0["cx"], w["cy"] - ring0["cy"])
            assert moved == pytest.approx(pull[int(w["index"])] * outer, rel=0.02, abs=0.6)


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_export_is_the_preview(case: dict[str, Any]) -> None:
    """The PNG Export writes is the PNG the preview shows: one body, one render."""
    req = {**case["request"], "fmt": "png", "dpi": DPI}
    image, _ = _map(case["request"])
    res = client.post("/api/export/pie-figure", json=req)
    assert res.status_code == 200
    exported = Image.open(io.BytesIO(res.content)).convert("RGB")
    assert exported.size == image.size and exported.tobytes() == image.tobytes()


def test_the_default_options_draw_what_the_bare_call_drew() -> None:
    for rings, hole in (([[69, 45, 18, 2]], 0.0), ([[1, 2, 3], [3, 2, 1]], 0.4)):
        names = ["a", "b", "c", "d"][: len(rings[0])]
        bare = render_pie_figure(rings, names, hole=hole, fmt="png", dpi=DPI)
        with_default = render_pie_figure(
            rings, names, hole=hole, fmt="png", dpi=DPI, options=PieOptions()
        )
        assert bare == with_default


def test_map_geometry_is_in_the_pixels_of_the_saved_image() -> None:
    png, wedges = render_pie_figure_map(
        [[1.0, 1.0]], ["a", "b"], dpi=DPI, colors=["#ff0000", "#0000ff"]
    )
    image = Image.open(io.BytesIO(png)).convert("RGB")
    a, b = wedges
    assert (a["cx"], a["cy"]) == (b["cx"], b["cy"]) and 0 < a["cx"] < image.width
    assert 0 < a["r1"] < min(image.size) / 2  # inside the picture
    # the first wedge starts at 12 o'clock and runs clockwise: its middle is on the right
    assert image.getpixel((round(a["cx"] + 0.9 * a["r1"]), round(a["cy"]))) == (255, 0, 0)
    assert image.getpixel((round(a["cx"] - 0.9 * a["r1"]), round(a["cy"]))) == (0, 0, 255)


def test_label_text_and_threshold() -> None:
    opts = PieOptions(
        label_parts=("percent", "name", "value"), value_decimals=2, percent_decimals=0
    )
    assert _text(opts, "iron", 3.14159, 12.6) == "iron\n3.14\n13%"  # name, value, percent, always
    assert _text(PieOptions(), "x", 2.5, 41.66) == "41.7%"  # today's label
    assert _text(PieOptions(label_parts=("value",)), "x", 2.5, 41.66) == "2.5"
    import numpy as np

    fn = _on_slice(np.array([97.0, 3.0, 2.9999]), ["a", "b", "c"], PieOptions(min_percent=3.0))
    # 3 percent is labelled, less is not
    assert [fn(97.0), fn(3.0), fn(2.9999)] == ["97.0%", "3.0%", ""]


@pytest.mark.parametrize(
    "change",
    [
        {"start_angle": 400}, {"start_angle": -1}, {"label_place": "inside"}, {"label_parts": []},
        {"label_parts": ["colour"]}, {"size": 0.1}, {"size": 1.5}, {"min_percent": 101},
        {"percent_decimals": 9}, {"value_decimals": -1}, {"pull": [0.1]}, {"pull": [0.9, 0, 0, 0]},
        {"edge_colors": ["#fff"]}, {"edge_widths": [1, 1, 1, 99]},
    ],
)
def test_an_option_that_cannot_be_drawn_is_refused(change: dict[str, Any]) -> None:
    req = {**CASES[0]["request"], "fmt": "png", **change}
    assert client.post("/api/export/pie-figure", json=req).status_code == 422
    assert client.post("/api/export/pie-figure-map", json=req).status_code == 422
