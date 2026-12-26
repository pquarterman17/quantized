"""An imported title that the last layout pushed off the page gets its room
(``calc.figure_title_settle``); every other figure keeps the layout it always had."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.app import create_app
from quantized.calc import figure_layout as fl
from quantized.calc.figure_render import render_scope
from quantized.calc.figure_title_fit import FLOOR, fit_titles
from quantized.calc.figure_title_settle import seat_imported_title, text_on_text

BOX = (0.2, 0.2, 0.7, 0.7)
IMPORTED = {"title_imported": True}


def _seat(title: str, ov: dict[str, Any], y_ticks: int = 3) -> tuple[Any, Any, float]:
    """The figure after the seat: the axes, its title's box, the page's height (pixels)."""
    with render_scope():
        fig = Figure(figsize=(4, 3), dpi=100)
        FigureCanvasAgg(fig)
        ax = fig.add_axes(BOX)
        ax.plot([0, 1], [0, 1])
        ax.set_yticks([i / (y_ticks - 1) for i in range(y_ticks)])
        ax.set_title(title)
        seat_imported_title(fig, ov)
        fig.draw_without_rendering()
        return ax, ax.title.get_window_extent(), fig.bbox.height


def test_the_plot_is_lowered_until_the_whole_title_is_on_the_page() -> None:
    ax, box, high = _seat("one\ntwo\nthree", IMPORTED)
    at = ax.get_position()
    assert box.y1 <= high
    assert FLOOR * BOX[3] < at.height < BOX[3]
    assert [at.x0, at.y0, at.width] == pytest.approx([BOX[0], BOX[1], BOX[2]])


@pytest.mark.parametrize(
    ("title", "ov", "y_ticks"),
    [
        ("one\ntwo\nthree", {}, 3),  # not an imported title
        ("one", IMPORTED, 3),  # on the page already
        ("1\n2\n3\n4\n5\n6\n7\n8", IMPORTED, 3),  # the plot would be squashed
        ("one\ntwo\nthree", IMPORTED, 14),  # the axis numbers would lie on each other
    ],
)
def test_else_the_layout_stays(title: str, ov: dict[str, Any], y_ticks: int) -> None:
    ax, _, _ = _seat(title, ov, y_ticks)
    assert ax.get_position().bounds == pytest.approx(BOX)


# The review's request: the extra solves of an earlier try printed its title over the Y axis title
# and halved the plot, with nothing imported in it.
MATH = r"$\mu_0 H$ (T), $\chi'' \times 10^{-3}$ Magnetization as a function of temperatu"


@pytest.mark.parametrize("height", [1.6, 1.8, 2.0])
@pytest.mark.parametrize("ov", [{}, IMPORTED])
def test_a_crowded_small_figure_is_solved_once_and_keeps_its_title_off_the_y_title(
    monkeypatch: pytest.MonkeyPatch, height: float, ov: dict[str, Any]
) -> None:
    solves: list[float] = []
    figs: list[Any] = []
    lay = fl._lay_out

    def solve(fig: Any, *a: Any, **k: Any) -> None:
        lay(fig, *a, **k)
        solves.append(fig.axes[0].get_position().height)
        figs.append(fig)

    monkeypatch.setattr(fl, "_lay_out", solve)
    n = 20
    r = TestClient(create_app()).post("/api/export/figure", json={
        "dataset": {
            "time": list(range(n)), "values": [[i * 1e-3] for i in range(n)],
            "labels": ["m"], "units": [""], "metadata": {},
        },
        "fmt": "png", "dpi": 100, "width_in": 2.0, "height_in": height,
        "title": MATH, "x_label": MATH, "overrides": ov,
        "y_label": "Magnetization as a function of temperature (emu)",
    })  # fmt: skip
    assert r.status_code == 200
    ax = figs[-1].axes[0]
    assert len(solves) == 2  # the layout, and the one more a text off the page asks for
    assert ax.get_position().height == pytest.approx(solves[-1])
    with render_scope():
        pairs, _ = text_on_text(figs[-1])
    assert not any(ax.title.get_text() in p and ax.yaxis.label.get_text() in p for p in pairs)


def test_a_typed_line_break_stays_when_a_long_first_line_is_wrapped() -> None:
    first = "Resistance of the cooled sample measured while the field was swept slowly upwards "
    with render_scope():
        fig = Figure(figsize=(6, 4), dpi=100)
        FigureCanvasAgg(fig)
        ax = fig.add_subplot()
        ax.set_title(first + "and down\nsecond line, 300 K")
        fit_titles(fig)
        lines = ax.title.get_text().split("\n")
    assert len(lines) == 3 and lines[-1] == "second line, 300 K"
