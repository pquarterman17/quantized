"""The all-panels band pass on a MIXED page (``calc.figure_page_mixed``): a pinned panel and the
grid cells beside it are measured together, so the texts of one never land on another's."""

from __future__ import annotations

import dataclasses
from functools import partial
from typing import Any

import numpy as np

from quantized.calc import figure_page_mixed as fpm
from quantized.calc.figure_page import PagePanel, _build_page_figure
from quantized.calc.figure_page_place import reading_order
from quantized.calc.figure_render import render_scope
from quantized.calc.figure_styles import figure_style

W, H = 4.2, 3.0


def _panel(row: int, col: int, **kw: Any) -> PagePanel:
    x = np.linspace(0.0, 5.0, 30)
    return PagePanel(
        x=x,
        series=[("y", np.sin(x))],
        row=row,
        col=col,
        x_label="a long x axis title here",
        y_label="a long y axis title here",
        **kw,
    )


def _build_fn(panels: list[PagePanel], rows: int, cols: int) -> Any:
    ordered = reading_order(panels, rows, cols)
    return ordered, partial(
        _build_page_figure,
        ordered,
        free_placement=False,
        w=W,
        h=H,
        rows=rows,
        cols=cols,
        st=figure_style("default"),
        label_format="none",
        label_pos="nw",
        resize_mode="none",
        row_gap=0.0,
        col_gap=0.0,
    )


def _text_boxes(fig: Any) -> list[list[Any]]:
    renderer = fig.canvas.get_renderer()
    per_axes = []
    for ax in fig.axes:
        texts = [t for t in ax.get_xticklabels() + ax.get_yticklabels() if t.get_visible()]
        texts += [ax.xaxis.label, ax.yaxis.label]
        per_axes.append(
            [t.get_window_extent(renderer) for t in texts if t.get_visible() and t.get_text()]
        )
    return per_axes


def _overlaps(fig: Any) -> int:
    fig.canvas.draw()
    boxes = _text_boxes(fig)
    n = 0
    for i, a in enumerate(boxes):
        for b in boxes[i + 1 :]:
            n += sum(1 for p in a for q in b if p.overlaps(q))
    return n


def _page() -> tuple[list[PagePanel], int, int]:
    # a pinned panel beside a cell: the bands of both are wider than the gap between them
    pinned = _panel(0, 0, page_rect=(0.2, 0.1, 0.22, 0.6))
    cell = _panel(0, 1)
    return [pinned, cell], 1, 2


def test_the_pass_scales_the_pinned_panel_and_its_neighbour_cell() -> None:
    panels, rows, cols = _page()
    ordered, build = _build_fn(panels, rows, cols)
    with render_scope():
        fig = build()
        before = _overlaps(fig)
        assert before > 0  # the premise: unscaled, their texts meet
        settled = fpm.settle_mixed_figure(fig, build, ordered, W, H)
        assert settled is not fig
        assert _overlaps(settled) == 0


def test_a_roomy_mixed_page_is_not_touched() -> None:
    pinned = _panel(0, 0, page_rect=(0.1, 0.1, 0.2, 0.8))
    ordered, build = _build_fn([pinned, _panel(0, 1)], 1, 2)
    with render_scope():
        fig = build()
        assert _overlaps(fig) == 0
        assert fpm.settle_mixed_figure(fig, build, ordered, W, H) is fig  # nothing to fix


def test_a_faceted_cell_keeps_the_old_behaviour() -> None:
    pinned = _panel(0, 0, page_rect=(0.0, 0.0, 0.5, 1.0))
    cell = dataclasses.replace(_panel(0, 1), block=object())  # type: ignore[arg-type]
    assert not fpm.bandable_mixed([pinned, cell], True)
    assert fpm.bandable_mixed([pinned, _panel(0, 1)], True)
    assert not fpm.bandable_mixed([_panel(0, 0)], False)


def test_render_figure_page_runs_the_pass_on_a_mixed_page() -> None:
    from quantized.calc.figure_page import render_figure_page

    panels, rows, cols = _page()
    png = render_figure_page(
        panels, rows=rows, cols=cols, fmt="png", width_in=W, height_in=H, dpi=100
    )
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
