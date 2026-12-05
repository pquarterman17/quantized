"""An imported note or legend that data or a tick crosses is drawn on a paper halo; one nobody
crosses is not touched (``calc.figure_note_face``, ``calc.figure_ink_hits``)."""

from __future__ import annotations

import io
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
    (fx,) = ax.texts[0].get_path_effects()
    assert fx._gc["linewidth"] == HALO_PT


def test_a_note_nobody_crosses_is_not_touched() -> None:
    fig, ax = _fig(NOTE, symbols=False)
    assert face_notes(fig) == []
    assert ax.texts[0].get_path_effects() == []


def test_a_tick_mark_across_the_note_gives_it_the_halo() -> None:
    note = {"x": 0.05, "y": 0.55, "text": "T = 1.3 K", "corner": True}
    fig, ax = _fig(note, symbols=False, tick_in=40.0)  # a long inward tick at y = 0.5
    box = ax.texts[0].get_window_extent(fig.canvas.get_renderer())
    assert tick_hits(fig, box) >= 1
    assert len(face_notes(fig)) == 1
    short, ax2 = _fig(note, symbols=False, tick_in=2.0)
    assert face_notes(short) == []
    assert ax2.texts[0].get_path_effects() == []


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
