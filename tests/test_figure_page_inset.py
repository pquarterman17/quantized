"""An inset panel on a figure page (wave 36 hist-insets, F-265): the scatter with an inset histogram
of ``tests/fixtures/wire/inset_containment.json``'s ``page`` case, rendered by
``figure_page.render_figure_page`` at the page rects the frontend sends (its half:
``frontend/src/lib/spatialPageExport.inset.test.ts``)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc import figure_page_panel
from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_page_layout import rect_inside

PAGE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "inset_containment.json").read_text("utf-8")
)["page"]


def _panels(order: tuple[int, int]) -> list[PagePanel]:
    rects = [tuple(r) for r in PAGE["page_rects"]]
    scatter = PagePanel(
        PAGE["time"],
        [("B", PAGE["columns"]["B"])],
        row=0,
        col=0,
        page_rect=rects[0],  # type: ignore[arg-type]
    )
    ins = PAGE["inset"]
    inset = PagePanel(
        PAGE["time"],
        [(c, PAGE["columns"][c]) for c in ins["y"]],
        row=0,
        col=0,
        page_rect=rects[1],  # type: ignore[arg-type]
        series_styles=[{"hist": ins["hist"], "bars": True} for _ in ins["y"]],
    )
    both = [scatter, inset]
    return [both[order[0]], both[order[1]]]


@pytest.mark.parametrize("order", [(0, 1), (1, 0)], ids=["parent first", "inset listed first"])
def test_the_inset_is_drawn_above_its_parent_at_its_own_rect(
    order: tuple[int, int], monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[Any] = []
    real = figure_page_panel.draw_series_axes

    def spy(*a: Any, **kw: Any) -> Any:
        out = real(*a, **kw)
        seen.append(a[1] if len(a) > 1 else kw["ax"])
        return out

    monkeypatch.setattr(figure_page_panel, "draw_series_axes", spy)
    svg = render_figure_page(_panels(order), rows=1, cols=1, fmt="svg")
    assert svg.startswith(b"<?xml")
    scatter_ax, inset_ax = seen  # placement order: parent first whatever the request order
    for ax, rect in zip((scatter_ax, inset_ax), PAGE["page_rects"], strict=True):
        x, y, w, h = rect  # top-left origin; matplotlib's axes are bottom-left
        np.testing.assert_allclose(ax.get_position().bounds, (x, 1 - y - h, w, h), atol=1e-9)
    assert scatter_ax.get_zorder() == 0 and inset_ax.get_zorder() >= 2  # above its parent, opaque
    assert inset_ax.patch.get_facecolor()[3] == 1.0  # an opaque axes face over the parent
    edges = np.asarray(PAGE["inset"]["edges"], dtype=float)
    got = [(p.get_x(), p.get_width(), p.get_height()) for p in inset_ax.patches]
    want = [
        (edges[i], edges[i + 1] - edges[i], h)
        for c in PAGE["inset"]["y"]
        for i, h in enumerate(PAGE["inset"]["heights"][c])
    ]
    np.testing.assert_allclose(got, want, rtol=1e-12, atol=1e-15)
    assert not scatter_ax.patches


def test_rect_inside_is_the_page_twin_of_the_frame_rule() -> None:
    s, i = (tuple(r) for r in PAGE["page_rects"])
    assert rect_inside(i, [s])  # type: ignore[arg-type]
    assert not rect_inside(s, [i])  # type: ignore[arg-type]
    assert not rect_inside(s, [s])  # type: ignore[arg-type]  # the same rectangle is no inset
    assert not rect_inside((0.9, 0.9, 0.2, 0.2), [s])  # type: ignore[arg-type]  # crosses the page
