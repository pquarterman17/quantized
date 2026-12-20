"""A legend too big for its facet panel becomes one legend beside the grid."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.figure_facets import render_categorical_facets_figure, render_facets_figure

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402

X = [0.0, 1.0, 2.0, 3.0]


def _grid(n: int, *, same: bool = True, height: float = 3.5, **kw: Any) -> Any:
    panels = [
        {"label": p, "x": X, "series": [
            {"label": f"Sample {i + (0 if same else 100 * k)}", "y": [i, i + 1.0, i, i + 0.5]}
            for i in range(n)
        ]} for k, p in enumerate("pq")
    ]
    with to.capture() as caps:
        assert render_facets_figure(panels, fmt="png", width_in=6, height_in=height, **kw)
    fig = caps[-1][0]
    fig.canvas.draw()
    return fig


def _panel_legends(fig: Any) -> list[Any]:
    return [g for ax in fig.axes if (g := ax.get_legend()) is not None]


def _assert_beside(fig: Any, n: int) -> None:
    (leg,) = fig.legends
    rend, page = fig.canvas.get_renderer(), fig.bbox
    assert len(leg.get_texts()) == n and not _panel_legends(fig)
    box = leg.get_window_extent(rend)
    assert box.y0 >= 0 and box.x1 <= page.width and box.y1 <= page.height
    for ax in fig.axes:
        assert ax.get_tightbbox(rend).x1 <= box.x0
    for text in (fig._suptitle, fig._supxlabel):
        assert text is None or not text.get_window_extent(rend).overlaps(box)


@pytest.mark.parametrize(("n", "height"), [(9, 2.0), (24, 2.0), (24, 3.5)])
def test_one_legend_beside_the_grid_when_a_panel_is_too_small(n: int, height: float) -> None:
    _assert_beside(_grid(n, height=height), n)


def test_it_keeps_clear_of_the_figure_titles() -> None:
    fig = _grid(24, title="Anneal series at 300 K", x_label="Field (Oe)", y_label="Moment (emu)")
    _assert_beside(fig, 24)


def test_a_legend_that_fits_stays_in_its_panel() -> None:
    fig = _grid(3)
    assert not fig.legends and len(_panel_legends(fig)) == 2


def test_panels_with_different_curves_keep_their_own_inside_the_frame() -> None:
    fig = _grid(24, same=False)
    assert not fig.legends
    rend = fig.canvas.get_renderer()
    for leg in _panel_legends(fig):
        box, frame = leg.get_window_extent(rend), leg.axes.bbox
        assert box.height <= frame.height + 1 and box.width <= frame.width + 1


def test_faceted_bars_move_their_key_beside_the_grid() -> None:
    names = [f"Sample {i}" for i in range(14)]
    values = [[1.0 + i for i in range(14)], [2.0 + i for i in range(14)]]
    with to.capture() as caps:
        assert render_categorical_facets_figure(
            [{"label": p, "groups": ["a", "b"], "series": names, "values": values} for p in "pq"],
            fmt="png", width_in=6, height_in=3, x_label="Group",
        )
    caps[-1][0].canvas.draw()
    _assert_beside(caps[-1][0], 14)
