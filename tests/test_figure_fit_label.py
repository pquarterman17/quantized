"""A generated fit label is set again for the export's own size: off the data where a spot is free,
the least covered one otherwise; unmarked notes are never moved."""

from __future__ import annotations

from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
from matplotlib.text import Annotation

import quantized.calc.figure as fig_mod
from quantized.calc.figure import render_figure
from quantized.calc.figure_point_hits import ink_samples

X = np.linspace(-5.0, 5.0, 61)
Y = 2.0 + 8.0 * np.exp(-((X - 0.4) ** 2) / (2 * 1.1**2))
TEXT = (
    "y = y0 +\nA·exp(-((x − xc)^2)/(2·w^2))\ny0 = 1.92 ± 0.06\nxc = 0.381 ± 0.019\n"
    "w = 1.125 ± 0.022\nA = 8.02 ± 0.13\nR² = 0.98632"
)
# where the screen put it: the top left of the data box
NOTE = {"x": -4.7, "y": 9.98, "text": TEXT, "dot": False, "corner": True}


def _render(width_in: float | None, notes: list[dict[str, Any]], fit_labels: list[int]) -> Any:
    captured: dict[str, Any] = {}
    real = fig_mod.savefig_bytes

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        captured["fig"] = fig
        return real(fig, *a, **k)

    ov: dict[str, Any] = {"annotations": notes}
    if fit_labels:
        ov["fit_labels"] = fit_labels
    with patch.object(fig_mod, "savefig_bytes", grab):
        render_figure(X, [("y", Y)], fmt="svg", width_in=width_in, overrides=ov)
    return captured["fig"]


def _covered(fig: Any) -> float:
    ax = fig.axes[0]
    fig.canvas.draw()
    (note,) = [t for t in ax.texts if isinstance(t, Annotation)]
    box = note.get_window_extent(fig.canvas.get_renderer())
    ink = ink_samples(fig, ax)
    inside = (
        (ink[:, 0] >= box.x0) & (ink[:, 0] <= box.x1)
        & (ink[:, 1] >= box.y0) & (ink[:, 1] <= box.y1)
    )
    return float(ink[inside, 2].sum())


@pytest.mark.parametrize("width", [3.5, None])
def test_marked_label_covers_no_more_than_the_screen_spot_and_stays_in_the_axes(
    width: float | None,
) -> None:
    unplaced = _render(width, [NOTE], [])
    placed = _render(width, [NOTE], [0])
    assert _covered(placed) <= _covered(unplaced)
    ax = placed.axes[0]
    (note,) = [t for t in ax.texts if isinstance(t, Annotation)]
    box = note.get_window_extent(placed.canvas.get_renderer())
    axbb = ax.get_window_extent(placed.canvas.get_renderer())
    assert axbb.x0 - 1 <= box.x0 and box.x1 <= axbb.x1 + 1
    assert axbb.y0 - 1 <= box.y0 and box.y1 <= axbb.y1 + 1


def test_marked_label_leaves_the_peak_when_the_screen_spot_lies_on_it() -> None:
    # a label wide enough to reach the peak from the top left, anchored over it on purpose
    on_peak = {**NOTE, "x": -1.5}
    unplaced = _render(3.5, [on_peak], [])
    placed = _render(3.5, [on_peak], [0])
    assert _covered(unplaced) > 0
    assert _covered(placed) < _covered(unplaced)


def test_an_unmarked_note_is_never_moved() -> None:
    a = _render(3.5, [NOTE], [])
    b = _render(3.5, [NOTE], [])
    (n1,) = [t for t in a.axes[0].texts if isinstance(t, Annotation)]
    (n2,) = [t for t in b.axes[0].texts if isinstance(t, Annotation)]
    assert n1.xy == n2.xy
    assert n1.xy == pytest.approx((-4.7, 9.98))
    assert n1.get_text() == n2.get_text() == TEXT


def test_a_dragged_label_keeps_its_place_even_if_listed_with_a_size() -> None:
    # a note with a size of its own is the user's: the wire never lists it, and the backend
    # ignores it anyway
    sized = {**NOTE, "size": 9.0}
    fig = _render(3.5, [sized], [0])
    (note,) = [t for t in fig.axes[0].texts if isinstance(t, Annotation)]
    assert note.xy == pytest.approx((-4.7, 9.98))


def _size(width: float | None, marked: bool) -> float:
    fig = _render(width, [NOTE], [0] if marked else [])
    (note,) = [t for t in fig.axes[0].texts if isinstance(t, Annotation)]
    return float(note.get_fontsize())


def test_a_generated_label_scales_with_the_page_down_to_six_points() -> None:
    full = _size(None, marked=True)
    small = _size(3.5, marked=True)
    assert full == pytest.approx(_size(None, marked=False))  # the default page keeps its size
    assert small < full
    assert small >= 6.0 - 1e-6
    assert _size(3.5, marked=False) >= small  # an unmarked note is not scaled by this rule


def test_at_3p5_inches_the_label_stays_off_the_peak() -> None:
    fig = _render(3.5, [NOTE], [0])
    assert _covered(fig) <= 30.0
