"""The auto panel letter ("(a)") never stands over a legend, a tick number or an axis title.

The letter is drawn at the frame's top-left, inside the axes, before the page is laid out: a legend
placed at the same corner, or the tick numbers of a panel whose axis sits at the frame's edge, then
land under it. After the page is final (legends fitted, titles shared), every letter is measured
against the real boxes of the page -- every legend, every tick number, every axis title and the
letters already settled -- and a letter that touches one moves to the first free place:

1. straight below the legend or number it touched (same left edge);
2. down the frame's left side, then its right side, from the top corner in half-letter steps;
3. above the frame, at its left edge (the ``outside`` placement's slot);
4. under a legend that stands above the frame, which made the plot lower: the nearest place of the
   page outside every frame.

A letter that touches nothing (its own panel's curves included) is not moved, so a roomy page
is byte-identical. When no place is free the least-touched one is kept: a letter is never
dropped.

Pure layer: mutates the passed figure's text objects.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.calc.figure_legend_spot import free_spot

__all__ = ["clear_auto_labels", "hold_auto_label", "hold_best_legends", "letters_collide"]

_GAP_PT = 2.0  # clear space kept around a letter, points
_PAD_FRAC = (0.03, 0.04)  # the letter's own inset from the frame corner (as ``_place_label``)

Box = tuple[float, float, float, float]  # x0, y0, x1, y1 in display pixels


def hold_auto_label(fig: Any, ax: Any, text: Any) -> None:
    """Remember a drawn letter so :func:`clear_auto_labels` can settle it."""
    fig.__dict__.setdefault("_qz_auto_labels", []).append((ax, text))


def hold_best_legends(fig: Any, moved: list[Any]) -> None:
    """The legends that chose their own place stay there on the panels whose letter was ``moved``
    clear of them. Chosen anew, a legend may take the corner the letter has left, and reach over the
    letter below."""
    renderer = fig.canvas.get_renderer()
    for ax in moved:
        legend = ax.get_legend()
        if legend is not None and legend.get_visible() and legend._loc == 0:  # "best"
            box, area = legend.get_window_extent(renderer), legend.get_bbox_to_anchor()
            legend.set_loc(((box.x0 - area.x0) / area.width, (box.y0 - area.y0) / area.height))


def _box(bb: Any) -> Box:
    return (float(bb.x0), float(bb.y0), float(bb.x1), float(bb.y1))


def _tick_marks(axis: Any, tick: Any, renderer: Any) -> list[Box]:
    """The drawn tick marks of one tick (an inward mark stands inside the frame, where a letter
    sits): each mark's own length along the axis' cross direction."""
    out: list[Box] = []
    for line in (tick.tick1line, tick.tick2line):
        if not line.get_visible() or not line.get_markersize():
            continue
        bb = line.get_window_extent(renderer)
        reach = float(line.get_markersize()) * axis.figure.dpi / 72.0
        if axis.axis_name == "y":  # horizontal marks
            out.append(
                (float(bb.x0) - reach, float(bb.y0) - 1, float(bb.x1) + reach, float(bb.y1) + 1)
            )
        else:
            out.append(
                (float(bb.x0) - 1, float(bb.y0) - reach, float(bb.x1) + 1, float(bb.y1) + reach)
            )
    return out


def _obstacles(fig: Any, renderer: Any) -> list[Box]:
    """Every legend frame, tick number, tick mark and axis title of the page, measured."""
    out: list[Box] = []
    for ax in fig.axes:
        legend = ax.get_legend()
        if legend is not None and legend.get_visible():
            out.append(_box(legend.get_window_extent(renderer)))
        for axis in (ax.xaxis, ax.yaxis):
            axis.get_tightbbox(renderer)  # lays the numbers and the title out where they are drawn
            texts = [axis.label] if axis.label.get_visible() else []
            texts.append(axis.get_offset_text())  # the x10^4 multiplier is text a letter must clear
            for tick in axis._update_ticks():
                texts += [tick.label1, tick.label2]
                out += _tick_marks(axis, tick, renderer)
            for lab in texts:
                if lab.get_visible() and lab.get_text().strip():
                    bb = lab.get_window_extent(renderer)
                    if bb.width > 0 and bb.height > 0:
                        out.append(_box(bb))
    return out


def _nudged(ax: Any, renderer: Any) -> list[Box]:
    """Where the X axis' end numbers may still go: the save moves one inwards, by up to half its
    width, when it touches the Y axis' lowest number (the two meet when the plot gets lower)."""
    out: list[Box] = []
    shown = [t for t in ax.xaxis.get_ticklabels() if t.get_visible() and t.get_text().strip()]
    for text in (shown[0], shown[-1]) if shown else ():
        x0, y0, x1, y1 = _box(text.get_window_extent(renderer))
        half = (x1 - x0) / 2.0
        out.append((x0 - half, y0, x1 + half, y1))
    return out


