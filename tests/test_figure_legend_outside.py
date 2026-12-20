"""A legend beside or above the plot is whole on the page (``calc.figure_legend_outside``)."""

from __future__ import annotations

import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.figure import render_figure
from quantized.calc.figure_polar import render_polar_figure

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402

X = np.linspace(0, 10, 40)


def _series(n: int) -> list[tuple[str, Any]]:
    return [(f"Sample {i + 1} annealed", np.abs(np.sin(X + 0.3 * i)) + i) for i in range(n)]


def _legend(draw: Callable[[], bytes]) -> tuple[Any, Any]:
    with to.capture() as caps:
        assert draw()
    fig = caps[-1][0]
    return fig, next(a.get_legend() for a in fig.axes if a.get_legend())


def _xy(loc: str, n: int, height: float) -> tuple[Any, Any]:
    return _legend(lambda: render_figure(
        X, _series(n), fmt="png", width_in=6, height_in=height,
        overrides={"legend": {"show": True, "loc": loc}},
    ))


def _assert_whole(fig: Any, leg: Any, n: int) -> None:
    fig.canvas.draw()  # at its own resolution again, after the export's
    rend, page = fig.canvas.get_renderer(), fig.bbox
    assert len(leg.get_texts()) == n
    for t in leg.get_texts():
        b = t.get_window_extent(rend)
        assert b.x0 >= 0 and b.y0 >= 0 and b.x1 <= page.width and b.y1 <= page.height, t.get_text()


@pytest.mark.parametrize("loc", ["outside right", "outside top"])
@pytest.mark.parametrize(("n", "height"), [(9, 1.6), (24, 2.0), (24, 3.5), (60, 3.5)])
def test_every_name_is_on_the_page_and_the_plot_keeps_room(
    loc: str, n: int, height: float
) -> None:
    fig, leg = _xy(loc, n, height)
    _assert_whole(fig, leg, n)
    frame = fig.axes[0].get_window_extent()
    assert frame.width >= 0.35 * fig.bbox.width
    assert not frame.overlaps(leg.get_window_extent())


def test_a_legend_with_room_is_not_touched() -> None:
    _, leg = _xy("outside right", 9, 3.5)
    _, few = _xy("outside right", 3, 3.5)
    assert (leg._fontsize, leg._ncols) == (few._fontsize, 1)


def test_too_many_names_are_said_to_be_cut(monkeypatch: pytest.MonkeyPatch) -> None:
    import quantized.calc.figure_legend_outside as mod

    said: list[str] = []
    monkeypatch.setattr(mod, "note_figure_warning", said.append)
    _xy("outside right", 60, 1.6)
    assert len(said) == 1 and "more names than the page has room for" in said[0]


@pytest.mark.parametrize(("n", "height"), [(9, 2.0), (24, 3.5)])
def test_a_polar_legend_is_whole_on_the_page(n: int, height: float) -> None:
    fig, leg = _legend(lambda: render_polar_figure(
        X * 36, _series(n), fmt="png", width_in=6, height_in=height))
    _assert_whole(fig, leg, n)
    rend = fig.canvas.get_renderer()
    box = leg.get_window_extent(rend)
    labels = [t for t in fig.axes[0].get_xticklabels() if t.get_text()]
    assert "0°" in [t.get_text() for t in labels]
    assert not [t.get_text() for t in labels if t.get_window_extent(rend).overlaps(box)]


@pytest.mark.parametrize("n", [3, 9, 40])
def test_a_pie_legend_is_whole_on_the_page(n: int) -> None:
    from quantized.calc.figure_pie import render_pie_figure

    names = [f"Sample {i + 1} annealed at 450 C" for i in range(n)]
    fig, leg = _legend(lambda: render_pie_figure([[1.0 + i % 5 for i in range(n)]], names))
    _assert_whole(fig, leg, n)
    ax = fig.axes[0]
    pie = [w.get_window_extent(fig.canvas.get_renderer()) for w in ax.patches]
    assert min(b.x0 for b in pie) >= 0
    assert max(b.x1 for b in pie) <= leg.get_window_extent().x0
    assert max(b.x1 for b in pie) - min(b.x0 for b in pie) >= 0.3 * fig.bbox.width


def test_a_legend_beside_hand_set_margins_fits_what_they_leave() -> None:
    margins = {"left": 0.12, "right": 0.35, "top": 0.08, "bottom": 0.2}
    fig, leg = _legend(lambda: render_figure(
        X, _series(24), fmt="png", width_in=6, height_in=3.5,
        overrides={"legend": {"show": True, "loc": "outside right"}, "margins": margins},
    ))
    _assert_whole(fig, leg, 24)
    assert fig.axes[0].get_position().x1 == pytest.approx(0.65)  # the margins stay as typed
