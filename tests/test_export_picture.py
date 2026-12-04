"""A true-colour picture's export (calc.figure_picture, POST /api/export/picture-figure).

Judged by PIXELS of the rendered figure: the picture is upright (a red top-left block stays above
and left of a
blue bottom-right one, with the limits reversed too), its colours are the stored ones (no colour
map), the frame has
the picture's own pixel aspect, and the ticks are the ones
``tests/fixtures/wire/picture_view.json`` pins (the
canvas asserts the same file). The route refuses what ``decode_picture_png`` refuses, before any
pixel is decoded."""

from __future__ import annotations

import base64
import io
import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from quantized.app import app
from quantized.calc.figure_picture import nice_ticks, render_picture_figure, tick_text

client = TestClient(app)
WIRE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "picture_view.json").read_text(encoding="utf-8")
)
GREEN = (0, 120, 0)


def _picture(w: int = 80, h: int = 60) -> str:
    """Green with a red 20x15 block at the top-left and a blue one at the bottom-right."""
    arr = np.zeros((h, w, 3), dtype=np.uint8)
    arr[...] = GREEN
    arr[:15, :20] = (255, 0, 0)
    arr[-15:, -20:] = (0, 0, 255)
    buf = io.BytesIO()
    Image.fromarray(arr, "RGB").save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


def _render(body: dict[str, Any]) -> np.ndarray:
    r = client.post("/api/export/picture-figure", json={"fmt": "png", "dpi": 100, **body})
    assert r.status_code == 200, r.text
    return np.asarray(Image.open(io.BytesIO(r.content)).convert("RGB"))


def _centroid(img: np.ndarray, colour: tuple[int, int, int]) -> tuple[float, float]:
    ys, xs = np.nonzero(np.all(img == colour, axis=-1))
    assert xs.size > 50, f"{colour} not found in the figure"
    return float(xs.mean()), float(ys.mean())


@pytest.mark.parametrize("limits", [{}, {"x": [100, 0], "y": [0, 5]}, {"x": [0, 80], "y": [60, 0]}])
def test_the_picture_is_upright_whatever_the_limits(limits: dict[str, Any]) -> None:
    img = _render({"png": _picture(), **limits})
    rx, ry = _centroid(img, (255, 0, 0))
    bx, by = _centroid(img, (0, 0, 255))
    assert ry < by  # the top row of the file is the top of the figure
    assert (
        rx < bx
    )  # left stays left: a reversed limit renumbers the axis, never mirrors


def test_colours_are_the_stored_ones() -> None:
    img = _render({"png": _picture()})
    for colour in (GREEN, (255, 0, 0), (0, 0, 255)):
        assert _centroid(
            img, colour
        )  # each exact stored colour is present: no colour map, no luminance


def test_the_frame_keeps_the_pictures_pixel_aspect_for_any_limits() -> None:
    img = _render({"png": _picture(80, 60), "x": [0, 1000], "y": [0, 10]})
    ys, xs = np.nonzero(np.all(img == GREEN, axis=-1))
    box = (xs.max() - xs.min() + 1) / (ys.max() - ys.min() + 1)
    assert box == pytest.approx(80 / 60, rel=0.03)


def test_ticks_and_labels_are_the_wire_fixtures() -> None:
    for case in WIRE["cases"]:
        lo = float("nan") if case["lo"] is None else case["lo"]
        assert nice_ticks(lo, case["hi"]) == case["ticks"]
        assert tick_text(case["ticks"]) == case["text"]


def test_scale_bar_and_notes_are_drawn() -> None:
    plain = _render({"png": _picture()})
    marked = _render(
        {
            "png": _picture(),
            "scale_bar": {"corner": "bl", "color": "#ffffff", "unit": "px"},
            "labels": [{"x": 40, "y": 30, "text": "note"}],
        }
    )
    assert np.count_nonzero(np.any(plain != marked, axis=-1)) > 200


def test_pdf_and_svg_are_vector_containers() -> None:
    for fmt, magic in (("pdf", b"%PDF"), ("svg", b"<?xml")):
        r = client.post("/api/export/picture-figure", json={"png": _picture(), "fmt": fmt})
        assert r.status_code == 200 and r.content.startswith(magic)


def test_the_route_refuses_what_is_not_a_stored_picture() -> None:
    for png, why in (
        ("%%%", "not valid base64"),
        (base64.b64encode(b"GIF89a....").decode(), "not a PNG"),
        (base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"junk" * 20).decode(), "not a readable PNG"),
    ):
        r = client.post("/api/export/picture-figure", json={"png": png})
        assert r.status_code == 422 and why in r.text, (why, r.text)
    assert (
        client.post("/api/export/picture-figure", json={"png": _picture(), "x": [1, 1]}).status_code
        == 422
    )
    assert (
        client.post(
            "/api/export/picture-figure", json={"png": _picture(), "fmt": "bmp"}
        ).status_code
        == 422
    )
    assert (
        client.post("/api/export/picture-figure", json={"png": "A" * 17_000_001}).status_code == 422
    )


def test_the_route_takes_no_path() -> None:
    # a path where the picture is expected is only ever text to decode: it is refused, never opened
    for text in ("C:/Windows/win.ini", "../../etc/passwd", "file:///etc/passwd"):
        r = client.post("/api/export/picture-figure", json={"png": text})
        assert r.status_code == 422
    with pytest.raises(ValueError, match="not valid base64|not a PNG"):
        render_picture_figure("C:/Windows/win.ini")
