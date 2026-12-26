"""Fit the axis titles and the legends of an Origin page into their room (``figure_page_scale``).

Origin's page leaves room for its own titles in its own face (Times, Arial); ours (DejaVu) is about
15 % wider, and a title the importer derived from the column names can be longer than its axis. A
title is centred on its axis and may be LONGER than it (Origin draws it so): what stops it is the
page edge or another panel's frame or tick labels in its way. A title that does not fit its room is
drawn smaller, down to ``MIN_SCALE`` of its size, then on two lines or a little off the middle, and
only one still too long then is cut with an ellipsis (and named to the user,
``figure_page_left_out``): a cut title usually loses its unit, a smaller one loses nothing. One
that touches the panel behind it (falcon ``fig_analysis`` (b): its y title lay on the frame of (a))
is moved closer to its tick labels.

Two titles of neighbouring panels are kept apart by the band scale (``figure_page_bands``), which
sees both. A legend starts at Origin's corner; where the wider letters push it over the frame it is
moved back inside (falcon ``fig_data``: it lay across the x axis).

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Sequence
from functools import partial
from typing import Any

from matplotlib.transforms import Bbox

from quantized.calc.figure_legend_placed import by_rule
from quantized.calc.figure_legend_row import reflow
from quantized.calc.figure_page_bands import ellipsize
from quantized.calc.figure_page_left_out import title_cut
from quantized.calc.figure_page_reduce import two_lines
from quantized.calc.figure_reduction import LEAST_LEGEND_PT, least_share, reduction
from quantized.calc.figure_text_ink import Box, Ink
from quantized.calc.figure_title_gap import min_labelpad_pt

__all__ = [
    "MIN_SCALE",
    "fit_legends",
    "fit_page",
    "fit_titles",
    "obstacles",
    "settle_long_titles",
    "stands_free",
]

#: The smallest share of its size a title is drawn at before it is cut.
MIN_SCALE = 0.6
_MIN_TITLE_CHARS = 6
_ASIDE = [side * n / 20 for n in range(1, 7) for side in (1, -1)]  # of the axis, off its middle
_GAP_PT = 2.0  # the least distance to whatever stands in the way


def obstacles(ax: Any, renderer: Any) -> list[Bbox]:
    """What another panel's title must not touch: the frame and each axis' tick labels."""
    out = [ax.get_window_extent(renderer)]
    for axis in (ax.xaxis, ax.yaxis):
        axis.get_tightbbox(renderer)  # places the ticks and the title
        lo, hi = sorted(axis.get_view_interval())
        tol = 1e-6 * (hi - lo)
        boxes = [
            t.label1.get_window_extent(renderer)
            for t in axis.get_major_ticks()
            # matplotlib keeps ticks beyond the axis range, with labels that are never drawn
            if lo - tol <= t.get_loc() <= hi + tol
            and t.label1.get_visible()
            and t.label1.get_text()
        ]
        if boxes:
            out.append(Bbox.union(boxes))
    return out


def _room(
    title: Bbox, frame: Bbox, others: Sequence[Bbox], page: Bbox, axis: int, gap: float
) -> float:
    """The length a title centred on ``frame`` may have along ``axis`` (0 = x, 1 = y)."""
    lo, hi = title.min[1 - axis], title.max[1 - axis]
    centre = (frame.min[axis] + frame.max[axis]) / 2
    # a frame that runs off the page is cut at its edge, and its title with it, as Origin does
    ends = [
        centre - page.min[axis] if frame.min[axis] >= page.min[axis] - 1 else float("inf"),
        page.max[axis] - centre if frame.max[axis] <= page.max[axis] + 1 else float("inf"),
    ]
    for o in others:
        if o.min[1 - axis] >= hi or o.max[1 - axis] <= lo:
            continue
        if o.min[axis] > centre:
            ends[1] = min(ends[1], o.min[axis] - centre - gap)
        elif o.max[axis] < centre:
            ends[0] = min(ends[0], centre - o.max[axis] - gap)
        # one that holds the centre is the title's own parent (an inset's): not in its way
    return float(2 * min(ends))


def _tuck(
    axis: Any, frame: Bbox, others: Sequence[Bbox], page: Bbox, k: int, gap: float, renderer: Any
) -> None:
    """Move a bottom or left title towards its tick labels (its pad, never past them) when it
    touches what stands behind it: another panel's frame or ticks, or the page edge. One that is
    still over with no pad left is drawn smaller."""
    if axis.get_label_position() not in ("bottom", "left"):
        return
    axis.get_tightbbox(renderer)  # places the title at its present size
    box, out = axis.label.get_window_extent(renderer), 1 - k  # x title: below; y title: to the left
    behind = [
        o.max[out] + gap
        for o in others
        if o.min[k] < box.max[k]
        and o.max[k] > box.min[k]
        and o.min[out] < box.min[out]
        and o.max[out] < frame.min[out]
    ]
    if frame.min[out] >= page.min[out] - 1:
        behind.append(page.min[out])
    need = max(behind, default=box.min[out]) - box.min[out]
    if need <= 0:
        return
    pad, size = float(axis.labelpad), float(axis.label.get_fontsize())
    px_pt = axis.figure.dpi / 72.0
    # the gap from the tick numbers keeps a floor of the title's own size: the title shrinks instead
    axis.labelpad = max(min_labelpad_pt(axis), pad - need / px_pt)
    left = need - (pad - float(axis.labelpad)) * px_pt
    thick = box.max[out] - box.min[out]
    if left > 0 and thick > 0:  # at its tick labels and still over: smaller, never cut
        least = least_share(axis.figure, size, MIN_SCALE)
        scale = max(least, (thick - left) / thick)
        for _ in range(2):  # a smaller title needs a smaller gap: it gives some room back
            axis.label.set_fontsize(size * scale)
            axis.labelpad = max(min_labelpad_pt(axis), pad - need / px_pt)
            left = need - (pad - float(axis.labelpad)) * px_pt
            scale = max(least, scale * (thick - max(left, 0.0)) / thick if left > 0 else scale)


def _clear(axis: Any, others: Sequence[Bbox]) -> bool:
    """Whether the letters of ``axis``' title touch nothing: not ``others`` and no other title.
    Boxes hold blank strips, so a title a little too long for its room can stand free."""
    fig, label = axis.figure, axis.label
    renderer = fig.canvas.get_renderer()
    axis.get_tightbbox(renderer)  # places the title

    def box(b: Bbox) -> Box:
        return (float(b.x0), float(b.y0), float(b.x1), float(b.y1))

    b, ink = label.get_window_extent(renderer), Ink(fig)
    if ink.off_page(label, box(b)):
        return False
    titles = [
        (t, e)
        for ax in fig.axes
        for t in (ax.xaxis.label, ax.yaxis.label)
        if t is not label and ax.get_visible() and t.get_visible() and t.get_text().strip()
        if (e := t.get_window_extent(renderer)).overlaps(b)
    ]
    return not (
        any(ink.on(label, box(b), box(o)) for o in others if o.overlaps(b))
        or any(ink.touch(label, box(b), t, box(e)) for t, e in titles)
    )


def stands_free(axis: Any, others: Sequence[Bbox], k: int, by: Sequence[float] = ()) -> bool:
    """Whether ``axis``' title, at its least size, can be shown in full: where it is, on two lines
    or a little to one side of the middle (``by``: shares of the axis to try first). False: it is
    left as it was."""
    if _clear(axis, others):
        return True
    label = axis.label
    text, pad, middle = str(label.get_text()), float(axis.labelpad), label.get_position()[k]
    move = label.set_y if k else label.set_x
    for aside in by:
        move(middle + aside)
        if abs(aside) <= max(_ASIDE) and _clear(axis, others):
            return True
    move(middle)
    if (folded := two_lines(text)) != text:
        label.set_text(folded)
        label.set_multialignment("center")
        axis.labelpad = min(pad, min_labelpad_pt(axis))  # as near to its numbers as it can go
        if _clear(axis, others):
            return True
        label.set_text(text)
        axis.labelpad = pad
    for aside in _ASIDE:
        move(middle + aside)
        if _clear(axis, others):
            return True
    move(middle)
    axis.get_tightbbox(axis.figure.canvas.get_renderer())
    return False


def fit_titles(fig: Any, axes: Sequence[Any]) -> None:
    """Fit the x and y title of every panel in ``axes`` (the page's own axes, all drawn)."""
    renderer = fig.canvas.get_renderer()
    page = fig.bbox
    gap = _GAP_PT * fig.dpi / 72.0
    stands = [obstacles(ax, renderer) for ax in axes]
    long: list[tuple[partial[None], partial[None]]] = []
    for i, ax in enumerate(axes):
        others = [b for j, boxes in enumerate(stands) if j != i for b in boxes]
        frame = ax.get_window_extent(renderer)
        for k, axis in enumerate((ax.xaxis, ax.yaxis)):
            label = axis.label
            if not label.get_text().strip() or not label.get_visible():
                continue
            box = label.get_window_extent(renderer)
            room, have = _room(box, frame, others, page, k, gap), box.height if k else box.width
            tuck = partial(_tuck, axis, frame, others, page, k, gap, renderer)
            if have > room:
                size = float(label.get_fontsize())
                # a shade under the exact ratio: glyph widths do not scale exactly with the size
                least = least_share(fig, size, MIN_SCALE)
                label.set_fontsize(size * max(least, 0.99 * max(room, 0.0) / have))
                if _length(label, k) > room:  # once every other title stands where it will be
                    long.append((partial(_shorten, axis, others, room, k), tuck))
                    continue
            tuck()
    for shorten, tuck in long:
        shorten()
        tuck()
    fig.qz_long_titles = [shorten for shorten, _ in long]


def settle_long_titles(fig: Any) -> None:
    """Look again at each title that is longer than its room: the numbers beside it, and with them
    the titles, may have moved since :func:`fit_titles`."""
    for shorten in getattr(fig, "qz_long_titles", ()):
        shorten()


def _length(label: Any, k: int) -> float:
    box = label.get_window_extent(label.figure.canvas.get_renderer())
    return float(box.height if k else box.width)


def _shorten(axis: Any, others: Sequence[Bbox], room: float, k: int) -> None:
    """A title still longer than its ``room`` at its least size: cut only where it cannot be shown
    in full."""
    label, text = axis.label, str(axis.label.get_text())
    if not text.strip() or not label.get_visible() or stands_free(axis, others, k):
        return
    # mathtext is not cut inside its markup
    for chars in range(0 if "$" in text else len(text) - 1, _MIN_TITLE_CHARS - 1, -1):
        label.set_text(ellipsize(text, chars))
        title_cut(axis, text)
        if _length(label, k) <= room:
            break


def fit_legends(fig: Any) -> None:
    """Move every legend that starts inside its frame and runs over it back inside: left and up, but
    never past the frame's other side. One placed outside on purpose starts outside and stays (on a
    page drawn smaller: has its middle outside)."""
    renderer = fig.canvas.get_renderer()
    gap = _GAP_PT * fig.dpi / 72.0
    small = reduction(fig) < 1.0
    for ax in fig.axes:
        rise = 0.0
        legend = ax.get_legend()
        if legend is None or not legend.get_visible() or by_rule(legend):
            continue  # a placed one keeps to its frame by its own rule
        box, frame = legend.get_window_extent(renderer), ax.get_window_extent(renderer)
        starts_inside = frame.x0 - 1 <= box.x0 < frame.x1 and frame.y0 < box.y1 <= frame.y1 + 1
        if small and frame.contains((box.x0 + box.x1) / 2.0, (box.y0 + box.y1) / 2.0):
            starts_inside = True  # one held by its right side runs over the left one
        if not starts_inside:
            continue
        room = frame.width - 2 * gap
        if small and box.width > room > 0 and legend.get_texts():  # line samples and title as well
            legend._fontsize = size = float(legend.get_texts()[0].get_fontsize())
            share = max(least_share(fig, size, MIN_SCALE, LEAST_LEGEND_PT), room / box.width)
            reflow(legend, size * share, int(legend._ncols))
            legend._legend_box.set_offset(legend._findoffset)  # the new box, at the old place
            top = box.y1
            box = legend.get_window_extent(renderer)
            rise = max(0.0, min(top, frame.y1) - box.y1)  # smaller, it hangs where it hung
        elif box.width > room > 0:  # wider than its frame: smaller letters, not over the axis
            for text in legend.get_texts():
                size = float(text.get_fontsize())
                least = least_share(fig, size, MIN_SCALE, LEAST_LEGEND_PT)
                text.set_fontsize(size * max(least, room / box.width))
            box = legend.get_window_extent(renderer)
        left = max(min(0.0, frame.x1 - gap - box.x1), min(0.0, frame.x0 - box.x0))
        up = max(rise, min(max(0.0, frame.y0 + gap - box.y0), max(0.0, frame.y1 - box.y1)))
        if left or up:
            at = ((box.x0 + left - frame.x0) / frame.width, (box.y0 + up - frame.y0) / frame.height)
            legend.set_bbox_to_anchor((0, 0, 1, 1), transform=ax.transAxes)
            legend.set_loc(at)


def fit_page(fig: Any) -> None:
    """Fit the titles and legends of a SETTLED free-placement page: after the band scale, which is
    measured on the titles as they are."""
    held = getattr(fig, "qz_page_axes", None)  # figure_page_bands.remember_axes
    if held is not None:
        fit_titles(fig, held[0])
        fit_legends(fig)
