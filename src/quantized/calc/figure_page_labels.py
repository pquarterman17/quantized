"""Origin page labels of a spatial page, drawn on the exported figure (F-368).

A label Origin pins to the page ("(a)" above and left of a panel) arrives as ``{text, u, v}``: its
top-left corner as fractions of its OWN panel's frame (``u`` from the frame's left edge, ``v`` down
from its top edge; negative above / left of it). The frame is the panel's plot area, so the corner
is at ``frame.left + u * frame.width`` whatever the frame's size: the label stays beside its panel
at any export size, as on the screen (``frontend/src/lib/panelLayout.ts``).

``page_label_xy`` is the ONE position function. The screen's is the same arithmetic on pixels; both
are pinned by ``tests/fixtures/wire/page_labels.json``, asserted by
``tests/test_figure_page_labels.py`` and ``frontend/src/lib/panelLayout.pageLabels.test.ts``.
The text is drawn on the figure, not on the axes, so it is never clipped and a label outside the
plot area stays visible.

Pure layer: mapping in, matplotlib text out.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from typing import Any

from matplotlib.transforms import Bbox

from quantized.calc.figure_curve_hits import curve_hits
from quantized.calc.figure_ink_hits import marker_hits
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_legend_spot import Box, free_spot
from quantized.calc.figure_legend_texts import axes_texts
from quantized.calc.figure_origin_text import fixed_pt
from quantized.calc.figure_page_label_home import home_of, leaves_home, spot_at_home
from quantized.calc.figure_page_label_numbers import clear_of_numbers, tick_number_boxes
from quantized.calc.figure_reduction import reduction

__all__ = ["clear_labels_of_titles", "clear_page_label", "draw_page_labels", "page_label_xy"]

_HEX = re.compile(r"#[0-9a-fA-F]{6}")
_GAP_PT = 2.0  # between a label brought back onto the page and the text beside it


def page_label_xy(rect: Sequence[float], u: float, v: float) -> tuple[float, float]:
    """The label corner ``(x, y)`` in the units and orientation of ``rect`` ``(left, top, width,
    height)``: ``rect`` is the frame, ``u`` / ``v`` the corner as fractions of it (``v`` down)."""
    left, top, width, height = rect
    return left + u * width, top + v * height


def clear_page_label(
    rect: Sequence[float],
    x: float,
    y: float,
    w: float,
    h: float,
    band: float,
    gap: float,
    avoid: Sequence[Sequence[float]] = (),
) -> tuple[float, float]:
    """The corner ``(x, y)`` of a ``w`` by ``h`` label moved clear of the frame ``rect``: a label
    that straddles the frame's left edge or its top edge, sits over the ``band``-wide column of
    tick numbers left of the frame, stands ``gap`` above the frame's top edge instead, at the same
    x. Then a label that touches an axis title of ANY panel of the page (``avoid``, each title's
    box ``(left, top, width, height)``) stands ``gap`` above that title, at the same x, until
    nothing is touched. A label wholly inside the frame, wholly outside it, or clear of the
    frame, its tick numbers and every title stays. The screen's twin is ``clearPageLabel``
    (``frontend/src/lib/panelLayout.ts``), pinned by the ``clear`` cases of
    ``tests/fixtures/wire/page_labels.json``."""
    left, top, width, height = rect
    in_y = y + h > top and y < top + height
    on_left = x < left and x + w > left - band and in_y
    on_top = y < top < y + h and x + w > left and x < left + width
    if on_left or on_top:
        y = top - gap - h
    for _ in range(len(avoid) + 1):
        touched = [
            a
            for a in avoid
            if x < a[0] + a[2] and a[0] < x + w and y < a[1] + a[3] and a[1] < y + h
        ]
        if not touched:
            break
        y = min(a[1] for a in touched) - gap - h
    return (x, y)


def draw_page_labels(
    fig: Any,
    ax: Any,
    rect: Sequence[float],
    labels: Sequence[Mapping[str, Any]] | None,
    f: float | None = None,
    s: float = 1.0,
    base_pt: float | None = None,
    tick: float | None = None,
) -> None:
    """Draw each label of one panel (``rect`` its page-normalised frame, top-left origin). On an
    Origin page (``f`` the page scale, ``calc.figure_page_scale``) a label that states its size
    ``pt`` in points of Origin's page is drawn at its FIXED size (``figure_origin_text``:
    ``base_pt``, the app's tick size, times ``pt`` over Origin's tick size ``tick``) and in its
    own ``color``;
    ``s`` is the page's band scale, which shrinks that size with the rest of the page's text."""
    base = float(ax.xaxis.label.get_fontsize())
    fig_w, fig_h = (float(v) for v in fig.get_size_inches())
    renderer = fig.canvas.get_renderer()
    for label in labels or ():
        pt = label.get("pt")
        size = base
        if f is not None and isinstance(pt, (int, float)) and pt > 0:
            size = fixed_pt(base_pt if base_pt else base, float(pt), tick) * s
        colour = label.get("color")
        u, v = float(label["u"]), float(label["v"])
        text = str(label.get("text", ""))
        if not (math.isfinite(u) and math.isfinite(v)) or not text.strip():
            continue
        x, y = page_label_xy(rect, u, v)
        t = fig.text(
            x,
            1.0 - y,  # matplotlib's figure y grows upward
            safe_mathtext_label(text),
            ha="left",
            va="top",
            fontsize=size,
            **({"color": colour} if isinstance(colour, str) and _HEX.fullmatch(colour) else {}),
            gid="page_label",
        )
        t.own_colour = isinstance(colour, str) and bool(_HEX.fullmatch(colour))
        # a label on its frame's edge or over its tick numbers stands over the frame (as on the
        # screen); the band is 2.5 font sizes, the gap a quarter of one, in page fractions
        box = t.get_window_extent(renderer)
        w, h = box.width / fig.dpi / fig_w, box.height / fig.dpi / fig_h
        em_x, em_y = size / 72.0 / fig_w, size / 72.0 / fig_h
        x, y = clear_page_label(rect, x, y, w, h, 2.5 * em_x, 0.25 * em_y)
        t.set_position((x, 1.0 - y))
        # the page's axis titles are not all drawn yet: `clear_labels_of_titles` settles the label
        t.qz_corner = page_label_xy(rect, u, v)  # which panel it belongs to is read off this
        held = (t, tuple(rect), w, h, 2.5 * em_x, 0.25 * em_y)
        fig.__dict__.setdefault("_qz_page_labels", []).append(held)


def clear_labels_of_titles(fig: Any, *, again: bool = False) -> None:
    """After every panel of an Origin page is drawn (and the shared titles settled): a label that
    touches the axis title of ANY panel, not only its own frame's edge, stands over its own frame
    (``clear_page_label``'s ``avoid``). The titles' boxes are the real measured text boxes, in page
    fractions with a top-left origin; the screen measures the same boxes in pixels. ``again``
    (the page guard, after numbers have moved): a label never moves onto another label. A label the
    rule would put on or beside another panel, or on a page drawn smaller high above its own,
    takes the nearest free spot beside the frames."""
    labels = fig.__dict__.get("_qz_page_labels")  # kept: the page guard asks again
    if not labels:
        return
    renderer = fig.canvas.get_renderer()
    fig_w, fig_h = (float(v) for v in fig.get_size_inches())
    boxes: list[tuple[float, float, float, float]] = []
    for ax in fig.axes:
        for axis in (ax.xaxis, ax.yaxis):
            title = axis.label
            if not title.get_visible() or not title.get_text().strip():
                continue
            axis.get_tightbbox(renderer)  # lays the title out where it will be drawn
            b = title.get_window_extent(renderer)
            boxes.append(
                (
                    b.x0 / fig.dpi / fig_w,
                    1.0 - b.y1 / fig.dpi / fig_h,
                    b.width / fig.dpi / fig_w,
                    b.height / fig.dpi / fig_h,
                )
            )
    numbers = tick_number_boxes(fig, renderer)  # every panel's tick numbers, measured
    frames = [_px(ax, renderer) for ax in fig.axes if ax.get_visible() and ax.axison]
    small = reduction(fig) < 1.0  # there a label seldom has to go over a whole title
    late: list[tuple[Any, bool]] = []  # whether it has only run off the page
    for t, rect, w, h, band, gap in labels:
        x, y_up = t.get_position()
        here = (x, 1.0 - y_up, w, h)
        others = [_frac(o, fig, renderer) for o in fig.texts if o is not t and o.get_visible()]
        others = [o for o in others if not boxes_meet(here, o)]  # not to be newly landed on
        x2, y2 = clear_page_label(rect, x, 1.0 - y_up, w, h, band, gap, boxes)
        x2, y2 = clear_of_numbers(
            x2, y2, w, h, gap, numbers, boxes
        )  # then clear of every panel's numbers
        if any(boxes_meet((x2, y2, w, h), n) for n in numbers):  # no clear place beside them:
            x3, y3 = clear_page_label(rect, x2, y2, w, h, band, gap, [*boxes, *numbers])
            if not any(boxes_meet((x3, y3, w, h), n) for n in (*numbers, *others)):
                x2, y2 = x3, y3  # over its own frame, as for a label on a title
        lands = any(boxes_meet((x2, y2, w, h), o) for o in others)
        if again and lands:
            x2, y2 = x, 1.0 - y_up  # it stays rather than land on a label it was clear of
        there = (x2 * fig.bbox.width, (1.0 - y2 - h) * fig.bbox.height)
        moved = (*there, there[0] + w * fig.bbox.width, there[1] + h * fig.bbox.height)
        own = ((x2 - x) * fig.bbox.width, (1.0 - y2 - y_up) * fig.bbox.height)
        far = small and y2 < rect[1] - 2.0 * h - gap and y2 < 1.0 - y_up - 0.5 * h
        lost = leaves_home(moved, frames, _home(t, fig, frames), fig.bbox.width)
        lost = lost or (small and lands)
        if any(own) and (far or lost or _strays(moved, own, rect, frames, fig)):
            late.append((t, False))  # where it stood, then the nearest free spot
            continue
        if (x2, y2) != (x, 1.0 - y_up):
            t.set_position((x2, 1.0 - y2))
        if x2 < 0.0 or y2 < 0.0 or x2 + w > 1.0 or y2 + h > 1.0:
            late.append((t, True))
    if late:
        _back_on_page(fig, late, renderer, frames)


def _home(t: Any, fig: Any, frames: Sequence[Box]) -> frozenset[int]:
    """The panels of ``frames`` (px) the label ``t`` belongs to: by the corner Origin gave it."""
    corner = getattr(t, "qz_corner", None)
    if corner is None or not frames:
        return frozenset()
    return home_of((corner[0] * fig.bbox.width, (1.0 - corner[1]) * fig.bbox.height), frames)


def _lap(a: Box, b: Box) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def _strays(
    box: Box, by: tuple[float, float], rect: Sequence[float], frames: Sequence[Box], fig: Any
) -> bool:
    """Whether a label moved ``by`` (px) to ``box`` stands on a panel's frame it was clear of, not
    its own (``rect``, page fractions, top-left origin): there it would name the wrong panel."""
    dx, dy = by
    before = (box[0] - dx, box[1] - dy, box[2] - dx, box[3] - dy)
    left, bottom = rect[0] * fig.bbox.width, (1.0 - rect[1] - rect[3]) * fig.bbox.height
    return any(
        _lap(box, f) and not _lap(before, f)
        for f in frames
        if abs(f[0] - left) > 1.0 or abs(f[1] - bottom) > 1.0
    )


def _back_on_page(
    fig: Any, late: Sequence[tuple[Any, bool]], renderer: Any, frames: Sequence[Box] = ()
) -> None:
    """The export's frames keep less page margin than Origin's: a label past the edge of the page
    comes back onto it (the screen reserves that margin instead, ``framedLabelOutsets.ts``), to
    the nearest spot that covers no number, factor, title, legend or other label. For one that has
    only run off the page (True) a spot on its own plot, clear of the curves, is as good as any;
    else none on a plot (``frames``) unless it stood on one or nothing else is free."""
    moving = [t for t, _ in late]
    taken = [b for ax in fig.axes for b in axes_texts(ax, renderer)]
    taken += [b for b, t in ((_px(t, renderer), t) for t in fig.texts) if t not in moving]
    small = reduction(fig) < 1.0
    if small:
        taken += [_px(t, renderer) for ax in fig.axes for t in ax.texts if t.get_visible()]
    for ax in fig.axes:
        legend = ax.get_legend()
        if legend is not None and legend.get_visible():
            taken.append(_px(legend, renderer))
    page = (0.0, 0.0, float(fig.bbox.width), float(fig.bbox.height))
    gap = _GAP_PT / 72.0 * fig.dpi
    for t, off_page in late:
        box = _px(t, renderer)
        size = (box[2] - box[0], box[3] - box[1])
        home = _home(t, fig, frames)
        x, y, covers = free_spot((box[0], box[1]), size, page, taken, (), gap)
        there = not covers and _on_own(fig, (x, y, x + size[0], y + size[1]), frames, home)
        if small or not (off_page and there):
            x, y, _ = free_spot((box[0], box[1]), size, page, taken, frames, gap, small)
        if leaves_home((x, y, x + size[0], y + size[1]), frames, home, page[2]):
            # where it stood says nothing false, even over another text
            x, y = spot_at_home((box[0], box[1]), size, page, taken, frames, home, gap) or box[:2]
        at = t.get_position()
        t.set_position((at[0] + (x - box[0]) / page[2], at[1] + (y - box[1]) / page[3]))
        taken.append((x, y, x + size[0], y + size[1]))


def _on_own(fig: Any, box: Box, frames: Sequence[Box], home: frozenset[int]) -> bool:
    """Whether ``box`` (px) stands on the plot of its own panel only, and on nothing drawn there."""
    on = {i for i, f in enumerate(frames) if _lap(box, f)}
    at = Bbox.from_extents(*box)
    return bool(on) and on <= home and not (curve_hits(fig, at) or marker_hits(fig, at))


def _frac(artist: Any, fig: Any, renderer: Any) -> tuple[float, float, float, float]:
    """``artist``'s box in page fractions, (left, top, width, height)."""
    x0, y0, x1, y1 = _px(artist, renderer)
    w, h = float(fig.bbox.width), float(fig.bbox.height)
    return x0 / w, 1.0 - y1 / h, (x1 - x0) / w, (y1 - y0) / h


def boxes_meet(a: Sequence[float], b: Sequence[float]) -> bool:
    """Whether two (left, top, width, height) boxes overlap."""
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def _px(artist: Any, renderer: Any) -> Box:
    b = artist.get_window_extent(renderer)
    return float(b.x0), float(b.y0), float(b.x1), float(b.y1)
