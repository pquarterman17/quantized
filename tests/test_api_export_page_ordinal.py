"""An ordinal page (layer positions not stored in the Origin file) exports as N equal rows.

The frontend lays such a page out at the screen's proportions (``lib/ordinalPageExport.ts``)
and sends it through the ordinary page route: one column, one ``page_rect`` per row, the rows
that share an x axis flush with ``hide_x`` on the upper one. This pins the transport half:
that request draws at the page's own width and height, every row present.
"""

from __future__ import annotations

import io
import struct
from typing import Any

from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)

W_IN, H_IN, ROWS = 6.0, 7.5, 3  # a 4 : 5 stack, as the screen shows it
L, R, T, B = 0.8, 0.55, 0.25, 0.7  # the bands of inches a framed export keeps


def _dataset(k: int) -> dict[str, Any]:
    xs = [0.0, 1.0, 2.0, 3.0]
    return {
        "time": xs,
        "values": [[(k + 1) * v] for v in (1.0, 3.0, 2.0, 4.0)],
        "labels": [f"signal {k}"],
        "units": ["au"],
        "metadata": {"x_column_name": "x", "x_column_unit": "s"},
    }


def _spec(fmt: str) -> dict[str, Any]:
    cell = H_IN / ROWS
    panels = []
    for i in range(ROWS):
        shared = i == 0  # rows 0 and 1 share x: row 0 prints no x numbers and has no band under it
        top = i * cell + (0 if i == 1 else T)
        bottom = (i + 1) * cell - (0 if shared else B)
        panels.append(
            {
                "figure": {"dataset": _dataset(i)},
                "row": i,
                "col": 0,
                "page_rect": [L / W_IN, top / H_IN, (W_IN - L - R) / W_IN, (bottom - top) / H_IN],
                **({"hide_x": True} if shared else {}),
            }
        )
    return {
        "rows": ROWS, "cols": 1, "panels": panels, "label_format": "none",
        "width_in": W_IN, "height_in": H_IN, "fmt": fmt, "dpi": 100,
    }


def _png_size(data: bytes) -> tuple[int, int]:
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    return struct.unpack(">II", data[16:24])  # type: ignore[no-any-return]


def test_an_ordinal_stack_exports_at_the_given_aspect() -> None:
    resp = client.post("/api/export/figure-page", json=_spec("png"))
    assert resp.status_code == 200, resp.text
    w, h = _png_size(io.BytesIO(resp.content).getvalue())
    assert (w, h) == (int(W_IN * 100), int(H_IN * 100))


def test_the_vector_default_draws_n_equal_rows() -> None:
    resp = client.post("/api/export/figure-page", json=_spec("svg"))
    assert resp.status_code == 200, resp.text
    assert b"<svg" in resp.content[:400]
    # three signals, three y titles: no row was dropped
    svg = resp.content.decode("utf-8", "ignore")
    assert svg.count("signal") >= ROWS
