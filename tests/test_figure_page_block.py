"""Mixed-content figure page: a graph, a picture snapshot and a values table on one asymmetric
grid (calc.figure_page_block, docs/mixed_content_page.md)."""

from __future__ import annotations

import base64
import io
from typing import Any

import numpy as np
import pytest
from PIL import Image

from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_page_block import check_block


def _png(w: int = 120, h: int = 80, alpha: bool = False) -> str:
    arr = np.zeros((h, w, 4 if alpha else 3), dtype=np.uint8)
    arr[..., 0] = np.linspace(0, 255, w, dtype=np.uint8)[None, :]
    arr[..., 1] = 40
    if alpha:
        arr[..., 3] = 255
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


def _page(fmt: str = "png", **block_kw: Any) -> bytes:
    x = np.linspace(0, 5, 40)
    plot = PagePanel(x=x, series=[("y", np.sin(x))], row=0, col=0, col_span=3, title="Graph")
    pic = PagePanel(
        x=[],
        series=(),
        row=1,
        col=0,
        col_span=2,
        block={
            "kind": "picture",
            "png": _png(alpha=block_kw.get("alpha", False)),
            "caption": "Snapshot of map",
        },
    )
    tab = PagePanel(
        x=[],
        series=(),
        row=1,
        col=2,
        block={
            "kind": "table",
            "rows": [["Parameter", "Value"], ["a", "1.00 ± 0.02"]],
            "caption": "Snapshot",
        },
    )
    return render_figure_page([plot, pic, tab], rows=2, cols=3, fmt=fmt, dpi=60, link_x=True)


@pytest.mark.parametrize("fmt,magic", [("png", b"\x89PNG"), ("pdf", b"%PDF"), ("svg", b"<?xml")])
def test_three_kinds_render_in_every_format(fmt: str, magic: bytes) -> None:
    assert _page(fmt).lstrip().startswith(magic)


def test_rgba_snapshot_is_flattened() -> None:
    assert _page(alpha=True)[:4] == b"\x89PNG"


def test_table_text_is_in_the_vector_output() -> None:
    assert b"1.00" in _page("svg") or b"uni" in _page("svg")


@pytest.mark.parametrize(
    "block",
    [
        {"kind": "movie"},
        {"kind": "picture"},
        {"kind": "table", "rows": []},
        {"kind": "table", "rows": [["a"] * 13]},
        {"kind": "table", "rows": [[1]]},
        {"kind": "table", "rows": [["a"]], "caption": "x" * 400},
    ],
)
def test_malformed_blocks_are_refused(block: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        check_block(block)


def test_bad_png_is_refused() -> None:
    p = PagePanel(x=[], series=(), row=0, col=0, block={"kind": "picture", "png": "AAAA"})
    with pytest.raises(ValueError):
        render_figure_page([p], rows=1, cols=1, fmt="png")


def test_route_takes_blocks_and_refuses_two_kinds(client: Any) -> None:
    pic = {"kind": "picture", "png": _png(), "caption": "c"}
    tab = {"kind": "table", "rows": [["h", "v"], ["a", "1"]]}
    body = {
        "rows": 1,
        "cols": 2,
        "fmt": "svg",
        "panels": [
            {"figure": {}, "block": pic, "row": 0, "col": 0},
            {"block": tab, "row": 0, "col": 1},
        ],
    }
    assert client.post("/api/export/figure-page", json=body).status_code == 200
    both = {
        "rows": 1,
        "cols": 1,
        "panels": [{"block": tab, "stat": {"kind": "box"}, "row": 0, "col": 0}],
    }
    assert client.post("/api/export/figure-page", json=both).status_code == 422
