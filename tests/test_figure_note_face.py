"""An imported note or legend that data or a tick crosses is drawn on a paper halo; one nobody
crosses is not touched (``calc.figure_note_face``, ``calc.figure_ink_hits``)."""

from __future__ import annotations

import io
import re
import zlib
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from quantized.calc.figure_ink_hits import marker_hits, tick_hits
from quantized.calc.figure_note_face import HALO_PT, face_notes
from quantized.calc.figure_notes import apply_annotations


def _fig(note: dict[str, Any], *, symbols: bool, tick_in: float = 0.0) -> tuple[Any, Any]:
    fig = plt.figure(figsize=(3, 2), dpi=100)
    ax = fig.add_axes((0.15, 0.15, 0.8, 0.8))
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    if symbols:
        ax.plot([0.1, 0.2, 0.3], [0.9, 0.9, 0.9], "s", markersize=9)
    ax.set_xticks([])
    ax.set_yticks([0.5])
    ax.tick_params(axis="y", direction="in", length=tick_in)
    apply_annotations(fig, ax, [note], 10.0)
    fig.canvas.draw()
    return fig, ax


NOTE = {"x": 0.0, "y": 1.0, "text": "T = 1.3 K", "corner": True}


def test_a_note_over_symbols_gets_the_paper_halo() -> None:
    fig, ax = _fig(NOTE, symbols=True)
    assert marker_hits(fig, ax.texts[0].get_window_extent(fig.canvas.get_renderer())) == 1
    assert len(face_notes(fig)) == 1
    assert ax.texts[0].get_bbox_patch() is None  # a halo round the glyphs, never a box
    assert ax.texts[0].get_path_effects() == []  # the note itself stays plain text
    assert len([a for a in ax.get_children() if type(a).__name__ == "_Halo"]) == 1
    assert HALO_PT > 0


def test_a_note_nobody_crosses_is_not_touched() -> None:
    fig, ax = _fig(NOTE, symbols=False)
    assert face_notes(fig) == []
    assert not [a for a in ax.get_children() if type(a).__name__ == "_Halo"]


def test_a_tick_mark_across_the_note_gives_it_the_halo() -> None:
    note = {"x": 0.05, "y": 0.55, "text": "T = 1.3 K", "corner": True}
    fig, ax = _fig(note, symbols=False, tick_in=40.0)  # a long inward tick at y = 0.5
    box = ax.texts[0].get_window_extent(fig.canvas.get_renderer())
    assert tick_hits(fig, box) >= 1
    assert len(face_notes(fig)) == 1
    short, ax2 = _fig(note, symbols=False, tick_in=2.0)
    assert face_notes(short) == []
    assert not [a for a in ax2.get_children() if type(a).__name__ == "_Halo"]


def test_a_tick_stays_seen_over_the_halo() -> None:
    note = {"x": 0.05, "y": 0.55, "text": "TTTTTTTTTTTT", "corner": True, "size": 14}
    fig, ax = _fig(note, symbols=False, tick_in=60.0)  # a long inward tick the glyphs cross
    ops = face_notes(fig)
    assert len(ops) == 1
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=100)
    img = np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert("L"), dtype=float)
    tick_y = int(round(fig.bbox.height - ax.transData.transform((0, 0.5))[1]))
    x0 = int(round(ax.transData.transform((0, 0))[0]))
    # along the tick's length: the halo may not have painted it paper-white
    row = img[tick_y, x0 + 2 : x0 + 55]
    assert row.min() < 128 and (row < 160).mean() > 0.9


def test_a_note_with_a_frame_of_its_own_keeps_it() -> None:
    fig, ax = _fig({**NOTE, "frame": {"pad": 3}}, symbols=True)
    assert face_notes(fig) == []


def _png(client: TestClient, overrides: dict[str, Any]) -> np.ndarray:
    xs = [i / 10 for i in range(11)]
    body = {
        "dataset": {
            "time": xs,
            "values": [[x, 0.9] for x in xs],
            "labels": ["X", "Y"],
            "units": ["", ""],
            "metadata": {},
        },
        "x_key": 0,
        "y_keys": [1],
        "fmt": "png",
        "dpi": 100,
        "series_styles": [{"color": "#1a6fdf", "width": 0, "marker": True, "marker_size": 9}],
        "overrides": {"x_lim": [0, 1], "y_lim": [0, 1], **overrides},
    }
    r = client.post("/api/export/figure", json=body)
    assert r.status_code == 200, r.text
    return np.asarray(Image.open(io.BytesIO(r.content)).convert("RGB"))


