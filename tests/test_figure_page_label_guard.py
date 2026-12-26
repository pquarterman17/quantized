"""The measured guard of an exported page: no number or title on the frame of the panel beside it,
and every title left out is named."""

from __future__ import annotations

from typing import Any

import pytest

from quantized.calc.figure_page_label_guard import (
    even_numbers,
    even_step,
    guard_page_labels,
    title_note,
)

matplotlib = pytest.importorskip("matplotlib")


def _page(gap_px: float, values: tuple[float, float] = (0, 900), title: str = "") -> Any:
    """Two panels side by side, ``gap_px`` apart on a 400 x 200 px figure."""
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    fig = Figure(figsize=(4, 2), dpi=100)
    FigureCanvasAgg(fig)
    left = fig.add_axes((0.1, 0.2, 0.35, 0.7))
    right = fig.add_axes((0.45 + gap_px / 400, 0.2, 0.35, 0.7))
    right.set_ylim(*values)
    right.set_ylabel(title)
    right.tick_params(labelsize=8)
    fig.qz_page_axes = ([left, right], [False, False])
    return fig


def _touching(fig: Any) -> list[str]:
    fig.canvas.draw()
    left, right = fig.qz_page_axes[0]
    frame = left.get_window_extent()
    lo, hi = sorted(right.get_ylim())
    texts = [
        t.label1
        for t in right.yaxis.get_major_ticks()
        if lo <= t.get_loc() <= hi and t.label1.get_visible()
    ]
    texts.append(right.yaxis.label)
    return [
        t.get_text()
        for t in texts
        if t.get_visible() and t.get_text() and t.get_window_extent().overlaps(frame)
    ]


def _shown(fig: Any) -> list[str]:
    ax = fig.qz_page_axes[0][1]
    lo, hi = sorted(ax.get_ylim())
    return [
        t.label1.get_text()
        for t in ax.yaxis.get_major_ticks()
        if lo <= t.get_loc() <= hi and t.label1.get_visible()
    ]


@pytest.mark.parametrize("gap", [24.0, 18.0, 14.0, 9.0, 3.0])
def test_no_number_stays_on_the_panel_beside_it(gap: float) -> None:
    fig = _page(gap)
    fig.canvas.draw()
    guard_page_labels(fig)
    assert _touching(fig) == []


def test_numbers_that_fit_are_left_alone_and_close_ones_are_kept() -> None:
    roomy = _page(40.0)
    roomy.canvas.draw()
    before = _shown(roomy)
    guard_page_labels(roomy)
    assert _shown(roomy) == before and roomy.qz_guard_numbers == []
    close = _page(25.0)  # a little short of the room: the numbers move up to their ticks
    close.canvas.draw()
    before = _shown(close)
    assert _touching(close)
    guard_page_labels(close)
    assert _shown(close) == before


def test_a_title_left_out_is_named() -> None:
    fig = _page(24.0, title="Magnetization (emu)")
    fig.canvas.draw()
    guard_page_labels(fig)
    assert _touching(fig) == []
    assert title_note(fig, fig.qz_page_axes[0], ["a", "b"]) == [
        'Left out at this size: y title "Magnetization (emu)" (panel b). A wider page shows it.'
    ]


def test_a_title_the_band_rule_took_comes_back_where_it_fits() -> None:
    fig = _page(60.0)
    ax = fig.qz_page_axes[0][1]
    ax.yaxis._qz_title = "Power (kW)"  # what scale_axes records when it drops a title
    fig.canvas.draw()
    guard_page_labels(fig)
    assert " ".join(ax.get_ylabel().split()) == "Power (kW)"
    assert title_note(fig, fig.qz_page_axes[0], ["a", "b"]) == []


@pytest.mark.parametrize(
    ("shown", "kept"),
    [
        ([0, 2, 3, 4, 5, 6], [0, 2, 4, 6]),  # one missing in the middle
        ([0, 2, 3], [0, 3]),  # the wider of two
        ([1, 2, 3, 4], [1, 2, 3, 4]),  # only the ends went: already even
        ([0, 2], [0, 2]),
    ],
)
def test_the_numbers_that_stay_are_an_even_step(shown: list[int], kept: list[int]) -> None:
    assert even_step(shown) == kept


def test_a_hole_left_by_the_crowding_rule_is_evened_at_save_time() -> None:
    fig = _page(60.0, values=(0, 18))
    ax = fig.qz_page_axes[0][1]
    ax.set_yticks(range(0, 19, 3))
    fig.canvas.draw()
    guard_page_labels(fig)
    ax.yaxis.get_major_ticks()[1].label1.set_visible(False)  # what fit_ticks does to "3"
    even_numbers(fig)
    assert _shown(fig) == ["0", "6", "12", "18"]
