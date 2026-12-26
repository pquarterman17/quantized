"""Where an app-placed legend may stand on an x-break row, and what it must keep clear of.

``figure_legend_fit._fit_app_placed`` moves the legend of an x-break row (drawn at the best
corner of its last segment) when a curve, a symbol or a layer is under its names;
:func:`find_spot` says where to. Pure layer: matplotlib objects in, numbers out (display
pixels, y up).
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
from matplotlib.figure import Figure
from matplotlib.legend import Legend
from matplotlib.path import Path
from matplotlib.transforms import Bbox

from quantized.calc.figure_ink_hits import marker_hits
from quantized.calc.figure_legend_above import restore_rows, row_major
from quantized.calc.figure_note_hits import obstacle_hits
from quantized.calc.figure_reduction import reduction

__all__ = [
    "ANCHORS", "find_spot", "line_hits", "name_hits", "outside", "reflow", "row_frame", "spot_op",
]

# a legend corner as a point in its host's axes, a little inside the frame
ANCHORS = {
    "upper right": (0.98, 0.98), "upper left": (0.02, 0.98), "lower right": (0.98, 0.02),
    "lower left": (0.02, 0.02), "upper center": (0.5, 0.98), "lower center": (0.5, 0.02),
}
SCALES = (1.0, 0.9, 0.8, 0.7)  # the text sizes tried, as for an ordinary legend that does not fit


def line_hits(fig: Figure, bb: Any) -> int:
    """How many drawn lines of ANY length (two points up) pass through ``bb``: an x-break
    segment of a short series has only a few, and a curve through a legend name is as bad on it."""
    box = Bbox.from_extents(bb.x0, bb.y0, bb.x1, bb.y1)
    n = 0
    for ax in fig.axes:
        for ln in ax.lines:
            if not getattr(ln, "_qz_shown", ln.get_visible()):
                continue
            if ln.get_linestyle() in ("None", "", " "):
                continue
            pts = np.asarray(ln.get_transform().transform(np.ma.filled(ln.get_xydata(), np.nan)))
            ok = np.isfinite(pts).all(axis=1)
            n += bool(ok.sum() >= 2 and Path(pts[ok]).intersects_bbox(box, filled=False))
    return n


def name_hits(fig: Figure, leg: Legend) -> int:
    """Curves and symbols under the legend's NAMES (its frame and handles may touch one)."""
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    return sum(
        line_hits(fig, t.get_window_extent(rend)) + marker_hits(fig, t.get_window_extent(rend))
        for t in leg.get_texts()
    )


def row_frame(fig: Figure, hi: int, row: Any, rend: Any) -> Any:
    """Where a legend anchored in segment ``hi`` may reach: the whole row's frame (a narrowed
    segment is narrower than its legend), else its own axes'."""
    own = fig.axes[hi].get_window_extent(rend)
    if not row:
        return own
    boxes = [a.get_window_extent(rend) for a in row]
    return Bbox.from_extents(min(b.x0 for b in boxes), own.y0, max(b.x1 for b in boxes), own.y1)


def outside(bb: Any, frame: Any, page: Any) -> bool:
    inside = (
        bb.x0 >= frame.x0 - 1 and bb.x1 <= frame.x1 + 1 and bb.y0 >= frame.y0 - 1
    ) and bb.y1 <= frame.y1 + 1
    on_page = bb.x0 >= -0.5 and bb.y0 >= -0.5 and bb.x1 <= page.x1 + 0.5 and bb.y1 <= page.y1 + 0.5
    return not (inside and on_page)