def test_export_route_faces_a_crossed_note_and_leaves_a_free_one_alone(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    crossed = {"annotations": [{"x": 0.0, "y": 0.93, "text": "T = 1.3 K", "corner": True}]}
    free = {"annotations": [{"x": 0.0, "y": 0.35, "text": "T = 1.3 K", "corner": True}]}
    from quantized.calc import figure_render

    with_face = (_png(client, crossed), _png(client, free))
    monkeypatch.setattr(figure_render, "face_notes", lambda fig: [])
    without = (_png(client, crossed), _png(client, free))
    assert not np.array_equal(with_face[0], without[0])  # the crossed note got its halo
    assert np.array_equal(with_face[1], without[1])  # a note nobody crosses: the same pixels


STREAM = re.compile(rb"stream\r?\n(.*?)endstream", re.S)
TEXT_OPS = re.compile(rb"\b(?:Tj|TJ)\b")


def _vector(fmt: str, halo: bool) -> bytes:
    """A crossed imported note exported to SVG / PDF with the render scope's base rc."""
    from quantized.calc.figure_render import BASE_RC, render_scope

    with render_scope():
        fig, ax = _fig(NOTE, symbols=True)
        if halo:
            for op in face_notes(fig):
                op(fig)
        buf = io.BytesIO()
        fig.savefig(buf, format=fmt, metadata={"Date": None} if fmt == "svg" else None)
    assert BASE_RC["svg.fonttype"] == "none"
    return buf.getvalue()


def test_a_haloed_note_stays_a_text_element_in_svg() -> None:
    svg = _vector("svg", True).decode("utf8")
    assert re.search(r"<text[^>]*>T = 1\.3 K</text>", svg)  # editable text, not outlines
    assert svg.count("T = 1.3 K") == 1  # the halo is paths: no second copy of the words


def test_a_haloed_note_stays_text_in_pdf() -> None:
    def shown(pdf: bytes) -> int:  # text-showing operators of every content stream
        n = 0
        for m in STREAM.finditer(pdf):
            try:
                n += len(TEXT_OPS.findall(zlib.decompress(m.group(1))))
            except zlib.error:
                pass
        return n

    assert shown(_vector("pdf", False)) > 0
    assert shown(_vector("pdf", True)) == shown(_vector("pdf", False))  # the halo adds paths only


def test_a_rich_note_gets_its_halo_per_run_and_keeps_its_text() -> None:
    from quantized.calc.figure_render import render_scope

    note = {**NOTE, "text": "Tc = 7 K", "rich": "<u>Tc</u> = 7 K"}
    with render_scope():
        fig, ax = _fig(note, symbols=True)
        for op in face_notes(fig):
            op(fig)
        assert ax.texts[0]._qz_halo_rich[1] == HALO_PT  # the overlay strokes each run first
        buf = io.BytesIO()
        fig.savefig(buf, format="svg", metadata={"Date": None})
    svg = buf.getvalue().decode("utf8")
    assert re.search(r"<text[^>]*>Tc</text>", svg)  # the run stays a text element


def test_a_number_under_the_halo_is_drawn_once(monkeypatch: pytest.MonkeyPatch) -> None:
    """Drawn again over the halo, a number printed twice and read bold. Two panels, two notes, both
    lying on the left panel's numbers."""
    from matplotlib.text import Text

    fig = plt.figure(figsize=(4, 2), dpi=100)
    left = fig.add_axes((0.15, 0.2, 0.35, 0.7))
    right = fig.add_axes((0.6, 0.2, 0.35, 0.7))
    left.set_yticks([0.5])
    for ax, x in ((left, -0.12), (right, -1.45)):
        ax.set_xticks([])
        apply_annotations(fig, ax, [{"x": x, "y": 0.55, "text": "TTTT", "corner": True}], 10.0)
    fig.canvas.draw()
    assert len(face_notes(fig)) == 2
    (number,) = left.get_yticklabels()
    drawn: list[int] = []
    real = Text.draw

    def counting(self: Any, renderer: Any) -> None:
        if self is number and not self.get_path_effects():
            drawn.append(1)
        real(self, renderer)

    monkeypatch.setattr(Text, "draw", counting)
    fig.savefig(io.BytesIO(), format="png", dpi=100)
    assert len(drawn) == 1
    plt.close(fig)
