"""An outside colour legend never runs past the export's page (usability pass 41, U1)."""

from __future__ import annotations

from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.calc.figure_stat_page_marks import draw_page_marks

_LONG = [
    ("Lateral velocity 1 m/s", "#3b3b8f"),
    ("Lateral velocity 3 m/s", "#7fa6e0"),
    ("Fragmented lane change (1 m/s)", "#fadc82"),
    ("Aborted lane change (1 m/s)", "#f56e46"),
]


def _legend_inside_page(width_in: float, rows: int) -> tuple[bool, float]:
    fig = Figure(figsize=(width_in, 2.4), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.subplots()
    ax.set_xlim(0, 5)
    draw_page_marks(ax, 5, {"legend": _LONG, "legend_loc": "outside", "legend_rows": rows})
    fig.subplots_adjust(left=0.14, top=0.7)
    leg = ax.get_legend()
    box = leg.get_window_extent(fig.canvas.get_renderer())
    return box.x1 <= fig.bbox.width, float(leg.get_texts()[0].get_fontsize())


def test_a_long_legend_shrinks_to_fit_a_narrow_page() -> None:
    inside, size = _legend_inside_page(3.5, 2)
    assert inside
    assert size < 10.0


def test_a_legend_that_fits_keeps_its_size() -> None:
    inside, size = _legend_inside_page(9.0, 2)
    assert inside
    assert size == 10.0
