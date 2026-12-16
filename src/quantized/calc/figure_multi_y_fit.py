"""Fit the right-hand axes of a Y3+ figure to what they hold (F-1223), on the exported page.

``figure_multi_y`` puts each extra axis a fixed slot (60 pt) outside the one before, the screen's
geometry. On a small page that is mostly empty space and pushes the outer axes off it. After the
final text sizes are known this module

1. sizes every right-hand slot from what the axis draws: its measured tick numbers, its title band
   when it has a title (a blank one has none) and a small gap;
2. moves the frame in until every axis is on the page, and, when the frame would then fall below
   :data:`MIN_FRAME` of the page width, shrinks the tick text together (never below
   :data:`MIN_TEXT`) as the page's other small exports do;
3. moves an automatically placed legend to the free corner of the frame that no curve of ANY axis
   crosses (matplotlib's own "best" sees only the curves of its own axes); when none is free,
   or the frame is narrow, ALL the text shrinks together (the page's shared shrink); at the floor it
   goes above the frame.

Pure layer: no fastapi / pydantic imports; only runs for a figure that has a Y3+ axis.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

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
_LEGEND_GAP_PT = 4.0
_SAMPLES = 6  # points between two curve vertices when looking for a legend's free corner


def has_extra_axes(fig: Any) -> bool:
    """Whether ``fig`` has a Y3+ axis."""
    return any(getattr(a, EXTRA_ATTR, False) for a in fig.axes)


def _right_axes(fig: Any) -> tuple[Any, list[Any]]:
    """The primary axes and the right-hand twins in order (Y2 first, then each Y3+)."""
    extras = [a for a in fig.axes if getattr(a, EXTRA_ATTR, False)]
    main = next(a for a in fig.axes if a not in extras and not a.get_label() == "<colorbar>")
    twins = [
        a
        for a in fig.axes
        if a is not main
        and a.axison
        and a.spines["right"].get_visible()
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
        legend = a.get_legend()
        if legend is not None:
            out.extend((t, float(t.get_fontsize())) for t in legend.get_texts())
            out.append((legend.get_title(), float(legend.get_title().get_fontsize())))
    return out


def _scale_text(bases: Sequence[tuple[Any, float]], scale: float) -> None:
    for item, size in bases:
        if hasattr(item, "set_tick_params"):
            item.set_tick_params(which="both", labelsize=size * scale)
        else:
            item.set_fontsize(size * scale)


def _curve_points(axes: Sequence[Any]) -> np.ndarray:
    """Display-space samples along every visible line of ``axes``."""
    out: list[np.ndarray] = []
    for a in axes:
        for line in a.get_lines():
            if not line.get_visible():
                continue
            xy = np.asarray(line.get_xydata(), dtype=float)
            xy = xy[np.isfinite(xy).all(axis=1)] if xy.size else xy
            if len(xy) == 0:
                continue
            pts = line.get_transform().transform(xy)
            if len(pts) > 1:
                t = np.linspace(0.0, 1.0, _SAMPLES, endpoint=False)[:, None, None]
                seg = pts[:-1][None] * (1 - t) + pts[1:][None] * t
                pts = np.vstack([pts, seg.reshape(-1, 2)])
            out.append(pts)
    return np.vstack(out) if out else np.empty((0, 2))


def _hits(pts: np.ndarray, x0: float, y0: float, w: float, h: float) -> int:
    if len(pts) == 0:
        return 0
    inside = (pts[:, 0] >= x0) & (pts[:, 0] <= x0 + w) & (pts[:, 1] >= y0) & (pts[:, 1] <= y0 + h)
    return int(inside.sum())


def _place_legend(fig: Any, main: Any, axes: Sequence[Any], *, above: bool = False) -> int:
    """Put the legend on the frame corner that fewest curve samples of ANY axis fall under.

    ``above`` puts it over the frame instead. Returns the samples left under it (matplotlib's own
    "best" sees only the curves of the axes the legend belongs to).
    """
    legend = main.get_legend()
    if legend is None or not legend.get_visible():
        return 0
    renderer = fig.canvas.get_renderer()
    pts = _curve_points(axes)
    frame = main.get_window_extent(renderer)
    gap = _LEGEND_GAP_PT * fig.dpi / 72.0
    box = legend.get_window_extent(renderer)
    w, h = float(box.width), float(box.height)
    xs = {"l": frame.x0 + gap, "c": frame.x0 + (frame.width - w) / 2, "r": frame.x1 - gap - w}
    ys = {"u": frame.y1 - gap - h, "c": frame.y0 + (frame.height - h) / 2, "l": frame.y0 + gap}
    order = ["ur", "ul", "lr", "ll", "cr", "cl", "uc", "lc", "cc"]
    score, _, at = min(
        (_hits(pts, xs[k[1]], ys[k[0]], w, h), i, (xs[k[1]], ys[k[0]])) for i, k in enumerate(order)
    )
    off_frame = w > frame.width or h > frame.height
    if above:  # over the frame: the frame gives up the height the legend needs
        need = frame.y1 + 2 * gap + h - float(fig.bbox.height)
        if need > 0:
            p = main.get_position()
            main.set_position(
                [p.x0, p.y0, p.width, max(0.2, p.height - need / float(fig.bbox.height))]
            )
            fig.canvas.draw()
            frame = main.get_window_extent(renderer)
        at, score = (frame.x0, frame.y1 + gap), 0
    elif off_frame:
        score = max(
            score, 1
        )  # wider or taller than its frame: it overlaps the axes whatever the corner
    legend.set_bbox_to_anchor((0, 0, 1, 1), transform=main.transAxes)
    legend.set_loc(((at[0] - frame.x0) / frame.width, (at[1] - frame.y0) / frame.height))
    return score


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
    auto = (ov.get("legend") or {}).get("loc") in (None, "auto", "best")
    scale, score = 1.0, 0
    while True:  # the shared shrink: all the text together until the frame and the legend both fit
        _scale_text(bases, scale)
        share = _fit_page(fig, main, twins, start)
        fig.canvas.draw()
        score = _place_legend(fig, main, [main, *twins]) if auto else 0
        if (share >= MIN_FRAME and score == 0) or scale * _TEXT_STEP < MIN_TEXT:
            break
        scale *= _TEXT_STEP
    if (
        score > 0
    ):  # at the floor and still under the curves: above the frame if the page has the room
        _place_legend(fig, main, [main, *twins], above=True)
