"""The room model of a crowded page (``calc.figure_page_room``): one text scale, then frames that
give a little, titles on two lines, and never more than that. Plain numbers, no drawing."""

from __future__ import annotations

import pytest

from quantized.calc.figure_page_reduce import two_lines
from quantized.calc.figure_page_room import MOST_GIVE, Band, plan_room, text_scale


def _row(n: int, gap: float, width: float = 80.0) -> list[tuple[float, float, float, float]]:
    return [(40.0 + i * (width + gap), 10.0, width, 80.0) for i in range(n)]


def test_a_page_with_room_keeps_its_text_and_frames() -> None:
    rects = _row(3, 40.0)
    room = plan_room(rects, [Band(left=30.0, bottom=20.0)] * 3, easy=0.7, floor=0.5)
    assert (room.scale, room.give, room.fits) == (1.0, 0.0, True)
    assert list(room.rects) == rects


def test_smaller_text_comes_before_smaller_frames() -> None:
    rects = _row(3, 25.5)
    room = plan_room(rects, [Band(left=30.0)] * 3, easy=0.7, floor=0.5)
    assert room.scale == pytest.approx(0.8)  # (25.5 - the air) / 30
    assert room.give == 0.0 and list(room.rects) == rects


def test_frames_give_alike_and_never_more_than_their_limit() -> None:
    rects = _row(3, 15.0)
    room = plan_room(rects, [Band(left=30.0)] * 3, easy=0.7, floor=0.5)
    assert room.fits and 0.0 < room.give <= MOST_GIVE
    widths = [r[2] for r in room.rects]
    assert max(widths) - min(widths) < 1e-6 and widths[0] >= 80.0 * (1 - MOST_GIVE) - 1e-6
    for a, b in zip(room.rects, room.rects[1:], strict=False):
        assert b[0] - a[0] - a[2] >= 30.0 * room.scale - 1e-6
    # the outer edges of the row stay
    assert room.rects[0][0] == pytest.approx(rects[0][0])
    assert room.rects[-1][0] + room.rects[-1][2] == pytest.approx(rects[-1][0] + rects[-1][2])


def test_a_page_that_can_not_fit_says_so_at_the_floor() -> None:
    room = plan_room(_row(3, 6.0), [Band(left=60.0)] * 3, easy=0.7, floor=0.5)
    assert room.scale == 0.5 and not room.fits and room.give <= MOST_GIVE


def test_a_distance_that_belongs_to_the_page_does_not_shrink_with_the_text() -> None:
    rects = _row(2, 25.5)
    assert text_scale(rects, [Band(left=30.0, left_pad=10.0)] * 2) == pytest.approx(0.7)


def test_text_right_of_the_last_frame_stays_on_the_page() -> None:
    rects = _row(3, 60.0)  # the last frame ends at 400 px
    bands = [Band(left=30.0, right=30.0)] * 3
    assert plan_room(rects, bands, easy=0.7, floor=0.5, wide=440.0).scale == pytest.approx(0.975)
    room = plan_room(rects, bands, easy=0.7, floor=0.5, wide=412.0)
    last = room.rects[-1]
    assert room.fits and room.give > 0.0
    assert last[0] + last[2] + 30.0 * room.scale <= 412.0 + 1e-6


def test_an_inset_stays_in_its_panel_and_keeps_its_title_on_one_line() -> None:
    outer, inner = (40.0, 10.0, 200.0, 150.0), (120.0, 20.0, 60.0, 40.0)
    beside = (260.0, 10.0, 200.0, 150.0)
    long = Band(left=30.0, bottom=20.0, x_title=150.0, x_half=0.5, x_line=12.0)
    room = plan_room([outer, inner, beside], [long] * 3, easy=0.9, floor=0.5)
    assert not any(i == 1 for i, _ in room.wrap)
    big, small = room.rects[0], room.rects[1]
    # it moved and shrank with its panel: the same place in it as before
    assert (small[0] - big[0]) / big[2] == pytest.approx((inner[0] - outer[0]) / outer[2])
    assert small[2] / big[2] == pytest.approx(inner[2] / outer[2])


def test_titles_that_run_into_each_other_take_two_lines() -> None:
    title = Band(bottom=20.0, x_title=160.0, x_half=0.5, x_line=12.0)
    room = plan_room(_row(3, 10.0), [title] * 3, easy=0.9, floor=0.7)
    assert room.fits and {(0, "x"), (1, "x"), (2, "x")} == set(room.wrap)
    whole = Band(bottom=20.0, x_title=160.0)  # no place to break
    assert plan_room(_row(3, 10.0), [whole] * 3, easy=0.9, floor=0.7).wrap == frozenset()


@pytest.mark.parametrize(
    ("text", "want"),
    [
        ("Reflectivity (arb. units)", "Reflectivity\n(arb. units)"),
        ("Magnetic moment", "Magnetic\nmoment"),
        ("Temperature", "Temperature"),
        ("$R_{x y} (a b)$", "$R_{x y} (a b)$"),  # never inside markup
        ("A verylongsecondwordhere", "A verylongsecondwordhere"),  # gains too little
    ],
)
def test_where_a_title_breaks(text: str, want: str) -> None:
    assert two_lines(text) == want


def test_no_title_of_a_smaller_page_is_much_larger_than_another() -> None:
    from matplotlib.figure import Figure

    from quantized.calc.figure_page_reduce import even_titles, prepare_reduced

    fig = Figure(figsize=(7, 3))
    left, right = fig.subplots(1, 2)
    fig.qz_page_axes = ([left, right], [False, False])
    left.set_ylabel("R2", fontsize=18)
    right.set_ylabel("RMSE", fontsize=18)
    prepare_reduced(fig, 0.9)
    fig.qz_reduced = 0.9
    right.yaxis.label.set_fontsize(10.8)  # its gutter is narrow
    even_titles(fig)
    assert right.yaxis.label.get_fontsize() == pytest.approx(10.8)
    assert left.yaxis.label.get_fontsize() == pytest.approx(13.5)
    fig.qz_reduced = 1.0  # a page at full size is not touched
    left.yaxis.label.set_fontsize(18)
    even_titles(fig)
    assert left.yaxis.label.get_fontsize() == 18


def test_a_right_axis_belongs_to_its_panel_whatever_the_last_digit_of_its_frame() -> None:
    """The frame of a second axis is computed, not copied: compared exactly it was no part of the
    panel, and its numbers kept a hole (25, 35, 40). Nothing stands where the 30 belongs: it comes
    back."""
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    from quantized.calc.figure_page_even import even_numbers

    fig = Figure(figsize=(4, 3))
    FigureCanvasAgg(fig)
    ax = fig.add_axes((0.2, 0.2, 0.6, 0.6))
    twin = ax.twinx()
    twin.set_position((0.2, 0.2, 0.6, 0.6 + 1e-15))
    twin.set_ylim(25, 42)
    twin.set_yticks([25, 30, 35, 40])
    fig.qz_page_axes = ([ax], [False])
    fig.qz_guard_numbers = []
    fig.canvas.draw()
    twin.yaxis.get_major_ticks()[1].label2.set_visible(False)
    even_numbers(fig)
    shown = [t.label2.get_text() for t in twin.yaxis.get_major_ticks() if t.label2.get_visible()]
    assert shown == ["25", "30", "35", "40"]
