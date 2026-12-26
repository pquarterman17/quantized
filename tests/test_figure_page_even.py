"""An axis with a number missing in the middle (``calc.figure_page_even``): the number comes back
where it has room, and else the rest is thinned only where that costs no number one can read."""

from __future__ import annotations

from typing import Any

import pytest

matplotlib = pytest.importorskip("matplotlib")

from quantized.calc.figure_page_even import even_numbers, even_step  # noqa: E402


@pytest.mark.parametrize(
    ("shown", "keep", "kept"),
    [
        ([0, 2, 3, 4, 5, 6], None, [0, 2, 4, 6]),  # one missing in the middle
        ([0, 2, 3], None, [0, 3]),  # the wider of two
        ([1, 2, 3, 4], None, [1, 2, 3, 4]),  # only the ends went: already even
        ([0, 2], None, [0, 2]),
        ([0, 2, 4, 6, 8, 10], 4, [0, 2, 4, 6, 8, 10]),
        ([0, 2, 3, 4], 3, [0, 3]),  # never without the one to keep
    ],
)
def test_the_numbers_that_stay_are_an_even_step(
    shown: list[int], keep: int | None, kept: list[int]
) -> None:
    assert even_step(shown, keep) == kept


def _axis(ticks: list[float], high: float = 0.7) -> Any:
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    fig = Figure(figsize=(4, 3), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.add_axes((0.2, 0.2, 0.6, high))
    ax.set_ylim(ticks[0], ticks[-1])
    ax.set_yticks(ticks)
    fig.qz_page_axes = ([ax], [False])
    fig.qz_guard_numbers = []
    fig.canvas.draw()
    return ax


def _hide(ax: Any, *at: int) -> None:
    for i in at:
        ax.yaxis.get_major_ticks()[i].label1.set_visible(False)


def _shown(ax: Any) -> list[float]:
    return [t.get_loc() for t in ax.yaxis.get_major_ticks() if t.label1.get_visible()]


def _block(ax: Any, value: float) -> None:
    """A page note on the place of the number ``value``."""
    fig = ax.figure
    i = [t.get_loc() for t in ax.yaxis.get_major_ticks()].index(value)
    box = ax.yaxis.get_major_ticks()[i].label1.get_window_extent()
    x, y = (box.x0 + box.x1) / 2 / fig.bbox.width, (box.y0 + box.y1) / 2 / fig.bbox.height
    fig.text(x, y, "##", ha="center", va="center")


def test_a_number_that_touches_nothing_comes_back() -> None:
    ax = _axis([0, 0.5, 1, 1.5, 2, 2.5, 3])
    _hide(ax, 1)  # by a pixel of rounding, or because its tick stood for another value
    even_numbers(ax.figure)
    assert _shown(ax) == [0, 0.5, 1, 1.5, 2, 2.5, 3]


def test_evening_never_takes_more_numbers_than_the_crowding_took() -> None:
    ax = _axis([0, 0.5, 1, 1.5, 2, 2.5, 3])
    _block(ax, 0.5)
    _hide(ax, 1)
    even_numbers(ax.figure)
    assert _shown(ax) == [0, 1, 1.5, 2, 2.5, 3]  # an even step would cost 1.5 and 2.5


def test_a_number_that_can_be_read_is_never_evened_away() -> None:
    ax = _axis([1, 2, 3, 4])
    _block(ax, 2)
    _hide(ax, 1)
    even_numbers(ax.figure)
    assert _shown(ax) == [1, 3, 4]  # 1, 4 is even, and says less


def test_a_hole_is_evened_by_a_number_another_text_lies_on() -> None:
    ax = _axis([1, 2, 3, 4])
    _block(ax, 2)
    _block(ax, 3)
    _hide(ax, 1)
    even_numbers(ax.figure)
    assert _shown(ax) == [1, 4]


@pytest.mark.parametrize(("k", "kept"), [(0.6, [2.5, 3, 3.5, 4]), (1.0, [2.5, 3.5])])
def test_two_numbers_on_a_smaller_page_get_back_all_that_stand_clear(
    k: float, kept: list[float]
) -> None:
    """2.5, 3.5 is an even step, but 3 and 4 were crowded off at the full text size."""
    ax = _axis([2.5, 3, 3.5, 4])
    ax.figure.qz_reduced = k
    _hide(ax, 1, 3)
    even_numbers(ax.figure)
    assert _shown(ax) == kept


def test_evening_never_takes_the_zero() -> None:
    ax = _axis([-1, 0, 1, 2, 3])
    _block(ax, 1)
    _hide(ax, 2)
    even_numbers(ax.figure)
    assert _shown(ax) == [-1, 0, 2, 3]  # -1, 3 is even as well, and has no zero


def test_a_very_short_axis_is_thinned_from_its_zero() -> None:
    ax = _axis([-3, -2, -1, 0, 1, 2, 3], high=0.18)
    even_numbers(ax.figure)
    shown = _shown(ax)
    assert 0 in shown and 1 < len(shown) < 7
    assert len({round(b - a, 9) for a, b in zip(shown, shown[1:], strict=False)}) == 1


def _type(ax: Any, *values: float) -> None:
    ax.yaxis._qz_typed_ticks = values


def test_a_number_typed_for_its_tick_is_never_evened_away() -> None:
    ax = _axis([1, 2, 3, 4])
    _type(ax, 3)
    _block(ax, 2)
    _hide(ax, 1)
    even_numbers(ax.figure)
    assert _shown(ax) == [1, 3, 4]


def test_on_a_short_axis_the_automatic_numbers_go_before_the_typed_ones() -> None:
    ax = _axis([0, 1, 2, 3, 4, 5, 6, 7, 8], high=0.2)
    _type(ax, 1, 7)
    even_numbers(ax.figure)
    assert {1, 7} <= set(_shown(ax)) and len(_shown(ax)) < 9


def test_names_are_never_dropped() -> None:
    ax = _axis([0, 1, 2, 3, 4])
    ax.set_yticks([0, 1, 2, 3, 4], labels=["a", "b", "c", "d", "e"])
    ax.figure.canvas.draw()
    _hide(ax, 1)
    even_numbers(ax.figure)
    assert _shown(ax) == [0, 2, 3, 4]
