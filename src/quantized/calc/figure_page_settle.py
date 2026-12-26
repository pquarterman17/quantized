"""A free page's gaps against the bands that must stand in them: measured, planned, redrawn
(the figure's side of ``figure_page_bands``, which holds the rule).

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from functools import partial
from typing import Any

from quantized.calc.figure_page_bands import (
    BAND_FLOOR,
    BandPlan,
    Frame,
    Rect,
    framed_band_plan,
    measure_page,
)
from quantized.calc.figure_page_shared_x import plan_leaving_shared_x, shares_x_below
from quantized.calc.figure_reduction import LEAST_PT, reduction

__all__ = ["page_bands", "page_plan", "settle_page_figure"]

_PX_PER_IN = 96.0


def page_bands(
    fig: Any, ordered: Sequence[Any], w_in: float, h_in: float
) -> tuple[list[Frame], list[Rect]] | None:
    """:func:`measure_page` of a free page at its panels' own page rects."""
    px = _PX_PER_IN
    rects: list[Rect | None] = [
        None
        if p.page_rect is None
        else (
            p.page_rect[0] * w_in * px,
            p.page_rect[1] * h_in * px,
            p.page_rect[2] * w_in * px,
            p.page_rect[3] * h_in * px,
        )
        for p in ordered
    ]
    return measure_page(fig, rects)


def page_plan(fig: Any, frames: Sequence[Frame], fixed: list[Rect]) -> BandPlan | None:
    """The band rule's plan for a measured free page (:func:`page_bands`)."""
    axes, insets = fig.qz_page_axes
    zero, none = (0,) * len(frames), (None,) * len(frames)
    shared, same = shares_x_below(axes, fixed, insets), BandPlan(1.0, zero, zero, none, none)
    floor = BAND_FLOOR
    if (reduce := reduction(fig)) < 1.0:  # its text is as small as it may get already
        numbers = min((v for f in frames for v in (f.x_tick_px, f.y_tick_px) if v), default=0.0)
        least = LEAST_PT * _PX_PER_IN / 72.0 / reduce
        floor = min(1.0, max(floor, least / numbers)) if numbers else floor
    plan_for = partial(framed_band_plan, rects_at=lambda _: fixed, floor=floor)
    plan: BandPlan | None = plan_leaving_shared_x(plan_for, frames, shared, same)
    return plan


def settle_page_figure(
    fig: Any, rebuild: Callable[..., Any], ordered: Sequence[Any], w_in: float, h_in: float
) -> Any:
    """``fig`` itself when its gaps hold their bands (or it is not a free-placement page), else the
    figure ``rebuild(bands=plan)`` draws at the plan's scale. ``ordered`` are the page's panels in
    axes order. The frame rects are the page rects, fixed in inches: unlike the screen, the layout
    does not grow when the bands shrink, so the rule's layout is constant here."""
    measured = page_bands(fig, ordered, w_in, h_in)
    plan = page_plan(fig, *measured) if measured else None
    return rebuild(bands=plan) if plan else fig
