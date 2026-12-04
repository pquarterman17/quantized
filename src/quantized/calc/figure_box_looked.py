"""The adapter from ``figure_statplots`` to :func:`figure_box_look.apply_box_looks`: the box
statistics of the plotted groups under the plot's quartile rule, and the rule's quantile for the
percentile symbols. Split out so the dispatcher stays under the module ceiling."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.calc.figure_box_connect import draw_box_curves
from quantized.calc.figure_box_look import apply_box_looks
from quantized.calc.statplots import box_stats

__all__ = ["curved_boxes", "looked_boxes", "point_looks"]


def curved_boxes(layout: Mapping[str, Any] | None) -> bool:
    """Does the layout put a curve beside any box (the axis then keeps the screen's span)?"""
    return any((layout or {}).get("curves") or [])


def looked_boxes(
    ax: Any,
    parts: Mapping[str, list[Any]],
    layout: Mapping[str, Any] | None,
    groups: Sequence[np.ndarray],
    ticks: Sequence[float],
    rule: Mapping[str, Any] | None,
) -> None:
    """Redraw the boxes of ``groups`` that have a look in ``layout["looks"]`` (parallel to
    ``groups``), and draw the curves beside the boxes that have one (``layout["curves"]``)."""
    looks = (layout or {}).get("looks")
    if looks:
        stats = [box_stats(g, rule=dict(rule) if rule else None) for g in groups]
        quantile = str((rule or {}).get("quantile", "linear"))
        apply_box_looks(ax, parts, looks, groups, stats, ticks, quantile)
    if curved_boxes(layout):
        draw_box_curves(ax, (layout or {})["curves"], groups, ticks)


def point_looks(
    kind: str, layout: Mapping[str, Any] | None, half_width: float
) -> list[Mapping[str, Any] | None] | None:
    """The per-group looks ``scatter_points`` reads: a box's own, or (strip) the points look of
    each group laid over a box as wide as the strip's slot (``half_width`` data units)."""
    if kind == "strip":
        strips = (layout or {}).get("strips")
        wide = 2 * half_width
        return [{"width": wide, "points": p} if p else None for p in strips] if strips else None
    return (layout or {}).get("looks") or None
