"""A page label ("Tolerance Reached", "C") stays with the panel it was put beside
(``calc.figure_page_label_home``): under another panel it says something false."""

from __future__ import annotations

import matplotlib
import pytest

matplotlib.use("Agg")

from matplotlib.backends.backend_agg import FigureCanvasAgg  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402

from quantized.calc.figure_page_label_home import (  # noqa: E402
    home_of,
    leaves_home,
    spot_at_home,
)
from quantized.calc.figure_page_labels import (  # noqa: E402
    clear_labels_of_titles,
    draw_page_labels,
)

PAGE = (0.0, 0.0, 100.0, 100.0)
TOP, LOW = (10.0, 60.0, 90.0, 95.0), (10.0, 5.0, 90.0, 40.0)


def test_a_label_belongs_to_the_nearest_panel_or_to_both_beside_a_gap() -> None:
    assert home_of((50.0, 57.0), [TOP, LOW]) == {0}
    assert home_of((50.0, 50.0), [TOP, LOW]) == {0, 1}


def test_only_a_label_clearly_nearer_to_another_panel_has_left() -> None:
    assert leaves_home((40.0, 41.0, 60.0, 45.0), [TOP, LOW], {0}, 100.0)
    assert not leaves_home((40.0, 50.0, 60.0, 54.0), [TOP, LOW], {0}, 100.0)
    assert not leaves_home((40.0, 41.0, 60.0, 45.0), [TOP, LOW], {0, 1}, 100.0)


def test_the_spot_found_is_free_and_at_home() -> None:
    taken = [(35.0, 48.0, 65.0, 60.0)]  # the title of the upper panel
    spot = spot_at_home((40.0, 53.0), (20.0, 5.0), PAGE, taken, [TOP, LOW], {0}, 1.0)
    assert spot is not None
    box = (*spot, spot[0] + 20.0, spot[1] + 5.0)
    assert not leaves_home(box, [TOP, LOW], {0}, 100.0)
    assert box[2] <= 35.0 or box[0] >= 65.0
    full = [(0.0, 40.0, 100.0, 60.0), (0.0, 95.0, 100.0, 100.0)]
    assert spot_at_home((40.0, 53.0), (20.0, 5.0), PAGE, full, [TOP, LOW], {0}, 1.0) is None


@pytest.mark.parametrize("k", [1.0, 0.6])
def test_a_note_under_a_panel_is_not_moved_beside_the_panel_above(k: float) -> None:
    """Three panels in a column. A note stands left under the second, on the third's Y title: the
    rule went up over that title, then over the second's, to stand beside the first panel."""
    fig = Figure(figsize=(4, 6), dpi=100)
    FigureCanvasAgg(fig)
    fig.qz_reduced = k
    rects = [(0.4, 0.05 + i * 0.32, 0.5, 0.22) for i in range(3)]  # top-left origin
    axes = [fig.add_axes((x, 1 - y - h, w, h)) for x, y, w, h in rects]
    for ax, name in zip(axes, ("M", "Moment of the film (emu)", "Moment of the film (emu)"),
                        strict=True):
        ax.set_ylabel(name)
        ax.set_xticks([])
        ax.set_yticks([])
    note = {"text": "Tolerance\nReached", "u": -0.3, "v": 1.2}
    fig.draw_without_rendering()
    draw_page_labels(fig, axes[1], rects[1], [note])
    clear_labels_of_titles(fig)
    fig.draw_without_rendering()
    (text,) = fig.texts
    box = text.get_window_extent()
    frames = [a.get_window_extent() for a in axes]
    apart = [max(f.y0 - box.y1, box.y0 - f.y1, 0.0) for f in frames]
    assert apart[1] < apart[0]


def _page(curve_at: float, k: float, *notes: dict[str, object]) -> Figure:
    """One panel near the top of the page with a level curve, and its page labels."""
    fig = Figure(figsize=(4, 3), dpi=100)
    FigureCanvasAgg(fig)
    fig.qz_reduced = k
    rect = (0.3, 0.1, 0.5, 0.6)
    ax = fig.add_axes((0.3, 0.3, 0.5, 0.6))
    ax.plot(range(20), [curve_at] * 20)
    ax.set_ylim(0, 1)
    ax.set_xticks([])
    ax.set_yticks([])
    fig.draw_without_rendering()
    draw_page_labels(fig, ax, rect, list(notes))
    clear_labels_of_titles(fig)
    fig.draw_without_rendering()
    return fig


def test_a_note_pushed_off_the_page_may_stand_on_its_own_plot_clear_of_the_curve() -> None:
    """ "0.5 %" over a panel, with the panel's heading in its place: it went in front of the
    heading, and the line read "0.5 % Power = 11.3 W"."""
    head = {"text": "Power = 11.3 W", "u": 0.2, "v": -0.12}
    note = {"text": "0.5 %", "u": 0.45, "v": -0.25}
    fig = _page(0.2, 1.0, head, note)
    frame = fig.axes[0].get_window_extent()
    heading, box = (t.get_window_extent() for t in fig.texts)
    assert not box.overlaps(heading)
    assert frame.x0 < box.x0 and box.x1 < frame.x1 and box.y1 < heading.y0 + 1

    box = _page(0.93, 1.0, head, note).texts[1].get_window_extent()  # the curve runs there
    y = frame.y0 + 0.93 * frame.height
    assert not (box.y0 < y < box.y1 and box.x0 < frame.x1 and box.x1 > frame.x0)


def test_on_a_smaller_page_a_note_does_not_land_on_another_one() -> None:
    """ "SOP Tolerance" beside a panel was lifted off a title and onto "SOP = 110.1 W"."""
    fig = Figure(figsize=(6, 3), dpi=100)
    FigureCanvasAgg(fig)
    fig.qz_reduced = 0.5
    rects = [(0.1, 0.2, 0.3, 0.6), (0.6, 0.2, 0.3, 0.6)]
    axes = [fig.add_axes((x, 1 - y - h, w, h)) for x, y, w, h in rects]
    axes[1].set_ylabel("Voltage of the cell (V)", labelpad=40)
    for ax in axes:
        ax.set_xticks([])
        ax.set_yticks([])
    fig.draw_without_rendering()
    notes = [
        {"text": "SOP = 110.1 W", "u": 0.8, "v": -0.12},
        {"text": "SOP\nTolerance", "u": 1.05, "v": 0.3},
    ]
    draw_page_labels(fig, axes[0], rects[0], notes)
    clear_labels_of_titles(fig)
    fig.draw_without_rendering()
    title = axes[1].yaxis.label.get_window_extent()
    first, second = (t.get_window_extent() for t in fig.texts)
    assert not first.overlaps(second) and not second.overlaps(title)
