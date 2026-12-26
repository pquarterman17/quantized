"""A title with the user's own line breaks: no line is dropped, the title shrinks to fit
(``calc.figure_title_typed``)."""

from __future__ import annotations

from typing import Any

import pytest
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.calc.figure_layout import apply_figure_layout
from quantized.calc.figure_render import render_scope
from quantized.calc.figure_title_fit import fit_titles

FOUR = "first line of four\nsecond line\nthird line here\nfourth and last"
LONG = (
    "Resistance of the cooled sample measured while the field was swept slowly upwards\nshort"
)
MATH = "$\\Delta T_{c}$ of the film measured in zero field after cooling in nine tesla\n$H$"


def _fitted(title: str, size: float, inches: float = 3.5) -> tuple[list[str], float, Any]:
    """Lay out and fit a page with this title: its lines, size, box and the plot's share."""
    with render_scope():
        fig = Figure(figsize=(inches, inches), dpi=100)
        FigureCanvasAgg(fig)
        ax = fig.add_subplot()
        ax.plot([0, 1], [0, 1])
        ax.set_xlabel("x")
        ax.set_title(title, fontsize=size)
        apply_figure_layout(fig, {})
        fit_titles(fig)
        fig.canvas.draw()
        box = ax.title.get_window_extent()
        page = fig.bbox
        shares = (box.width / page.width, box.height / page.height, ax.get_position().height)
        return ax.title.get_text().split("\n"), float(ax.title.get_fontsize()), shares


@pytest.mark.parametrize("title", [FOUR, LONG])
@pytest.mark.parametrize("size", [14, 40])
def test_every_typed_line_is_kept_and_the_plot_stays_large(title: str, size: int) -> None:
    lines, _, (wide, high, plot) = _fitted(title, size)
    assert "…" not in "".join(lines)
    assert " ".join(lines) == title.replace("\n", " ")
    assert lines[-1] == title.split("\n")[-1]
    assert wide <= 1.0 and high <= 1 / 3 + 0.01
    assert plot > 0.4


def test_a_title_that_fits_keeps_its_size_and_lines() -> None:
    lines, size, _ = _fitted("one\ntwo", 14)
    assert lines == ["one", "two"] and size == 14


def test_a_long_math_line_is_made_smaller_until_it_fits() -> None:
    lines, size, (wide, _, _) = _fitted(MATH, 40)
    assert "\n".join(lines) == MATH and size < 14 and wide <= 1.0


def test_only_the_line_that_cannot_fit_is_cut() -> None:
    lines, size, _ = _fitted("first\n" + "W" * 200 + "\nlast", 20)
    assert size == pytest.approx(6.0)
    assert lines[0] == "first" and lines[2] == "last" and lines[1].endswith("…")
