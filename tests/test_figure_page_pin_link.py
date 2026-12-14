"""Pinned panels on a grid page (a MIXED page) and per-panel link groups (calc.figure_page_place,
figure_page_layout.group_share_targets, the route's ``link_x`` / ``link_y`` panel fields)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_page_layout import group_share_targets
from quantized.calc.figure_page_place import cell_rect, reading_order
from quantized.calc.figure_render import render_scope
from quantized.calc.figure_styles import figure_style

client = TestClient(app)


def _panel(row: int, col: int, scale: float = 1.0, **kw: Any) -> PagePanel:
    x = np.linspace(0.0, 5.0, 30)
    return PagePanel(x=x, series=[("y", scale * np.sin(x))], row=row, col=col, **kw)


def _build(panels: list[PagePanel], rows: int, cols: int, **kw: Any) -> Any:
    from quantized.calc.figure_page import _build_page_figure

    ordered = reading_order(panels, rows, cols)
    free = all(p.page_rect is not None for p in panels)
    with render_scope():
        return _build_page_figure(
            ordered,
            free_placement=free,
            w=6.0,
            h=4.0,
            rows=rows,
            cols=cols,
            st=figure_style("default"),
            label_format="(a)",
            label_pos="nw",
            resize_mode="none",
            **kw,
        )


def _label_of(fig: Any, ax: Any) -> str:
    return next(t.get_text() for t in ax.texts if t.get_text().startswith("("))


def test_mixed_page_pinned_panel_at_its_rect_and_others_in_cells() -> None:
    import matplotlib.pyplot as plt

    pinned = _panel(0, 0, page_rect=(0.55, 0.1, 0.3, 0.3))
    cell = _panel(0, 1)
    other = _panel(1, 0)
    fig = _build([pinned, cell, other], rows=2, cols=2)
    try:
        by_y = {round(float(a.get_position().x0), 3): a for a in fig.axes}
        pos = next(a.get_position() for a in fig.axes if abs(a.get_position().x0 - 0.55) < 1e-9)
        assert pos.y0 == pytest.approx(1 - 0.1 - 0.3) and pos.width == pytest.approx(0.3)
        # The two cell panels sit on the 2 x 2 gridspec: the cell panel in column 0 of row 1 is the
        # bottom-left one, the other in column 1 of row 0 the top-right one
        cells = [a for a in fig.axes if abs(a.get_position().x0 - 0.55) > 1e-9]
        assert len(cells) == 2 and len(by_y) == 3
        left = min(cells, key=lambda a: a.get_position().x0)
        right = max(cells, key=lambda a: a.get_position().x0)
        assert left.get_position().y1 < 0.5 < right.get_position().y0
    finally:
        plt.close(fig)


def test_cell_panel_ignores_its_page_rect_free_page_still_all_pinned() -> None:
    a = _panel(0, 0, page_rect=(0.1, 0.1, 0.3, 0.3))
    b = _panel(0, 1, page_rect=(0.5, 0.5, 0.3, 0.3))
    assert render_figure_page([a, b], rows=1, cols=1, fmt="svg")[:5] == b"<?xml"


def test_labels_run_in_reading_order_by_position_on_a_mixed_page() -> None:
    import matplotlib.pyplot as plt

    # Pinned low on the page, so the two cell panels in the top row come first, left to right
    low = _panel(0, 0, page_rect=(0.1, 0.6, 0.3, 0.3))
    tl = _panel(0, 0, scale=1.0)
    tr = _panel(0, 1, scale=2.0)
    fig = _build([low, tl, tr], rows=2, cols=2)
    try:
        by_label = {_label_of(fig, a): a for a in fig.axes}
        assert by_label["(a)"].get_position().x0 < by_label["(b)"].get_position().x0
        assert abs(by_label["(c)"].get_position().x0 - 0.1) < 1e-9
    finally:
        plt.close(fig)


def test_pinned_where_its_cell_put_it_keeps_its_label_slot() -> None:
    # A panel pinned at its cell's own plot area sorts where it did before it was pinned
    panels = [_panel(0, 0), _panel(0, 1), _panel(1, 0), _panel(1, 1)]
    before = [(p.row, p.col) for p in reading_order(panels, 2, 2)]
    pinned = [
        _panel(p.row, p.col, page_rect=cell_rect(p, 2, 2)) if (p.row, p.col) == (0, 1) else p
        for p in panels
    ]
    assert [(p.row, p.col) for p in reading_order(pinned, 2, 2)] == before
    assert before == [(0, 0), (0, 1), (1, 0), (1, 1)]


def test_grid_cells_still_overlap_check_and_stack_refuses_pinned() -> None:
    with pytest.raises(ValueError, match="overlap"):
        render_figure_page(
            [_panel(0, 0), _panel(0, 0), _panel(0, 1, page_rect=(0.1, 0.1, 0.2, 0.2))],
            rows=1,
            cols=2,
        )
    with pytest.raises(ValueError, match="stack"):
        render_figure_page(
            [_panel(0, 0), _panel(1, 0, page_rect=(0.1, 0.1, 0.2, 0.2))], rows=2, cols=1, stack=True
        )


def test_group_share_targets() -> None:
    assert group_share_targets(["A", "B", "A", None, "B"]) == [None, None, 0, None, 1]
    assert group_share_targets(["*", "*", "*"]) == [None, 0, 0]
    assert group_share_targets(["A", "A", "A"], [True, False, False]) == [None, None, 1]
    assert group_share_targets([None, None]) == [None, None]


def _limits(fig: Any) -> list[tuple[float, float]]:
    return [tuple(float(v) for v in a.get_ylim()) for a in fig.axes]  # type: ignore[misc]


def test_link_groups_share_only_their_own_axis() -> None:
    import matplotlib.pyplot as plt

    # y ranges 1, 10, 1, 10; groups: A shares panels 0 and 2 (both small), B shares 1 and 3
    panels = [
        _panel(0, 0, 1.0, link_y="A"),
        _panel(0, 1, 10.0, link_y="B"),
        _panel(1, 0, 1.0, link_y="A"),
        _panel(1, 1, 10.0, link_y="B"),
    ]
    fig = _build(panels, rows=2, cols=2)
    try:
        ys = _limits(fig)
        order = reading_order(panels, 2, 2)
        small = [ys[i] for i, p in enumerate(order) if p.link_y == "A"]
        big = [ys[i] for i, p in enumerate(order) if p.link_y == "B"]
        assert small[0] == small[1] and big[0] == big[1]
        assert small[0][1] < 2 < big[0][1]
        # an axis not named stays independent: x was never linked
        assert fig.axes[0].get_shared_x_axes().get_siblings(fig.axes[0]) == [fig.axes[0]]
    finally:
        plt.close(fig)


def test_page_wide_link_overrides_groups_and_pinned_panels_join_groups() -> None:
    import matplotlib.pyplot as plt

    panels = [
        _panel(0, 0, 1.0, link_y="A"),
        _panel(0, 0, 10.0, page_rect=(0.55, 0.5, 0.3, 0.3), link_y="A"),
    ]
    fig = _build(panels, rows=1, cols=1)
    try:
        a, b = _limits(fig)
        assert a == b  # the pinned panel and the cell panel share Y
    finally:
        plt.close(fig)
    fig = _build([_panel(0, 0, 1.0), _panel(0, 1, 10.0)], rows=1, cols=2, link_y=True)
    try:
        a, b = _limits(fig)
        assert a == b
    finally:
        plt.close(fig)


# ── the route ────────────────────────────────────────────────────────────────


def _dataset(scale: float = 1.0) -> dict[str, Any]:
    return {
        "time": [10.0, 10.02, 10.04, 10.06],
        "values": [[100.0 * scale], [120.0 * scale], [95.0 * scale], [110.0 * scale]],
        "labels": ["Intensity"],
        "units": ["cps"],
        "metadata": {"x_column_name": "2Theta", "x_column_unit": "deg"},
    }


def test_route_mixed_page_with_link_groups_and_group_name_validation() -> None:
    panels: list[dict[str, Any]] = [
        {
            "figure": {"dataset": _dataset(1.0)},
            "row": 0,
            "col": 0,
            "page_rect": [0.6, 0.55, 0.3, 0.3],
            "link_x": "A",
            "link_y": "B",
        },
        {"figure": {"dataset": _dataset(2.0)}, "row": 0, "col": 1, "link_x": "A"},
        {"figure": {"dataset": _dataset(3.0)}, "row": 1, "col": 0},
    ]
    body: dict[str, Any] = {
        "rows": 2,
        "cols": 2,
        "panels": panels,
        "fmt": "svg",
        "width_in": 6.0,
        "height_in": 6.0,
    }
    resp = client.post("/api/export/figure-page", json=body)
    assert resp.status_code == 200 and b"<svg" in resp.content[:400]
    panels[0]["link_x"] = "bad"
    assert client.post("/api/export/figure-page", json=body).status_code == 422


def test_linked_axis_covers_every_panels_data_not_just_the_first() -> None:
    """A linked axis shows the UNION of its group's data. Once the first panel
    had set the shared limits, autoscale was off for every sibling and the
    panels drawn later were clipped away (a blank panel, no warning)."""
    import matplotlib.pyplot as plt

    x1, x2 = np.linspace(30.0, 50.0, 30), np.linspace(0.0, 10.0, 30)
    panels = [
        PagePanel(x=x1, series=[("y", 800.0 * np.sin(x1))], row=0, col=0, link_x="A", link_y="B"),
        PagePanel(x=x2, series=[("y", 5.0 * np.sin(x2))], row=0, col=1, link_x="A", link_y="B"),
    ]
    fig = _build(panels, rows=1, cols=2)
    try:
        for ax in fig.axes:
            lo, hi = ax.get_xlim()
            assert lo <= 0.0 and hi >= 50.0, (lo, hi)
            ylo, yhi = ax.get_ylim()
            assert ylo <= -800.0 * 0.99 and yhi >= 800.0 * 0.99, (ylo, yhi)
    finally:
        plt.close(fig)
