"""A results table kept inside the axes never covers the legend.

The fallback inside the axes: calc.figure_table_legend."""

from __future__ import annotations

from typing import Any

import pytest
from matplotlib.table import Table

from quantized.calc import figure_page as fp
from test_figure_table_beside import _layer, _render, _text_inside_cells
from test_figure_table_panels import _page, _plain

_CASES = [(w, n) for w in (2.0, 3.5, 6.0) for n in (2, 9)]


def _table(fig: Any) -> Any:
    return next(c for ax in fig.axes for c in ax.get_children() if isinstance(c, Table))


def _boxes(fig: Any) -> tuple[Any, Any, Any, Any]:
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()
    ax = fig.axes[0]
    return (
        _table(fig).get_window_extent(rend),
        ax.get_legend().get_window_extent(rend),
        ax.get_window_extent(rend),
        fig.bbox,
    )


@pytest.mark.parametrize(("width", "n"), _CASES)
def test_the_table_and_the_legend_never_overlap(
    monkeypatch: pytest.MonkeyPatch, width: float, n: int
) -> None:
    fig, warns = _render(monkeypatch, n, width, _layer(), overrides_legend="best")
    table, legend, axes, page = _boxes(fig)
    assert not table.padded(3).overlaps(legend), (table.bounds, legend.bounds)
    assert table.x0 >= page.x0 and table.x1 <= page.x1 and table.y0 >= page.y0
    assert legend.x0 >= page.x0 and legend.x1 <= page.x1 and legend.y1 <= page.y1 + 1
    if table.x1 <= axes.x1 + 1:  # kept inside the axes: both stay in them, unless the axes is
        inside = table.x0 >= axes.x0 - 1 and table.y0 >= axes.y0 - 1 and table.y1 <= axes.y1 + 1
        # smaller than the table (a 2 in plot with 9 curves): legible, over the edge, and said so
        assert inside or (axes.height < table.height and any("results table" in w for w in warns))
    _text_inside_cells(fig)


def test_an_unplaced_legend_moves_or_shrinks_for_the_table(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, _ = _render(monkeypatch, 9, 2.0, _layer(), overrides_legend="best")
    legend = fig.axes[0].get_legend()
    assert legend._loc != 0 or float(legend._fontsize) < 9.0, "the legend gave way"


def test_a_legend_with_room_is_left_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, _ = _render(monkeypatch, 2, 6.0, _layer(), overrides_legend="best")
    legend = fig.axes[0].get_legend()
    assert legend._loc == 0 and float(legend._fontsize) == pytest.approx(
        legend.get_texts()[0].get_fontsize()
    )


@pytest.mark.parametrize("width", [2.0, 3.5])
def test_a_legend_the_user_placed_never_moves(
    monkeypatch: pytest.MonkeyPatch, width: float
) -> None:
    fig, warns = _render(monkeypatch, 9, width, _layer(), overrides_legend="upper left")
    legend = fig.axes[0].get_legend()
    assert legend._loc == 2, "upper left, where the user put it"
    table, box, _, _ = _boxes(fig)
    assert not table.padded(3).overlaps(box) or any("legend" in w for w in warns)


def test_the_page_panel_keeps_its_table_off_the_legend(monkeypatch: pytest.MonkeyPatch) -> None:
    ov = {"layers": [_layer()], "legend": {"show": True, "loc": "best"}}
    panel = fp.PagePanel(x=_plain(0, 0).x, series=_plain(0, 0).series, row=0, col=0, overrides=ov)
    fig, _ = _page(monkeypatch, [panel, _plain(0, 1)], 1, 2, 3.5, 2.5)
    rend = fig.canvas.get_renderer()
    legend = fig.axes[0].get_legend()
    assert (
        not _table(fig).get_window_extent(rend).padded(3).overlaps(legend.get_window_extent(rend))
    )
