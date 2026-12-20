"""The labels of a pie stand clear of each other, of the legend and inside the page."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest
from matplotlib.text import Text

from quantized.calc.figure_pie import PieOptions, render_pie_figure
from quantized.calc.figure_warnings import collect_figure_warnings

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402


def _pie(n: int, long: str = "", **kw: Any) -> tuple[Any, list[Any], Any, list[str]]:
    hole = kw.pop("hole", 0.0)
    names = [f"Sample {i + 1} annealed{long}" for i in range(n)]
    with collect_figure_warnings() as notes, to.capture() as caps:
        assert render_pie_figure(
            [[1.0 + i % 5 for i in range(n)]], names, hole=hole, fmt="png",
            options=PieOptions(**kw),
        )
    fig = caps[-1][0]
    fig.canvas.draw()
    ax = fig.axes[0]
    shown = [t for t in ax.texts if t.get_text() and t.get_visible()]
    return fig, shown, ax.get_legend(), list(notes)


def _assert_clear(fig: Any, texts: list[Any], leg: Any) -> None:
    rend = fig.canvas.get_renderer()
    boxes = [Text.get_window_extent(t, rend) for t in texts]
    for i, a in enumerate(boxes):
        assert a.x0 >= 0 and a.y0 >= 0 and a.x1 <= fig.bbox.width and a.y1 <= fig.bbox.height
        assert not any(a.overlaps(b) for b in boxes[i + 1 :])
        if leg is not None:
            assert not a.overlaps(leg.get_window_extent(rend))


@pytest.mark.parametrize("hole", [0.0, 0.5])
def test_percentages_of_thin_slices_do_not_overlap(hole: float) -> None:
    fig, texts, leg, _ = _pie(40, hole=hole)
    _assert_clear(fig, texts, leg)
    assert len(texts) == 16  # every slice of 3 % and more


def test_labels_that_never_touched_stay_where_they_were() -> None:
    _, texts, _, notes = _pie(4)
    assert all(
        (t.get_position()[0] ** 2 + t.get_position()[1] ** 2) ** 0.5 == pytest.approx(0.6)
        for t in texts
    )
    assert notes == []


def test_what_cannot_be_cleared_is_left_out_and_said() -> None:
    fig, texts, leg, notes = _pie(120, min_percent=0.0)
    _assert_clear(fig, texts, leg)
    assert 10 < len(texts) < 120
    assert any(f"{120 - len(texts)} slice labels are left out" in n for n in notes)


BESIDE: dict[str, Any] = {"label_place": "beside", "label_parts": ("name", "percent")}


@pytest.mark.parametrize("n", [5, 24])
def test_labels_beside_the_pie_have_room_next_to_the_legend(n: int) -> None:
    fig, texts, leg, notes = _pie(n, **BESIDE)
    assert leg is not None and len(texts) >= 5 and notes == []
    _assert_clear(fig, texts, leg)


def test_the_legend_goes_only_when_the_labels_name_every_slice() -> None:
    long = " at 450 C in argon for two hours"
    fig, texts, leg, notes = _pie(12, **BESIDE)
    assert leg is None and len(texts) == 12
    _assert_clear(fig, texts, leg)
    assert any("legend is left out" in n for n in notes)
    for kw in ({}, {"min_percent": 0.0}):  # thin slices without a label, or with labels that touch
        fig, texts, leg, notes = _pie(40, long, **BESIDE, **kw)
        assert texts == [] and leg is not None and len(leg.get_texts()) == 40
        assert any("labels beside the pie are left out" in n for n in notes)
