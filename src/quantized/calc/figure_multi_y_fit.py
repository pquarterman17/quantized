"""Fit the right-hand axes of a Y3+ figure to what they hold (F-1223), on the exported page.

``figure_multi_y`` puts each extra axis a fixed slot (60 pt) outside the one before, the screen's
geometry. On a small page that is mostly empty space and pushes the outer axes off it. After the
final text sizes are known this module

1. sizes every right-hand slot from what the axis draws: its measured tick numbers, its title band
   when it has a title (a blank one has none) and a small gap;
2. moves the frame in until every axis is on the page, and, when the frame would then fall below
   :data:`MIN_FRAME` of the page width, shrinks the tick numbers and axis titles together
   (never below :data:`MIN_TEXT`) as the page's other small exports do.
The legend is not touched here: ``figure_legend_fit`` (run on the probe at save time) already sees
the curves of every axis, puts a crowded legend below the plot in columns and never takes its
text under :data:`figure_title_fit.MIN_PT`; one rule, not two passes.

Pure layer: no fastapi / pydantic imports; only runs for a figure that has a Y3+ axis.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

__all__ = ["EXTRA_ATTR", "MIN_FRAME", "MIN_TEXT", "fit_extra_axes", "has_extra_axes"]

#: Set on every twin ``figure_multi_y`` draws.
EXTRA_ATTR = "qz_extra_y"
#: The least share of the page width the plot frame keeps before the text shrinks.
MIN_FRAME = 0.4
#: The smallest share of its size the tick text is drawn at.
MIN_TEXT = 0.65
_TEXT_STEP = 0.9
_GAP_PT = 14.0  # between one axis' last mark and the next axis
_EDGE_PT = 2.0  # the least distance to the page edge


def has_extra_axes(fig: Any) -> bool:
    """Whether ``fig`` has a Y3+ axis."""
    return any(getattr(a, EXTRA_ATTR, False) for a in fig.axes)


def _right_axes(fig: Any) -> tuple[Any, list[Any]]:
    """The primary axes and the right-hand twins in order (Y2 first, then each Y3+). A twin whose
    line is hidden still has its numbers, so it keeps its slot."""
    extras = [a for a in fig.axes if getattr(a, EXTRA_ATTR, False)]
    main = next(a for a in fig.axes if a not in extras and not a.get_label() == "<colorbar>")
    twins = [
        a
        for a in fig.axes
        if a is not main
        and a.axison
        and main.get_shared_x_axes().joined(main, a)
    ]
    return main, twins


def _fit_slots(fig: Any, twins: Sequence[Any]) -> None:
    renderer = fig.canvas.get_renderer()
    at = 0.0
    for t in twins:
        label = t.yaxis.label
        label.set_visible(bool(label.get_text().strip()))  # a hidden title keeps no band
        t.spines["right"].set_position(("outward", at))
        box = t.yaxis.get_tightbbox(renderer)
        at += (float(box.width) / fig.dpi * 72.0 if box is not None else 0.0) + _GAP_PT


def _fit_page(fig: Any, main: Any, twins: Sequence[Any], start: Any) -> float:
    """Slots, then the frame in until every mark is on the page; returns the frame's page share."""
    renderer = fig.canvas.get_renderer()
    width_in = float(fig.get_size_inches()[0])
    main.set_position(start)
    for _ in range(6):
        _fit_slots(fig, twins)
        over = float(fig.get_tightbbox(renderer).x1) - (width_in - _EDGE_PT / 72.0)
        if over <= 0.0005:
            break
        p = main.get_position()
        main.set_position([p.x0, p.y0, max(0.05, p.width - over / width_in), p.height])
    return float(main.get_position().width)


def _text_bases(fig: Any) -> list[tuple[Any, float]]:
    """Every text the shared shrink scales, with its size now: tick numbers, axis titles, legend."""
    out: list[tuple[Any, float]] = []
    for a in fig.axes:
        for axis in (a.xaxis, a.yaxis):
            labels = axis.get_ticklabels()
            if labels:
                out.append((axis, float(labels[0].get_fontsize())))
            out.append((axis.label, float(axis.label.get_fontsize())))
    return out


def _scale_text(bases: Sequence[tuple[Any, float]], scale: float) -> None:
    for item, size in bases:
        if hasattr(item, "set_tick_params"):
            item.set_tick_params(which="both", labelsize=size * scale)
        else:
            item.set_fontsize(size * scale)


def fit_extra_axes(fig: Any, ov: Mapping[str, Any], *, after_layout: bool) -> None:
    """The fit in two halves: slots before the page layout; frame, text, legend after it."""
    if not has_extra_axes(fig):
        return
    main, twins = _right_axes(fig)
    fig.canvas.draw()
    _fit_slots(fig, twins)
    if not after_layout:
        return
    start = main.get_position().frozen()
    bases = _text_bases(fig)
    scale = 1.0
    while (
        True
    ):  # the shared shrink: tick numbers and titles together until the frame keeps its share
        _scale_text(bases, scale)
        if _fit_page(fig, main, twins, start) >= MIN_FRAME or scale * _TEXT_STEP < MIN_TEXT:
            break
        scale *= _TEXT_STEP
        fig.canvas.draw()
