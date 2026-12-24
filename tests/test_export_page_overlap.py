"""Export page draws layers that stand partly over one another (#1600 refused them).

Each layer sits at its own frame rectangle in page coordinates, in the page's layer order: a later
layer is painted over an earlier one, wherever its frame falls in the top-to-bottom placement order.
The ``realdata`` anchor takes the frames of every decoded page of a corpus project and exports each
page that has a straddling pair.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_page_layout import rect_inside, rect_overlaps

Rect = tuple[float, float, float, float]


def _panel(rect: Rect) -> PagePanel:
    x = np.linspace(0.0, 5.0, 30)
    return PagePanel(x=x, series=[("y", np.sin(x))], row=0, col=0, page_rect=rect)


def _build(panels: list[PagePanel]) -> Any:
    from quantized.calc.figure_page import _build_page_figure, _rect_sort_key
    from quantized.calc.figure_render import render_scope
    from quantized.calc.figure_styles import figure_style

    ordered = sorted(panels, key=_rect_sort_key)
    with render_scope():
        fig = _build_page_figure(
            ordered,
            layer_rank={id(p): k for k, p in enumerate(panels)},
            free_placement=True,
            w=6.0,
            h=6.0,
            rows=1,
            cols=1,
            st=figure_style("default"),
            label_format="(a)",
            label_pos="nw",
        )
    return fig, ordered


def _zorder_of(fig: Any, ordered: list[PagePanel], panel: PagePanel) -> float:
    return float(fig.axes[next(i for i, q in enumerate(ordered) if q is panel)].get_zorder())


def test_each_layer_sits_at_its_own_frame() -> None:
    a, b = _panel((0.1, 0.1, 0.6, 0.6)), _panel((0.5, 0.5, 0.4, 0.4))
    assert rect_overlaps(b.page_rect or (0, 0, 0, 0), [a.page_rect or (0, 0, 0, 0)])
    fig, ordered = _build([a, b])
    try:
        for p, ax in zip(ordered, fig.axes, strict=True):
            x, y, w, h = p.page_rect or (0, 0, 0, 0)
            pos = ax.get_position()
            assert (pos.x0, pos.y0, pos.width, pos.height) == pytest.approx((x, 1 - y - h, w, h))
    finally:
        _close(fig)


@pytest.mark.parametrize("later_is_upper_left", [False, True])
def test_the_later_layer_paints_over_the_earlier_one(later_is_upper_left: bool) -> None:
    """The layer order decides, not the placement order: the upper-left frame is drawn FIRST."""
    upper, lower = _panel((0.1, 0.1, 0.6, 0.6)), _panel((0.5, 0.5, 0.4, 0.4))
    layers = [lower, upper] if later_is_upper_left else [upper, lower]
    fig, ordered = _build(layers)
    try:
        assert not rect_inside(upper.page_rect or (0, 0, 0, 0), [lower.page_rect or (0, 0, 0, 0)])
        assert _zorder_of(fig, ordered, layers[1]) > _zorder_of(fig, ordered, layers[0])
    finally:
        _close(fig)


def test_three_chained_layers_stack_in_layer_order() -> None:
    a, b = _panel((0.05, 0.05, 0.5, 0.5)), _panel((0.3, 0.3, 0.5, 0.5))
    c = _panel((0.2, 0.2, 0.4, 0.4))
    fig, ordered = _build([a, b, c])
    try:
        z = [_zorder_of(fig, ordered, p) for p in (a, b, c)]
        assert z[1] > z[0] and z[2] > z[1]
    finally:
        _close(fig)


def test_two_panels_on_one_rectangle_keep_one_set_of_tick_numbers() -> None:
    """F-1546: each panel was taken for the other's right axis, so its own numbers met themselves
    and every number of the page went. The first panel keeps its own."""
    from quantized.calc.figure_page_text_fit import hide_touching_ticks

    rect = (0.15, 0.1, 0.7, 0.7)
    fig, _ = _build([_panel(rect), _panel(rect)])
    hide_touching_ticks(fig)  # the page's own last step (render_figure_page)

    def shown(axis: Any, lim: tuple[float, float]) -> list[str]:
        lo, hi = lim
        ticks = [t for t in axis.get_major_ticks() if lo <= t.get_loc() <= hi]
        return [t.label1.get_text() for t in ticks if t.label1.get_visible()]

    try:
        first = fig.axes[0]
        assert len(shown(first.xaxis, first.get_xlim())) >= 3
        assert len(shown(first.yaxis, first.get_ylim())) >= 3
        later = fig.axes[1]  # the same numbers on the same spots: printed once
        assert shown(later.xaxis, later.get_xlim()) == []
    finally:
        _close(fig)


def test_a_panel_with_a_legend_keeps_its_right_axis_on_its_own_level() -> None:
    """The panel is raised for its legend; left below, the right axis' curves and the legend they
    carry were painted over by the left axis' curve."""
    x = np.linspace(0.0, 5.0, 30)
    pair = PagePanel(
        x=x,
        series=[("left", x), ("right", 100 * x)],
        row=0,
        col=0,
        page_rect=(0.1, 0.1, 0.7, 0.3),
        y2_mask=[False, True],
    )
    fig, _ = _build([pair, _panel((0.1, 0.55, 0.7, 0.3))])
    try:
        host = fig.axes[0]
        bounds = host.get_position().bounds
        twin = next(a for a in fig.axes[1:] if a.get_position().bounds == bounds)
        assert host.get_legend() is not None
        assert twin.get_zorder() == host.get_zorder()
    finally:
        _close(fig)