def _hits(box: Box, other: Box, gap: float) -> bool:
    return (
        box[0] < other[2] + gap
        and other[0] < box[2] + gap
        and box[1] < other[3] + gap
        and other[1] < box[3] + gap
    )


def _area(box: Box, other: Box) -> float:
    w = min(box[2], other[2]) - max(box[0], other[0])
    h = min(box[3], other[3]) - max(box[1], other[1])
    return max(0.0, w) * max(0.0, h)


def _curves(ax: Any) -> list[Any]:
    """The panel's data lines as display-pixel polylines (N x 2 arrays)."""
    out = []
    for line in ax.lines:
        if not line.get_visible() or len(line.get_xdata()) < 2:
            continue
        pts = np.asarray(line.get_transform().transform(line.get_xydata()), dtype=float)
        out.append(pts[np.isfinite(pts).all(axis=1)])
    return out


def _crosses(box: Box, curves: list[Any]) -> bool:
    """Whether any segment of any polyline passes through ``box`` (a segment's bounding box is
    tested first, then its sampled points: a letter is small beside a segment)."""
    for pts in curves:
        if len(pts) < 2:
            continue
        a, b = pts[:-1], pts[1:]
        near = (
            (np.maximum(a[:, 0], b[:, 0]) >= box[0])
            & (np.minimum(a[:, 0], b[:, 0]) <= box[2])
            & (np.maximum(a[:, 1], b[:, 1]) >= box[1])
            & (np.minimum(a[:, 1], b[:, 1]) <= box[3])
        )
        for p, q in zip(a[near], b[near], strict=True):
            t = np.linspace(0.0, 1.0, 24)[:, None]
            s = p + (q - p) * t
            if bool(
                (
                    (s[:, 0] >= box[0])
                    & (s[:, 0] <= box[2])
                    & (s[:, 1] >= box[1])
                    & (s[:, 1] <= box[3])
                ).any()
            ):
                return True
    return False


def _cost(box: Box, obstacles: list[Box], curves: list[Any], gap: float) -> float:
    """How badly a letter's ``box`` is placed: the area it shares with every obstacle, plus its own
    area when a curve of its panel passes through it. Zero = free."""
    area = sum(_area(box, o) for o in obstacles if _hits(box, o, gap))
    # a drawn line is as wide as its stroke: a curve passing within the gap brushes the letter
    reach = 2.0 * gap  # stroke width and marker radius
    wide = (box[0] - reach, box[1] - reach, box[2] + reach, box[3] + reach)
    # a thin line under a letter is a lesser fault than the letter on a number or a multiplier
    return area + (0.3 * (box[2] - box[0]) * (box[3] - box[1]) if _crosses(wide, curves) else 0.0)


