"""An arrow stays on its fixed-size note (``calc.figure_note_attach``, F-1215).

The screen's twin is ``lib/originNoteAttach.ts``; both read
``tests/fixtures/wire/note_attach.json``.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from matplotlib import figure
from matplotlib.backends.backend_agg import FigureCanvasAgg

from quantized.calc.figure_note_attach import attach_end, attach_shapes
from quantized.calc.figure_notes import apply_annotations

FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "note_attach.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", FX["cases"], ids=lambda c: c["name"])
def test_attach_end_matches_the_wire_case(case: dict[str, object]) -> None:
    end, other, old, new = (tuple(case[k]) for k in ("end", "other", "old", "new"))  # type: ignore[arg-type]
    got = attach_end(end, other, old, new, case["tol"])  # type: ignore[arg-type]
    if case["expect"] is None:
        assert got is None
    else:
        assert got == pytest.approx(case["expect"])


def _figure(old_pt: float, size: float) -> tuple[figure.Figure, object, object]:
    fig = figure.Figure(figsize=(4, 3))
    FigureCanvasAgg(fig)
    ax = fig.add_axes((0.1, 0.1, 0.85, 0.85))
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 10)
    note = {"x": 5.0, "y": 8.0, "text": "Max = 447", "corner": True, "size": size,
            "origin_old_pt": old_pt}  # fmt: skip
    apply_annotations(fig, ax, [note], 10.0)
    return fig, ax, ax.texts[0]


def test_a_tail_on_the_original_box_moves_to_the_new_box_and_the_head_stays() -> None:
    fig, ax, note = _figure(old_pt=40.0, size=10.0)  # Origin's box was 4x larger
    renderer = fig.canvas.get_renderer()
    box = note.get_window_extent(renderer)
    h = fig.bbox.height
    # the tail sat on the old box's lower edge, below the new (small) box; the head points at data
    tail_px = (box.x0 + 3.0 * box.width, h - box.y1 + 3.5 * box.height)
    tail = ax.transData.inverted().transform((tail_px[0], h - tail_px[1]))
    shapes = [
        {"kind": "arrow", "x1": float(tail[0]), "y1": float(tail[1]), "x2": 1.0, "y2": 1.0},
        {"kind": "arrow", "x1": 9.0, "y1": 1.0, "x2": 8.0, "y2": 2.0},  # not on a note
    ]
    out = attach_shapes(fig, ax, shapes)
    assert (out[0]["x2"], out[0]["y2"]) == (1.0, 1.0)  # the head never moves
    assert out[1] == shapes[1]
    moved = ax.transData.transform((out[0]["x1"], out[0]["y1"]))
    pad = 1.0
    assert box.x0 - pad <= moved[0] <= box.x1 + pad and box.y0 - pad <= moved[1] <= box.y1 + pad
    assert len(out) == len(shapes)


def test_nothing_moves_without_a_tagged_note() -> None:
    fig, ax, _ = _figure(old_pt=0.0, size=10.0)
    shapes = [{"kind": "arrow", "x1": 5.0, "y1": 7.5, "x2": 1.0, "y2": 1.0}]
    assert attach_shapes(fig, ax, shapes) is shapes
