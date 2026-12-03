"""The lines a scientist drew on a ``.opju`` graph page, as plot shapes (F-410 to F-415).

``opju_shape_records`` reads each ``Line*`` object's end points; this module decides which are drawn
and puts them in the layer's own DATA coordinates, so the shape moves with the data when the axis is
zoomed or its range changed. Everything not proven is left out and counted, never guessed:

- **Only a horizontal or a vertical line is drawn.** Origin's box says how far a line reaches, not
  which diagonal a sloped one runs along, and the corpus holds no Origin picture of one (F-411). A
  line whose two ends differ in both coordinates is refused as ``sloped``; every ``Arrow*`` is
  refused as ``arrow`` (its head end is not decoded). ``Rect*`` / ``Circle*`` are refused as
  ``box`` (their geometry decodes, their ATTACH mode does not: F-412).
- **Attach modes.** Data units pass through. A layer fraction (attach 0, y from the top) is mapped
  through the layer's axes (a log axis in log10 space, as the text notes are). A fraction of the
  PAGE (attach 1) goes through the page size and the layer's frame first; with no page size or
  frame it is refused as ``page``.
- **The frame.** A drawn line is clipped at the plot frame, which Origin does not do: the constant
  coordinate of the line must lie inside the axis range (``outside`` otherwise) and the along-axis
  ends are clamped to it, so the part inside the frame is exactly Origin's and nothing is invented
  outside. A log axis with a non-positive value is refused as ``log``.
- **Hidden objects** (the rectangle record's hidden flag, F-214) and names that occur twice in the
  window are skipped, as the text objects are.

Style (colour, width, dash) is not decoded: the line takes the plot's own annotation ink.

Pure library: bytes in, dicts out.
"""

from __future__ import annotations

import math
import re
from typing import Any

from quantized.io.origin_project.opju_figure_text import _object_headers
from quantized.io.origin_project.opju_shape_records import line_record
from quantized.io.origin_project.opju_text_frames import _visible
from quantized.io.origin_project.opju_text_marks import Geometry

__all__ = ["REFUSED_KEY", "SHAPES_KEY", "drawn_shapes"]

SHAPES_KEY = "drawn_shapes"
REFUSED_KEY = "drawn_shapes_refused"
_LINE = re.compile(r"Line\d*\Z")
_OTHER = {"Arrow": "arrow", "Rect": "box", "Circle": "box"}
_OTHER_NAME = re.compile(r"(Arrow|Rect|Circle)\d*\Z")
_MAX = 256
_EPS = 1e-9


def _same(a: float, b: float) -> bool:
    return abs(a - b) <= _EPS * max(1.0, abs(a), abs(b))


def _axis_value(frac: float, lo: float, hi: float, log: bool) -> float | None:
    """The data value at ``frac`` of the axis (``frac_to_data``'s one-axis rule)."""
    if log and (lo <= 0 or hi <= 0):
        return None
    if log:
        return float(10 ** (math.log10(lo) + frac * (math.log10(hi) - math.log10(lo))))
    return lo + frac * (hi - lo)


def _to_data(
    attach: int,
    pts: tuple[tuple[float, float], tuple[float, float]],
    geometry: Geometry,
    page: tuple[int, int] | None,
) -> tuple[tuple[float, float], tuple[float, float]] | None:
    """The two end points in data units, or ``None`` (module docstring: ``page`` / ``log``)."""
    axes, x_log, y_log, frame = geometry
    if attach == 2:
        return pts
    out: list[tuple[float, float]] = []
    for a, b in pts:
        if attach == 1:
            if page is None or frame is None:
                return None
            width, height = frame[2] - frame[0], frame[3] - frame[1]
            if width <= 0 or height <= 0:
                return None
            a, b = (a * page[0] - frame[0]) / width, (b * page[1] - frame[1]) / height
        x = _axis_value(a, axes[0], axes[1], x_log)
        y = _axis_value(1.0 - b, axes[2], axes[3], y_log)
        if x is None or y is None:
            return None
        out.append((x, y))
    return out[0], out[1]


def _inside(v: float, lo: float, hi: float) -> bool:
    a, b = min(lo, hi), max(lo, hi)
    pad = 1e-6 * (b - a)
    return a - pad <= v <= b + pad


def _within(p: float, q: float, lo: float, hi: float) -> tuple[float, float] | None:
    """The part of the segment ``p`` to ``q`` that lies in the axis range, in the segment's own
    direction, or ``None`` when no part does (a line wholly past the frame draws nothing)."""
    a, b = min(lo, hi), max(lo, hi)
    s0, s1 = min(p, q), max(p, q)
    if s1 < a or s0 > b:
        return None
    c0, c1 = max(s0, a), min(s1, b)
    return (c0, c1) if p <= q else (c1, c0)


def drawn_shapes(
    b: bytes,
    start: int,
    end: int,
    geometry: Geometry | None,
    page: tuple[int, int] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """``(shapes, refused)`` of the layer window ``b[start:end)``.

    ``shapes`` are ``{"kind": "line", "name", "x1", "y1", "x2", "y2"}`` in the layer's data units;
    ``refused`` counts the objects left out by reason (module docstring).
    """
    refused: dict[str, int] = {}
    shapes: list[dict[str, Any]] = []

    def refuse(why: str) -> None:
        refused[why] = refused.get(why, 0) + 1

    headers = _object_headers(b, start, end)
    names = [n for _, n in headers]
    for pos, name in headers:
        if names.count(name) != 1:
            continue
        if _OTHER_NAME.match(name):
            if _visible(b, pos):
                refuse(_OTHER[name.rstrip("0123456789")])
            continue
        if not _LINE.match(name) or not _visible(b, pos):
            continue
        rec = line_record(b, pos, len(name))
        if rec is None:
            refuse("undecoded")
            continue
        if geometry is None:
            refuse("axes")
            continue
        vertical = _same(rec.x1, rec.x2)
        if vertical and _same(rec.y1, rec.y2):
            refuse("empty")
            continue
        if not (vertical or _same(rec.y1, rec.y2)):
            refuse("sloped")
            continue
        pts = _to_data(rec.attach, ((rec.x1, rec.y1), (rec.x2, rec.y2)), geometry, page)
        if pts is None:
            refuse("log" if rec.attach != 1 else "page")
            continue
        (x1, y1), (x2, y2) = pts
        ax = geometry[0]
        if vertical and _inside(x1, ax[0], ax[1]):
            ends = _within(y1, y2, ax[2], ax[3])
            y1, y2 = ends if ends else (y1, y2)
        elif not vertical and _inside(y1, ax[2], ax[3]):
            ends = _within(x1, x2, ax[0], ax[1])
            x1, x2 = ends if ends else (x1, x2)
        else:
            ends = None
        if ends is None:
            refuse("outside")
            continue
        if len(shapes) >= _MAX:
            refuse("many")
            continue
        shapes.append({"kind": "line", "name": name, "x1": x1, "y1": y1, "x2": x2, "y2": y2})
    return shapes, refused
