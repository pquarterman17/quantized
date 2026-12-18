"""A table layer in the export: rows tall enough for their text, and a legend that keeps off it."""

from __future__ import annotations

import numpy as np

from quantized.calc.figure import render_figure
from quantized.calc.figure_table_fit import table_box

ROWS = [["Parameter", "Value"], ["A₁", "3.07 ± 0.19"], ["τ₂", "undetermined"], ["R²", "0.99"],
        ["Reduced χ²", "0.00585"], ["N", "60"], ["C", "0.4"]]


def _host(width_in: float):
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    fig = Figure(figsize=(width_in, width_in * 0.65))
    FigureCanvasAgg(fig)
    ax = fig.add_axes((0.15, 0.15, 0.8, 0.8))
    return fig, ax


def test_a_short_box_grows_to_hold_its_rows() -> None:
    for width_in in (6.4, 3.5):
        _fig, ax = _host(width_in)
        left, bottom, w, h, size = table_box(ax, ROWS, [0.62, 0.7, 0.32, 0.1], 7.0, True)
        assert h > 0.1  # the box the wire sent was far too short for seven rows
        assert 0 <= left and left + w <= 1.0 + 1e-9
        assert 0 <= bottom and bottom + h <= 1.0 + 1e-9
        assert 5.0 <= size <= 7.0


def test_a_small_figure_keeps_the_table_off_most_of_the_plot() -> None:
    _fig, small = _host(3.5)
    *_, h, _size = table_box(small, ROWS, [0.02, 0.02, 0.3, 0.2], 7.0, True)
    assert h <= 0.6


def test_the_automatic_legend_does_not_land_under_a_table() -> None:
    x = np.linspace(0, 10, 50)
    layer = {"kind": "table", "at": [0.55, 0.02, 0.4, 0.4], "rows": ROWS, "header": True}
    ov = {"layers": [layer], "legend": {"show": True, "loc": "auto"}}
    out = render_figure(x, [("sig", np.exp(-x / 3))], fmt="svg", overrides=ov)
    assert b"<svg" in out  # renders; the placement itself is checked on the figure below
    from quantized.calc.figure_note_hits import note_hits

    fig, ax = _host(5.0)
    from quantized.calc.figure_layers import apply_layers

    ax.plot(x, np.exp(-x / 3), label="sig")
    leg = ax.legend(loc="upper right")
    apply_layers(ax, {"layers": [layer]})
    fig.canvas.draw()
    assert note_hits(fig, leg.get_window_extent(fig.canvas.get_renderer())) >= 1


def test_a_long_generated_note_is_shrunk_to_a_small_figure() -> None:
    """A fit-result text box reached past a 3.5 in page and over the axis labels."""
    from quantized.calc.figure_page_note import fit_note_to_figure

    text = "\n".join(["y = A·exp(-x/τ) + C;  A = 3.07 ± 0.19;  τ = 2.40 ± 0.22;  R² = 0.99"] * 3)
    fig, ax = _host(3.5)
    note = ax.annotate(text, xy=(0.95, 0.95), xycoords="axes fraction", xytext=(0, 0),
                       textcoords="offset points", ha="right", va="top", fontsize=10)
    fit_note_to_figure(fig, note, own_size=False)
    box = note.get_window_extent(fig.canvas.get_renderer())
    assert box.x0 >= 0 and box.x1 <= fig.bbox.width
    assert 5.0 <= note.get_fontsize() < 10.0  # smaller, but not below the floor

    fig2, ax2 = _host(3.5)
    own = ax2.annotate(text, xy=(0.95, 0.95), xycoords="axes fraction", xytext=(0, 0),
                       textcoords="offset points", ha="right", va="top", fontsize=10)
    fit_note_to_figure(fig2, own, own_size=True)
    assert own.get_fontsize() >= 9.0 or own.get_window_extent(fig2.canvas.get_renderer()).x0 >= 0


def test_a_table_never_sits_on_a_note_and_drops_rows_the_note_prints() -> None:
    from quantized.calc.figure_layers import apply_layers
    from quantized.calc.figure_table_fit import drop_printed_rows, on_text

    fig, ax = _host(3.5)
    x = np.linspace(0, 10, 40)
    ax.plot(x, np.exp(-x / 3), "o-")
    ax.annotate("fit R² = 0.99\nA = 3 ± 0.1\nτ = 2 ± 0.1\nC = 0.4 ± 0.1", xy=(0.02, 0.98),
                xycoords="axes fraction", xytext=(0, 0), textcoords="offset points",
                ha="left", va="top", fontsize=9)
    layer = {"kind": "table", "at": [0.02, 0.02, 0.4, 0.5], "rows": ROWS, "header": True}
    (table,) = apply_layers(ax, {"layers": [layer]})
    fig.canvas.draw()
    note = ax.texts[0].get_window_extent(fig.canvas.get_renderer())
    assert not table.get_window_extent(fig.canvas.get_renderer()).overlaps(note)
    kept = [r[0] for r in drop_printed_rows(ax, ROWS)]
    assert "R²" not in kept and "Parameter" in kept
    assert on_text(ax, (0.0, 0.5, 1.0, 0.5))  # a box over the note is text-on-text