def test_overlapping_page_renders() -> None:
    out = render_figure_page(
        [_panel((0.1, 0.1, 0.6, 0.6)), _panel((0.5, 0.5, 0.4, 0.4))],
        rows=1,
        cols=1,
        fmt="png",
        dpi=72,
    )
    assert out[:8] == b"\x89PNG\r\n\x1a\n"


def _close(fig: Any) -> None:
    import matplotlib.pyplot as plt

    plt.close(fig)


_PROJECTS = [
    ("public/cropsinsilico_GRN_Model/Figure4.opju", "Graph9"),
    ("public/stunnerx_CTDHNN-data-code/code/fig2/plot/Fig2.a&b_20250604.opju", "Graph9"),
    ("public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju", "Graph14"),
]


def _decoded_rects(rel: str, page: str) -> list[Rect]:
    from origin_corpus import has_project, origin_corpus_dir
    from quantized.routes.parsers import _import_with_books

    path = origin_corpus_dir() / rel
    if not has_project(path):
        pytest.skip(f"{rel} not present")
    payload, _ = _import_with_books(path)
    rects: list[Rect] = []
    for f in payload["figures"]:
        if f["name"] != page or not f.get("frame") or not f.get("page"):
            continue
        fr, pg = f["frame"], f["page"]
        w, h = float(pg["width"]), float(pg["height"])
        rects.append(
            (
                fr["left"] / w,
                fr["top"] / h,
                (fr["right"] - fr["left"]) / w,
                (fr["bottom"] - fr["top"]) / h,
            )
        )
    return rects


@pytest.mark.realdata
@pytest.mark.parametrize(("rel", "page"), _PROJECTS)
def test_realdata_pages_with_a_layer_partly_over_another_export(rel: str, page: str) -> None:
    """Pages #1600 refused: a layer standing partly over an earlier one is drawn at its own frame,
    above it, in the page's layer order. The expectation is computed from the decoded frames."""
    rects = _decoded_rects(rel, page)
    straddles = [
        (i, j)
        for j in range(len(rects))
        for i in range(j)
        if rect_overlaps(rects[j], [rects[i]])
        and not rect_inside(rects[j], [rects[i]])
        and not rect_inside(rects[i], [rects[j]])
    ]
    assert straddles, "the anchor page no longer has a straddling pair"
    panels = [_panel(r) for r in rects]
    fig, ordered = _build(panels)
    try:
        for i, j in straddles:
            assert _zorder_of(fig, ordered, panels[j]) > _zorder_of(fig, ordered, panels[i])
    finally:
        _close(fig)
    out = render_figure_page(panels, rows=1, cols=1, fmt="png", dpi=72)
    assert out.startswith(bytes([0x89]) + b"PNG")