def letters_collide(fig: Any) -> bool:
    """Whether any held auto letter touches a legend, number, title, mark or its own curves.

    A grid page keeps every letter at ONE position (journals expect it): when this is true the
    caller redraws all letters outside the frames instead of moving only the touching ones."""
    held = fig.__dict__.get("_qz_auto_labels")
    if not held:
        return False
    fig.canvas.draw()  # the engine places the frames first
    renderer = fig.canvas.get_renderer()
    gap = _GAP_PT * fig.dpi / 72.0
    obstacles = _obstacles(fig, renderer)
    return any(
        _cost(_box(t.get_window_extent(renderer)), obstacles, _curves(ax), gap) > 0.0
        for ax, t in held
        if t.get_visible()
    )


def clear_auto_labels(fig: Any) -> list[Any]:
    """Move every auto panel letter that touches a legend, a tick number, a tick mark, an axis
    title, another letter or its own panel's curves to the first free place (see the module doc).
    The axes whose letter was moved."""
    held = fig.__dict__.get("_qz_auto_labels")
    moved: list[Any] = []
    if not held:
        return moved
    renderer = fig.canvas.get_renderer()
    gap = _GAP_PT * fig.dpi / 72.0
    obstacles = _obstacles(fig, renderer)
    page = (0.0, 0.0, float(fig.bbox.width), float(fig.bbox.height))
    for ax, text in held:
        if not text.get_visible():
            continue
        cur = _box(text.get_window_extent(renderer))
        w, h = cur[2] - cur[0], cur[3] - cur[1]
        curves = _curves(ax)
        legend = ax.get_legend()
        above = getattr(legend, "_qz_above", None) is not None and not legend._qz_inside
        if above:
            obstacles += _nudged(ax, renderer)

        touched = [o for o in obstacles if _hits(cur, o, gap)]
        start = _cost(cur, obstacles, curves, gap)
        if start == 0.0:
            obstacles.append(cur)
            continue
        frame = _box(ax.get_window_extent(renderer))
        px = _PAD_FRAC[0] * (frame[2] - frame[0])
        py = _PAD_FRAC[1] * (frame[3] - frame[1])
        corners: list[tuple[float, float]] = []
        if touched:
            corners.append((cur[0], min(o[1] for o in touched) - gap))
        left_x, right_x = frame[0] + px, frame[2] - px - w
        steps = max(1, int((frame[3] - frame[1]) / (h / 2.0)))
        for x in (left_x, right_x):  # down each side of the frame, nearest the corner first
            corners += [(x, frame[3] - py - k * h / 2.0) for k in range(steps)]
        corners.append((frame[0], frame[3] + gap + h))  # above the frame's left edge
        if touched:  # beside, or above, what it touches (a multiplier over the frame's corner)
            corners.append((max(o[2] for o in touched) + gap, cur[3]))
            corners.append((cur[0], max(o[3] for o in touched) + gap + h))
        best: tuple[float, float] | None = None
        best_cost = start
        for x, top in corners:
            box = (x, top - h, x + w, top)
            if box[0] < page[0] or box[1] < page[1] or box[2] > page[2] or box[3] > page[3]:
                continue
            c = _cost(box, obstacles, curves, gap)
            if c < best_cost:
                best, best_cost = (x, top), c
            if c == 0.0:
                break
        if best_cost > 0.0 and above:
            frames = [_box(a.get_window_extent(renderer)) for a in fig.axes if a.get_visible()]
            x, y, covers = free_spot(
                (frame[0], frame[3] + gap), (w, h), page, [*obstacles, *frames], (), gap)
            best = (x, y + h) if covers == 0 else best
        if best is not None:
            x, top = best
            ax_x, ax_y = ax.transAxes.inverted().transform((x, top))
            text.set_horizontalalignment("left")
            text.set_verticalalignment("top")
            text.set_position((float(ax_x), float(ax_y)))
            cur = _box(text.get_window_extent(renderer))
            moved.append(ax)
        obstacles.append(cur)
    return moved
