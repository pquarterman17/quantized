"""POST /api/export/figure-page reports what the render could not honour (X-Figure-Warnings),
as POST /api/export/figure does: here a results table with no room on a small page."""

from __future__ import annotations

import json
import math
from typing import Any

from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
ROWS = [
    ["Parameter", "Value"],
    ["A", "3.014 ± 0.010"],
    ["tau", "1.988 ± 0.018"],
    ["C", "0.201 ± 0.008"],
    ["R²", "0.99955"],
    ["Reduced χ²", "1.04"],
]


def _dense(n: int = 9) -> dict[str, Any]:
    x = [i * 0.025 for i in range(400)]
    return {
        "time": x,
        "values": [
            [math.sin(t + k) * 2 + k * 0.3 + 0.4 * math.sin(97 * t) for k in range(n)] for t in x
        ],
        "labels": [f"s{k}" for k in range(n)],
        "units": [""] * n,
        "metadata": {"x_column_name": "t", "x_column_unit": "s"},
    }


def _page(width: float, layer: dict[str, Any]) -> dict[str, Any]:
    figure = {"dataset": _dense(), "overrides": {"layers": [layer]}}
    return {
        "rows": 1,
        "cols": 2,
        "fmt": "png",
        "dpi": 90,
        "width_in": width,
        "height_in": width * 0.5,
        "panels": [
            {"figure": figure, "row": 0, "col": 0},
            {"figure": {"dataset": _dense(2)}, "row": 0, "col": 1},
        ],
    }


def test_a_table_with_no_room_on_a_small_page_is_reported() -> None:
    layer = {
        "kind": "table",
        "at": [0.6, 0.05, 0.35, 0.3],
        "rows": ROWS,
        "header": True,
        "auto": True,
    }
    resp = client.post("/api/export/figure-page", json=_page(3.5, layer))
    assert resp.status_code == 200
    notes = json.loads(resp.headers["X-Figure-Warnings"])
    assert any("results table" in n for n in notes)


def test_a_page_with_nothing_to_report_carries_no_header() -> None:
    layer = {
        "kind": "table",
        "at": [0.6, 0.05, 0.35, 0.3],
        "rows": ROWS,
        "header": True,
        "auto": True,
    }
    resp = client.post("/api/export/figure-page", json=_page(9.0, layer))
    assert resp.status_code == 200
    assert not resp.headers.get("X-Figure-Warnings")
