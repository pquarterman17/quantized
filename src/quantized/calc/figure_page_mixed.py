"""The all-panels band pass for a MIXED page (some panels pinned at a rect, the rest in grid cells).

A free page (every panel pinned) measures every panel against fixed rects and shrinks the bands
where a gap cannot hold them (``figure_page_settle.settle_page_figure``). A mixed page used to skip
that pass for ALL its panels, so a pinned panel -- which by default stands exactly at its cell's
rect, in the same row and column as the cells beside it -- never got the title share or the band
scale its neighbours needed. Here every panel takes part: a pinned panel's frame is its page rect, a
cell's is where the layout engine put it (one draw settles it), and one plan covers them all.
A page holding a faceted or block cell is left as it was: its cell is a sub-grid, not one frame.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import dataclasses
from collections.abc import Callable, Sequence
from typing import Any

from quantized.calc import figure_page_bands as fpb
from quantized.calc import figure_page_polish as fpp

_PX_PER_IN = 96.0
Rect = tuple[float, float, float, float]


def bandable_mixed(ordered: Sequence[Any], mixed: bool) -> bool:
    """True for a mixed page the all-panels pass can measure: no cell is a facet grid or a block
    (their axes are not one frame each)."""
    if not mixed:
        return False
    return all(p.page_rect is not None or (p.facets is None and p.block is None) for p in ordered)


def _rects_px(ordered: Sequence[Any], axes: Sequence[Any], w_in: float, h_in: float) -> list[Rect]:
    """Every panel's frame in CSS px, top-left origin: a pinned panel's page rect, a cell's drawn
    position."""
    px = _PX_PER_IN
    out: list[Rect] = []
    for p, ax in zip(ordered, axes, strict=True):
        if p.page_rect is not None:
            x, y, rw, rh = p.page_rect
            out.append((x * w_in * px, y * h_in * px, rw * w_in * px, rh * h_in * px))
        else:
            pos = ax.get_position()
            out.append(
                (
                    pos.x0 * w_in * px,
                    (1.0 - pos.y1) * h_in * px,
                    pos.width * w_in * px,
                    pos.height * h_in * px,
                )
            )
    return out


def settle_mixed_figure(
    fig: Any, rebuild: Callable[..., Any], ordered: Sequence[Any], w_in: float, h_in: float
) -> Any:
    """``fig`` itself when every gap of the mixed page holds its bands, else the figure
    ``rebuild(bands=plan)`` draws at the plan's scale (cells scaled too)."""
    held = getattr(fig, "qz_page_axes", None)
    if held is None:
        return fig
    fig.canvas.draw()  # the layout engine puts the cells where they stand
    rects = _rects_px(ordered, held[0], w_in, h_in)
    measured = fpb.measure_page(fig, rects)
    if measured is None:
        return fig
    frames, fixed = measured
    plan = fpb.framed_band_plan(frames, lambda _out: fixed)
    if plan is None:
        return fig
    plan = dataclasses.replace(plan, frame_px=tuple((r[2], r[3]) for r in rects))
    return rebuild(bands=plan)


def scale_cell_axes(ax: Any, plan: fpb.BandPlan, idx: int) -> None:
    """A grid cell's axes at the plan's scale (texts, markers, drops) and its legend with them."""
    if idx >= len(plan.frame_px):
        return
    x = (plan.x_drop[idx], plan.x_chars[idx])
    y = (plan.y_drop[idx], plan.y_chars[idx])
    fpb.scale_axes(ax, plan.scale, x, y, plan.frame_px[idx], True, plan.title_fit(idx))
    s = min(plan.scale, 1.0)
    fpp.scale_legend(ax, s, s)
