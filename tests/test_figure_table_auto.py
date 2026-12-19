"""An app-placed results table keeps off the data in a file; a table the user placed stays put."""

from __future__ import annotations

import numpy as np
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.calc.figure_table_fit import table_box
from quantized.calc.figure_table_place import box_cost

CELLS = [["Parameter", "Value"], ["A", "6.07 ± 0.08"], ["tau", "1.98 ± 0.03"], ["C", "0.8 ± 0.01"]]


def _decay(fig_w: float = 6.0) -> tuple[Figure, object]:
    fig = Figure(figsize=(fig_w, 4.0))
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    t = np.linspace(0, 10, 60)
    y = 6 * np.exp(-t / 2) + 0.8
    ax.errorbar(t, y, yerr=0.15, fmt="o", ms=3)
    ax.plot(t, y, "-")
    ax.fill_between(t, y - 0.4, y + 0.4, alpha=0.2)
    fig.canvas.draw()
    return fig, ax


def test_auto_table_leaves_the_data_clear() -> None:
    _, ax = _decay()
    on_data = (0.62, 0.55, 0.36, 0.3)  # bottom right, over the decay's tail (top-origin)
    *box, _size = table_box(ax, CELLS, on_data, 8.0, True, auto=True)
    assert box_cost(ax, (box[0], box[1], box[2], box[3])) == (0, 0)


def test_auto_table_that_is_already_clear_does_not_move() -> None:
    _, ax = _decay()
    clear = (0.6, 0.12, 0.3, 0.25)  # top right: above the tail
    left, bottom, *_ = table_box(ax, CELLS, clear, 8.0, True, auto=True)
    assert abs(left - 0.6) < 1e-9 and abs(bottom - (1 - 0.12 - 0.25)) < 0.2


def test_a_user_placed_table_never_moves() -> None:
    _, ax = _decay()
    mine = (0.62, 0.55, 0.36, 0.3)
    left, bottom, *_ = table_box(ax, CELLS, mine, 8.0, True)
    assert abs(left - 0.62) < 1e-9
    assert box_cost(ax, (left, bottom, 0.36, 0.3))[1] > 0  # it covers data, as the user left it


def test_a_crowded_plot_shrinks_the_text_to_find_room() -> None:
    fig = Figure(figsize=(3.0, 2.0))
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    x = np.linspace(0, 1, 40)
    for k in range(3):
        ax.plot(x, 0.2 + 0.3 * k + 0.2 * x, "o-", ms=3)
    fig.canvas.draw()
    *_, size = table_box(ax, CELLS, (0.5, 0.3, 0.45, 0.4), 8.0, True, auto=True)
    assert 5.0 <= size <= 8.0


def test_auto_table_stays_off_the_data_at_a_journal_single_column_width() -> None:
    """3.4 in wide (APS single column), seven rows: the box shrinks and moves, never onto the decay."""
    cells = [*CELLS, ["R²", "0.99912"], ["Reduced χ²", "1.04"], ["N", "41"]]
    for fig_w, fig_h in ((3.4, 2.6), (3.5, 3.5)):
        fig = Figure(figsize=(fig_w, fig_h))
        FigureCanvasAgg(fig)
        ax = fig.add_subplot()
        t = np.linspace(0, 10, 41)
        y = 3.2 * np.exp(-t / 2.5) + 0.15
        ax.errorbar(t, y, yerr=0.15, fmt="o", ms=3)
        ax.plot(t, y, "-")
        fig.tight_layout()
        fig.canvas.draw()
        *box, _size = table_box(ax, cells, (0.55, 0.05, 0.4, 0.3), 8.0, True, auto=True)
        assert box_cost(ax, (box[0], box[1], box[2], box[3])) == (0, 0)
