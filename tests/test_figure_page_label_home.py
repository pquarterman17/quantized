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