def reflow(leg: Legend, size: float, ncol: int) -> None:
    """The legend's boxes laid out again at ``size`` points in ``ncol`` columns, in place (the
    legend keeps its owner, its frame and whatever draws it)."""
    labels = [t.get_text() for t in leg.get_texts()]
    handles = list(leg.legend_handles)
    if getattr(leg, "_qz_by_row", False):  # a row-by-row legend: the given order, for ``ncol``
        was = int(leg._ncols)  # type: ignore[attr-defined]
        handles = row_major(restore_rows(handles, was), ncol)
        labels = row_major(restore_rows(labels, was), ncol)
    old = float(leg._fontsize)  # type: ignore[attr-defined]
    title = leg.get_title()
    tsize = float(title.get_fontsize()) * size / old
    leg.prop.set_size(size)
    leg._fontsize = size  # type: ignore[attr-defined]
    leg._ncols = ncol  # type: ignore[attr-defined]
    names = {t.get_text(): t for t in leg.get_texts()}
    leg._init_legend_box(handles, labels, True)  # type: ignore[attr-defined]
    placed = getattr(leg, "_qz_above", None) is not None or hasattr(leg, "_qz_spot")
    small = reduction(leg.get_figure()) < 1.0  # an empty line would cover the panel's letter
    if placed or small or title.get_text():
        # the new box's title is blank and shown: it would drop a real one, and add a line (an
        # automatic legend without a title keeps that line, as it was always fitted)
        leg.set_title(title.get_text())  # hides the box again when there is none
        _same_look(leg.get_title(), title, tsize)
    else:
        leg.get_title().set_fontsize(tsize)
    for text in leg.get_texts():  # each name keeps its colour, weight and family
        before = names.get(text.get_text())
        if before is not None:  # and, placed, its share of the box's size (a page scales its text)
            now = float(before.get_fontsize()) * size / old if placed else size
            _same_look(text, before, now)


def _same_look(text: Any, was: Any, size: float) -> None:
    font, had = text.get_fontproperties(), was.get_fontproperties()
    ways = ("get_family", "get_weight", "get_style")
    if any(getattr(font, w)() != getattr(had, w)() for w in ways):
        text.set_fontproperties(had.copy())  # not update_from: that moves it
    if text.get_color() != was.get_color():
        text.set_color(was.get_color())
    if abs(float(text.get_fontsize()) - size) > 1e-6:
        text.set_fontsize(size)


def spot_op(
    ai: int, hi: int, loc: str, size: float, ncol: int
) -> Callable[[Figure], None]:
    """An operation putting axes ``ai``'s legend, at ``size`` points, at corner ``loc`` of axes
    ``hi``."""

    def op(fig: Figure) -> None:
        leg = fig.axes[ai].get_legend()
        assert leg is not None
        if float(leg._fontsize) != size:  # type: ignore[attr-defined]
            reflow(leg, size, ncol)
        leg.set_loc(loc)  # type: ignore[arg-type]
        leg.set_bbox_to_anchor(ANCHORS[loc], transform=fig.axes[hi].transAxes)

    return op


def find_spot(
    fig: Figure, ai: int, hosts: list[int], row: Any
) -> tuple[int, str, float, int] | None:
    """Where axes ``ai``'s legend covers least: (host, corner, size, columns), or None when every
    corner of ``hosts`` is off the frame or over a layer. In order: the whole box touches nothing
    (full size, then the text down to 70 %, the ``figure_legend_fit`` limit); only the names are
    clear; else the fewest curves under the names. The legend itself is left as it was."""
    leg = fig.axes[ai].get_legend()
    assert leg is not None
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    size, ncol = float(leg._fontsize), int(getattr(leg, "_ncols", 1))  # type: ignore[attr-defined]
    full = float(leg.__dict__.setdefault("_qz_full_size", size))  # a second fit never shrinks twice
    loc0, anchor0 = leg._loc, leg._bbox_to_anchor  # type: ignore[attr-defined]
    best: tuple[tuple[int, int], tuple[int, str, float, int]] | None = None
    for scale in SCALES:
        for hi in hosts:
            for loc in ANCHORS:
                spot = (hi, loc, full * scale, ncol)
                spot_op(ai, *spot)(fig)
                box = leg.get_window_extent(rend)
                if outside(box, row_frame(fig, hi, row, rend), fig.bbox):
                    continue
                if obstacle_hits(fig, box) >= 1:
                    continue
                key = (name_hits(fig, leg), line_hits(fig, box) + marker_hits(fig, box))
                if best is None or key < best[0]:
                    best = (key, spot)
                if key == (0, 0):
                    break
            if best is not None and best[0] == (0, 0):
                break
        if best is not None and best[0] == (0, 0):
            break
    if float(leg._fontsize) != size:  # type: ignore[attr-defined]
        reflow(leg, size, ncol)
    leg._loc, leg._bbox_to_anchor = loc0, anchor0  # type: ignore[attr-defined]
    return best[1] if best is not None else None
