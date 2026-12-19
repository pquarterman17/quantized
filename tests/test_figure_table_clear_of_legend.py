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


# A legend the user placed in each corner, at 2, 3.5 and 6 in with 2 and 9 curves. Every case is
# clear of the table except these, listed by name: at 2 in no table size (down to 4 pt) and no
# narrowing of the plot (down to RELAXED_SHARE) leaves room next to the fixed legend. They must
# carry the warning that says the table covers the legend.
_MUST_OVERLAP = {
    ("upper right", 2.0, 2),
    ("upper left", 2.0, 2),
    ("lower right", 2.0, 2),
    ("lower left", 2.0, 2),
    ("upper left", 2.0, 9),
    ("lower left", 2.0, 9),
}
_COVERS_TEXT = "covers part of the legend"


@pytest.mark.parametrize("loc", ["upper right", "upper left", "lower right", "lower left"])
@pytest.mark.parametrize(("width", "n"), _CASES)
def test_a_legend_in_each_corner_is_never_covered_unless_said(
    monkeypatch: pytest.MonkeyPatch, loc: str, width: float, n: int
) -> None:
    fig, warns = _render(monkeypatch, n, width, _layer(), overrides_legend=loc)
    table, legend, _axes, _page = _boxes(fig)
    meets = bool(table.padded(2).overlaps(legend))
    named = (loc, width, n) in _MUST_OVERLAP
    assert named or not meets, (loc, width, n, table.bounds, legend.bounds)
    if (loc, width, n) in _MUST_OVERLAP:
        assert meets == any(_COVERS_TEXT in w for w in warns)
    elif meets is False:
        assert not any(_COVERS_TEXT in w for w in warns)


def test_the_relaxed_share_is_the_shared_fixtures() -> None:
    import json
    from pathlib import Path

    from quantized.calc.figure_table_beside import RELAXED_SHARE

    path = Path(__file__).parent / "fixtures" / "wire" / "table_legend_rule.json"
    shared = json.loads(path.read_text("utf-8"))
    assert RELAXED_SHARE == shared["besideRelaxedShare"]
