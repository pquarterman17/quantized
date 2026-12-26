"""The measured guard of an exported page: no number or title on the frame of the panel beside it,
and every title left out is named."""

from __future__ import annotations

from typing import Any

import pytest

from quantized.calc.figure_page_label_guard import guard_page_labels
from quantized.calc.figure_page_left_out import left_out_note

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
    assert left_out_note(fig, fig.qz_page_axes[0], ["a", "b"]) == [
        "1 axis title (y of panel b) and the numbers of 1 axis (y of panel b) left out at this "
        "size. A larger page has more room."
    ]


def test_a_title_the_band_rule_took_comes_back_where_it_fits() -> None:
    fig = _page(60.0)
    ax = fig.qz_page_axes[0][1]
    ax.yaxis._qz_title = "Power (kW)"  # what scale_axes records when it drops a title
    fig.canvas.draw()
    guard_page_labels(fig)
    assert " ".join(ax.get_ylabel().split()) == "Power (kW)"
    assert left_out_note(fig, fig.qz_page_axes[0], ["a", "b"]) == []


@pytest.mark.parametrize("words", ["note", "n " * 40])
def test_no_number_is_left_under_a_note_of_the_page(words: str) -> None:
    """A short note moves clear; one too big to get out keeps its place and the numbers give."""
    fig = _page(60.0)
    ax = fig.qz_page_axes[0][1]
    ax.yaxis._qz_saved = True  # what scale_axes marks: numbers a smaller title made room for
    fig.canvas.draw()
    number = ax.yaxis.get_major_ticks()[2].label1.get_window_extent()
    x, y = (number.x0 + number.x1) / 2 / 400, (number.y0 + number.y1) / 2 / 200
    size = 8 if words == "note" else 14
    note = fig.text(x, y, words if words == "note" else "M" * 8, fontsize=size, va="center")
    guard_page_labels(fig)
    fig.canvas.draw()
    box = note.get_window_extent()
    lo, hi = sorted(ax.get_ylim())
    under = [
        t.label1.get_text()
        for t in ax.yaxis.get_major_ticks()
        if lo <= t.get_loc() <= hi
        and t.label1.get_visible()
        and t.label1.get_window_extent().overlaps(box)
    ]
    assert under == []


def test_an_annotation_of_the_graph_moves_off_a_saved_number() -> None:
    """A note set by an offset from a data point moves by its offset."""
    fig = _page(60.0)
    ax = fig.qz_page_axes[0][1]
    ax.yaxis._qz_saved = True
    fig.canvas.draw()
    number = ax.yaxis.get_major_ticks()[2].label1.get_window_extent()
    at = ax.transAxes.inverted().transform((number.x1, number.y0 + number.height / 2))
    note = ax.annotate(
        "note",
        xy=tuple(at),
        xycoords="axes fraction",
        xytext=(-4, 0),
        textcoords="offset points",
        va="center",
        fontsize=8,
    )
    guard_page_labels(fig)
    fig.canvas.draw()
    assert note.xyann != (-4, 0)
    assert not note.get_window_extent().overlaps(number)


def test_a_page_label_with_no_place_beside_the_numbers_stands_over_its_frame(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from quantized.calc import figure_page_labels as labels

    # no clear place beside the numbers: the search gives the label back where it was
    monkeypatch.setattr(labels, "clear_of_numbers", lambda x, y, *_: (x, y))
    fig = _page(60.0)
    ax = fig.axes[0]
    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    ticks = [t.label1 for t in ax.xaxis.get_major_ticks()]
    number = ticks[len(ticks) // 2].get_window_extent(renderer)
    x, y_up = (number.x0 - 2) / 400, number.y1 / 200
    wide = fig.text(x, y_up, "M" * 14 + "\nM", fontsize=8, va="top", ha="left")
    box = wide.get_window_extent(renderer)
    w, h = box.width / 400, box.height / 200
    rect = tuple(ax.get_position().bounds)
    frame = (rect[0], 1.0 - rect[1] - rect[3], rect[2], rect[3])
    fig._qz_page_labels = [(wide, frame, w, h, 0.05, 0.01)]
    labels.clear_labels_of_titles(fig)
    moved = wide.get_window_extent(renderer)
    for tick in ticks:
        if tick.get_visible() and tick.get_text():
            b = tick.get_window_extent(renderer)
            assert not labels.boxes_meet(
                (moved.x0, moved.y0, moved.width, moved.height), (b.x0, b.y0, b.width, b.height)
            )


@pytest.mark.parametrize(("lift", "stays"), [(-2.0, True), (-7.0, False)])
def test_on_a_smaller_page_a_number_gives_way_to_letters_and_not_to_a_box(
    lift: float, stays: bool
) -> None:
    """The panel letter "C" over the axis' top number: the boxes met, the letters did not."""
    fig = _page(60.0)
    fig.qz_reduced = 0.6
    ax = fig.axes[1]
    ax.set_yticks([0, 300, 600, 900])
    fig.canvas.draw()
    number = ax.yaxis.get_major_ticks()[2].label1.get_window_extent()
    middle = (number.x0 + number.x1) / 2
    # tied to a point of the page, so it is not moved
    ax.annotate(
        "C",
        xy=(middle, number.y1 + lift),
        xycoords="figure pixels",
        xytext=(middle, number.y1 + lift),
        textcoords="figure pixels",
        ha="center",
        va="bottom",
        fontsize=8,
    )
    guard_page_labels(fig)
    assert ("600" in _shown(fig)) is stays
    assert {"0", "300", "900"} <= set(_shown(fig))
