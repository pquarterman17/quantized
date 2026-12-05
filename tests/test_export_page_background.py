"""A page background colour on "Export page".

``background`` of the figure-page request paints the page behind the panels
(``PageSetup.background`` on screen, ``lib/spatialPageExport.ts`` on the wire).
Absent = the figure's own white."""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from quantized.app import app

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "panel_place_page.json"
CASE = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"][0]


def _corner(body: dict[str, Any]) -> tuple[int, int, int]:
    r = client.post("/api/export/figure-page", json={**body, "fmt": "png", "dpi": 60})
    assert r.status_code == 200, r.text
    im = Image.open(io.BytesIO(r.content)).convert("RGB")
    return im.getpixel((1, 1))  # type: ignore[return-value]


def test_background_paints_the_page_and_absent_is_white() -> None:
    assert _corner(CASE["request"]) == (255, 255, 255)
    assert _corner({**CASE["request"], "background": "#ffe4b5"}) == (255, 228, 181)


@pytest.mark.parametrize("bad", ["red", "#fff", "#12345g", "ffffff"])
def test_background_must_be_rrggbb(bad: str) -> None:
    body = {**CASE["request"], "background": bad, "fmt": "png"}
    r = client.post("/api/export/figure-page", json=body)
    assert r.status_code == 422


def _frame_pixels(frame: dict[str, Any] | None) -> int:
    """How many pixels of the first panel's frame row are the frame's colour."""
    panels = json.loads(json.dumps(CASE["request"]["panels"]))
    if frame:
        panels[0]["frame"] = frame
    r = client.post(
        "/api/export/figure-page",
        json={**CASE["request"], "panels": panels, "fmt": "png", "dpi": 80},
    )
    assert r.status_code == 200, r.text
    im = Image.open(io.BytesIO(r.content)).convert("RGB")
    return sum(1 for px in im.getdata() if px == (255, 0, 0))  # type: ignore[comparison-overlap]


def test_a_panel_frame_is_drawn_in_its_colour_and_absent_is_unchanged() -> None:
    assert _frame_pixels(None) == 0
    assert _frame_pixels({"color": "#ff0000", "width_pt": 3}) > 200


@pytest.mark.parametrize("bad", [{"color": "red"}, {"width_pt": 0}, {"width_pt": 99}])
def test_a_panel_frame_must_be_valid(bad: dict[str, Any]) -> None:
    panels = json.loads(json.dumps(CASE["request"]["panels"]))
    panels[0]["frame"] = bad
    body = {**CASE["request"], "panels": panels, "fmt": "png"}
    assert client.post("/api/export/figure-page", json=body).status_code == 422
