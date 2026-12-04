"""The adapter from ``figure_statplots`` to :func:`figure_box_look.apply_box_looks`: the box
statistics of the plotted groups under the plot's quartile rule, and the rule's quantile for the
percentile symbols. Split out so the dispatcher stays under the module ceiling."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.calc.figure_box_look import apply_box_looks
from quantized.calc.statplots import box_stats

__all__ = ["looked_boxes"]


def looked_boxes(
    ax: Any,
    parts: Mapping[str, list[Any]],
    looks: Sequence[Mapping[str, Any] | None],
    groups: Sequence[np.ndarray],
    ticks: Sequence[float],
    rule: Mapping[str, Any] | None,
) -> None:
    """Redraw the boxes of ``groups`` that have a look in ``looks`` (parallel to ``groups``)."""
    stats = [box_stats(g, rule=dict(rule) if rule else None) for g in groups]
    quantile = str((rule or {}).get("quantile", "linear"))
    apply_box_looks(ax, parts, looks, groups, stats, ticks, quantile)
