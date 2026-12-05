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
