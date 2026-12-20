"""A data label stays inside the frame, or at least on the page, in the exported figure
(``calc.figure_note_side``; the canvas half is ``annotationSide.test.ts``)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.calc.figure_note_side import label_left, label_over
from quantized.calc.figure_notes import apply_annotations

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "annotation_side.json").read_text("utf-8")
)["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_shared_cases(case: dict[str, Any]) -> None:
    frame = tuple(case["frame"]) if case["frame"] else None
    got = label_left(case["px"], case["width"], case["offset"], case["page"], frame)
    assert got == case["left"]
    assert label_over(case["px"], got, case["width"], case["offset"]) is case["over"]


def _boxes(
    *notes: dict[str, Any], size: tuple[float, float] = (6, 4)
) -> tuple[Any, Any, list[Any]]:
    fig = Figure(figsize=size)
    canvas = FigureCanvasAgg(fig)
    ax = fig.add_axes((0.15, 0.15, 0.6, 0.7))
    ax.set(xlim=(0, 10), ylim=(0, 10))
    apply_annotations(fig, ax, notes, 10.0)
    ax.set_position((0.2, 0.2, 0.6, 0.6))  # the layout changes after the notes are made
    canvas.draw()
    rend = canvas.get_renderer()
    return fig, ax.get_window_extent(rend), [t.get_window_extent(rend) for t in ax.texts]


def test_a_label_near_the_right_edge_is_written_left_of_its_point() -> None:
    _, frame, (near, far) = _boxes(
        {"x": 9.0, "y": 5.0, "text": "Tc = 4.2 K"}, {"x": 2.0, "y": 5.0, "text": "Tc = 4.2 K"}
    )
    point = frame.x0 + 0.9 * frame.width
    assert near.x1 <= point and near.x0 >= frame.x0
    assert far.x0 > frame.x0 + 0.2 * frame.width  # room on the right: unchanged


def test_a_long_label_stays_on_the_page() -> None:
    long = {"x": 5.0, "y": 9.9, "text": "a long label of many words"}
    fig, _, (box,) = _boxes(long, size=(3, 2))
    assert box.x0 >= 0 and box.x1 <= fig.bbox.width + 1e-6 and box.y1 <= fig.bbox.height + 1e-6


def test_a_text_box_without_a_dot_may_cross_the_frame() -> None:
    _, frame, (box,) = _boxes({"x": 9.0, "y": 5.0, "text": "Tc = 4.2 K", "dot": False})
    assert box.x0 > frame.x0 + 0.9 * frame.width


def test_a_label_with_room_on_neither_side_is_moved_in_over_its_point() -> None:
    text = "a long label of quite many words here"
    _, frame, (box,) = _boxes({"x": 5.0, "y": 5.0, "text": text}, size=(5, 4))
    point = (frame.x0 + frame.x1) / 2
    assert box.width < frame.width < 2 * box.width  # else this tests something else
    assert frame.x0 <= box.x0 < point < box.x1 <= frame.x1 + 1e-6
    _, _, (beside,) = _boxes({"x": 5.0, "y": 5.0, "text": "short"}, size=(5, 4))
    assert box.y0 > beside.y0 + 4  # higher than a label beside its point: clear of the dot
