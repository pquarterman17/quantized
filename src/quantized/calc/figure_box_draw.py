"""The exported box glyph: matplotlib's own ``boxplot`` for the default rule, ``bxp`` over the
numbers of :func:`quantized.calc.statplots.box_stats` for any other, so a figure's quartiles,
whisker ends and outliers are the ones the screen draws under the same rule (``calc.box_rule``)."""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.calc.statplots import box_stats

__all__ = ["draw_boxes"]


def draw_boxes(
    ax: Any,
    groups: list[np.ndarray],
    ticks: list[float],
    labels: list[str] | None,
    all_ticks: list[float] | bool,
    rule: dict[str, Any] | None,
    box_kw: dict[str, Any],
) -> Any:
    """Draw one box per group: at ``ticks`` when ``all_ticks`` (the full axis' slots) is given,
    which then carry the tick labels, else at 1..n labelled ``labels``."""
    positioned = bool(all_ticks)
    parts = _draw(ax, groups, ticks, labels, positioned, rule, box_kw)
    if positioned and not isinstance(all_ticks, bool):
        ax.set_xticks(all_ticks)
        ax.set_xticklabels(labels or [str(t) for t in all_ticks])
    return parts


def _draw(
    ax: Any, groups: list[np.ndarray], ticks: list[float], labels: list[str] | None,
    positioned: bool, rule: dict[str, Any] | None, box_kw: dict[str, Any],
) -> Any:
    if rule is None:
        if positioned:
            return ax.boxplot(groups, positions=ticks, **box_kw)
        return ax.boxplot(groups, tick_labels=labels, **box_kw)
    stats = []
    for i, g in enumerate(groups):
        b = box_stats(g, rule=rule)
        s = {"med": b["median"], "q1": b["q1"], "q3": b["q3"], "whislo": b["whislo"],
             "whishi": b["whishi"], "fliers": b["fliers"], "mean": b["mean"]}
        if labels and not positioned:
            s["label"] = labels[i]
        stats.append(s)
    return ax.bxp(stats, positions=ticks if positioned else None, **box_kw)
