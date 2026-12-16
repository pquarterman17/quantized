"""Keep an imported arrow or line on its note when the note's text is fixed-size (F-1215).

Origin draws a callout arrow from the edge of a note's box. With the note's text FIXED
(``figure_origin_text``) the box is smaller than Origin's, so a tail that lay on or inside the
ORIGINAL box now starts in empty space. :func:`attach_end` moves such an end to the new box; the end
that points at data never moves. The screen's twin is ``lib/originNoteAttach.ts``; both read
``tests/fixtures/wire/note_attach.json``. Boxes are ``(left, top, width, height)``, y DOWN.

Pure layer (the figure pass below only reads artists and rewrites shape dicts).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

__all__ = ["TOL_EM", "attach_end", "attach_shapes", "scaled_box"]

Point = tuple[float, float]
Box = tuple[float, float, float, float]
#: An end this far (in ems of the note's ORIGINAL size) outside the original box is still on it.
TOL_EM = 0.4


def scaled_box(box: Box, anchor: Point, k: float) -> Box:
    """``box`` scaled by ``k`` about ``anchor``: the note's box at another text size (the anchor
    is the point the box is placed by, so it does not move)."""
    left, top, w, h = box
    return (anchor[0] + (left - anchor[0]) * k, anchor[1] + (top - anchor[1]) * k, w * k, h * k)


def _inside(p: Point, b: Box, tol: float) -> bool:
    return b[0] - tol <= p[0] <= b[0] + b[2] + tol and b[1] - tol <= p[1] <= b[1] + b[3] + tol


def _first_hit(a: Point, b: Point, box: Box) -> Point | None:
    """Where the segment ``a`` -> ``b`` first meets the box edge, going from ``a``; else None."""
    best: tuple[float, Point] | None = None
    dx, dy = b[0] - a[0], b[1] - a[1]
    left, top, right, bottom = box[0], box[1], box[0] + box[2], box[1] + box[3]
    for edge, (lo, hi), vertical in (
        (left, (top, bottom), True),
        (right, (top, bottom), True),
        (top, (left, right), False),
        (bottom, (left, right), False),
    ):
        d = dx if vertical else dy
        if d == 0:
            continue
        t = ((edge - a[0]) / dx) if vertical else ((edge - a[1]) / dy)
        if not 0.0 <= t <= 1.0:
            continue
        cross = a[1] + t * dy if vertical else a[0] + t * dx
        if lo - 1e-9 <= cross <= hi + 1e-9 and (best is None or t < best[0]):
            best = (t, (edge, cross) if vertical else (cross, edge))
    return best[1] if best else None


def _nearest_edge(p: Point, box: Box) -> Point:
    left, top, right, bottom = box[0], box[1], box[0] + box[2], box[1] + box[3]
    x, y = min(max(p[0], left), right), min(max(p[1], top), bottom)
    if left < p[0] < right and top < p[1] < bottom:  # inside: the nearest of the four edges
        d = sorted((p[0] - left, right - p[0], p[1] - top, bottom - p[1]))[0]
        if d == p[0] - left:
            return (left, p[1])
        if d == right - p[0]:
            return (right, p[1])
        return (p[0], top) if d == p[1] - top else (p[0], bottom)
    return (x, y)


def _level(a: Point, b: Point) -> bool:
    return abs(a[1] - b[1]) <= 1e-6 * max(1.0, abs(a[1]))


def attach_end(end: Point, other: Point, old: Box, new: Box, tol: float) -> Point | None:
    """Where the end ``end`` of a line goes when the note's box shrinks from ``old`` to ``new``:
    None when the end was not on the old box (within ``tol``): it is not attached to this note.
    Else the point where the line from the far end ``other`` first meets the new box (so the line
    never crosses the note's text), or, when it misses the box, the nearest new-edge point. A LEVEL
    line (the same height at both ends) takes HALF the tolerance: a callout's tail meets the box
    (the attach pages measure 0 to 0.18 em off it) while a swatch stands a gap from its note (XRD
    Graph4's hand-built legend row, 0.26 em) and is left where Origin put it (F-1222)."""
    if not _inside(end, old, tol / 2 if _level(end, other) else tol):
        return None
    return _first_hit(other, end, new) or _nearest_edge(end, new)


def attach_shapes(fig: Any, ax: Any, shapes: Sequence[Mapping[str, Any]] | None) -> Any:
    """``shapes`` (arrows and lines, data units) with each end that lay on a fixed-size imported
    note's original box moved to its new box. Only a note tagged ``_qz_old_pt`` (the size Origin
    states times the page scale) takes part; the list keeps its length and order."""
    notes = [
        n
        for n in ax.texts
        if getattr(n, "_qz_corner", False) and getattr(n, "_qz_old_pt", None) and n.get_visible()
    ]
    if not shapes or not notes:
        return shapes
    renderer = fig.canvas.get_renderer()
    height = float(fig.bbox.height)
    px_pt = fig.dpi / 72.0
    boxes: list[tuple[Box, Box, float]] = []
    for n in notes:
        patch = n.get_bbox_patch()
        e = (patch or n).get_window_extent(renderer)
        ax_, ay_ = ax.transData.transform(n.xy)
        anchor = (float(ax_), height - float(ay_))
        new = (float(e.x0), height - float(e.y1), float(e.width), float(e.height))
        k = float(n._qz_old_pt) / max(float(n.get_fontsize()), 1e-6)
        boxes.append((scaled_box(new, anchor, k), new, float(n._qz_old_pt) * px_pt))
    out: list[Any] = []
    inv = ax.transData.inverted()
    for sh in shapes:
        if sh.get("kind") not in ("arrow", "line") or sh.get("anchor") == "page" or sh.get("pts"):
            out.append(sh)
            continue
        try:
            raw = [float(sh[k]) for k in ("x1", "y1", "x2", "y2")]
        except (KeyError, TypeError, ValueError):
            out.append(sh)
            continue
        p = [ax.transData.transform((raw[0], raw[1])), ax.transData.transform((raw[2], raw[3]))]
        pts = [(float(q[0]), height - float(q[1])) for q in p]
        moved = list(pts)
        for i in (0, 1):
            hits = [
                (old[2] * old[3], attach_end(pts[i], pts[1 - i], old, new, TOL_EM * em))
                for old, new, em in boxes
                if _inside(pts[i], old, TOL_EM * em)
            ]
            hits = [h for h in hits if h[1] is not None]
            if hits:
                moved[i] = min(hits, key=lambda h: h[0])[1]  # type: ignore[assignment]
        if moved == pts:
            out.append(sh)
            continue
        new_ends: dict[str, float] = {}
        for i, (kx, ky) in enumerate((("x1", "y1"), ("x2", "y2"))):
            if moved[i] != pts[i]:  # an end that did not move keeps its own numbers, exactly
                x, y = inv.transform((moved[i][0], height - moved[i][1]))
                new_ends[kx], new_ends[ky] = float(x), float(y)
        out.append({**sh, **new_ends})
    return out
