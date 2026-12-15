"""The lines, arrows, rectangles and ellipses drawn on a .opju graph page (F-410 to F-415).

``opju_shape_records`` reads each object's unpacked header and body; this module puts them in the
layer's own DATA coordinates, so a shape moves with the data when the axis is zoomed or its range
changed, and keeps the style the file states. What a plot ``Shape`` cannot say is refused with its
reason (``drawn_shapes_refused``), never drawn as something else:

- **Direction.** The two points are in drawing order, so a sloped line has its true diagonal. An
  arrow has ONE head in the app: a head at the end is drawn as is, a head at the start is drawn
  with the two points swapped, a head at both ends is an arrow with ``head: "both"`` (the app
  draws a head at each end, plan item 56), no head is a
  line, and a curved arrow (four points) is refused as ``curve``. The head's TYPE 1 to 3 is not
  carried (one filled head: the pictures are too small to tell 2 and 3 from 1). Type 7 is a cross
  BAR (F-740, F-760): a line whose ends are bars only is a ``line`` with ``look`` ``hd`` and
  ``hk: "bar"`` (the popup's head shape); beside an arrowhead a bar is dropped, as one shape has
  one head shape.
- **Attach.** Data units pass through; layer fractions (attach 0, y from the
  top) go through the layer's axes (a log axis in log10 space); page fractions (attach 1) go
  through the page size and the layer's frame, and are refused as ``page`` without them.
- **The frame.** Origin draws an object unclipped, the plot clips at the frame. A line is cut to the
  frame, keeping its direction; an arrow whose HEAD lies outside it is refused (``head_outside``: a
  cut-off head is no arrow), one whose tail is outside is cut at the frame with the head intact; a
  rectangle is cut to the frame; an ellipse is drawn only whole (``ellipse_cut``); anything wholly
  outside is refused as ``outside``.
- **Style.** Colour (the header's ocolor), width (points) and
  dash (any line style but solid is drawn dashed: dotted and dashed are not told apart) are drawn.
  A rectangle or ellipse takes its fill colour (a clear colour when the file says none, as a
  shape's default fill is its stroke), its border width and colour, and the fill's transparency
  (header byte 111, a percentage). The app's one opacity covers the border too, so a translucent
  fill with a border draws the border as translucent.
- **Hidden objects** (bit 10 of header byte 40, F-415) are skipped: the hidden yellow box of a
  gadget covered the whole plot of ``Mott_Schottky`` ``Graph1`` and its data.
- A name that occurs twice in the window is refused as ``ambiguous``.

Pure library: bytes in, dicts out.
"""

from __future__ import annotations

import math
import re
from typing import Any

from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, ocolor_to_rgb
from quantized.io.origin_project.opju_curved_arrows import curved_arrow, sample_bezier
from quantized.io.origin_project.opju_shape_records import (
    ShapeObject,
    box_body,
    line_body,
    shape_objects,
)
from quantized.io.origin_project.opju_text_marks import Geometry

__all__ = ["REFUSED_KEY", "SHAPES_KEY", "drawn_shapes", "ocolor"]

SHAPES_KEY = "drawn_shapes"
REFUSED_KEY = "drawn_shapes_refused"
_NAME = re.compile(r"(Line|Arrow|Rect|Circle)\d*\Z")
_MAX = 256
_NO_FILL = 0xFFFFFFFC
_CLEAR = "#00000000"
_TOL = 1e-6
_ARROWHEADS = frozenset({1, 2, 3})  # the head types Origin's pictures show as arrowheads (F-740)
_BAR = 7  # the head type Origin's pictures show as a cross bar (F-740, F-760)


def ocolor(field: int) -> str | None:
    """``"#RRGGBB"`` of an Origin ocolor u32 (as ``curve_style_color``), ``None`` for automatic."""
    kind = field >> 24
    if kind == 0:
        return ocolor_to_rgb(field + 1) if field < len(ORIGIN_PALETTE) else None
    return ocolor_to_rgb(field) if kind == 1 else None


def _log(v: float, lo: float, hi: float, log: bool) -> tuple[float, float, float] | None:
    if not log:
        return v, lo, hi
    if v <= 0 or lo <= 0 or hi <= 0:
        return None
    return math.log10(v), math.log10(lo), math.log10(hi)


def _frac(v: float, lo: float, hi: float, log: bool) -> float | None:
    t = _log(v, lo, hi, log)
    if t is None or t[1] == t[2]:
        return None
    return (t[0] - t[1]) / (t[2] - t[1])


def _value(frac: float, lo: float, hi: float, log: bool) -> float | None:
    if log:
        if lo <= 0 or hi <= 0:
            return None
        return float(10 ** (math.log10(lo) + frac * (math.log10(hi) - math.log10(lo))))
    return lo + frac * (hi - lo)


def _to_frame(
    attach: int,
    pt: tuple[float, float],
    geometry: Geometry,
    page: tuple[int, int] | None,
) -> tuple[float, float] | None:
    """A point as ``(u, v)`` fractions of the layer frame, u from the left, v from the TOP."""
    axes, x_log, y_log, frame = geometry[:4]
    a, b = pt
    if attach == 2:
        u = _frac(a, axes[0], axes[1], x_log)
        w = _frac(b, axes[2], axes[3], y_log)
        return None if u is None or w is None else (u, 1.0 - w)
    if attach == 1:
        if page is None or frame is None:
            return None
        width, height = frame[2] - frame[0], frame[3] - frame[1]
        if width <= 0 or height <= 0:
            return None
        return (a * page[0] - frame[0]) / width, (b * page[1] - frame[1]) / height
    return a, b


def _to_data(uv: tuple[float, float], geometry: Geometry) -> tuple[float, float] | None:
    axes, x_log, y_log = geometry[:3]
    x = _value(uv[0], axes[0], axes[1], x_log)
    y = _value(1.0 - uv[1], axes[2], axes[3], y_log)
    return None if x is None or y is None else (x, y)


def _clip(
    p: tuple[float, float], q: tuple[float, float]
) -> tuple[tuple[float, float], tuple[float, float], float, float] | None:
    """The part of the segment ``p`` to ``q`` inside the unit frame (Liang-Barsky), with the
    parameters ``t0`` and ``t1`` of its ends, or ``None`` when no part is inside."""
    t0, t1 = 0.0, 1.0
    dx, dy = q[0] - p[0], q[1] - p[1]
    for pk, qk in (
        (-dx, p[0] + _TOL),
        (dx, 1 + _TOL - p[0]),
        (-dy, p[1] + _TOL),
        (dy, 1 + _TOL - p[1]),
    ):
        if pk == 0:
            if qk < 0:
                return None
            continue
        t = qk / pk
        if pk < 0:
            t0 = max(t0, t)
        else:
            t1 = min(t1, t)
        if t0 > t1:
            return None
    a = (p[0] + t0 * dx, p[1] + t0 * dy)
    b = (p[0] + t1 * dx, p[1] + t1 * dy)
    return a, b, t0, t1


def _line(
    obj: ShapeObject,
    geometry: Geometry,
    page: tuple[int, int] | None,
) -> tuple[dict[str, Any] | None, str]:
    body = line_body(obj.body)
    if body is None:
        if (arc := curved_arrow(obj.body)) is not None:
            return _curve(obj, arc, geometry, page)
        return None, "curve" if len(obj.body) == 120 and obj.body[0] & 0x0F > 2 else "undecoded"
    start, end = (code in _ARROWHEADS for code in (body.head_start, body.head_end))
    bars = not (start or end) and _BAR in (body.head_start, body.head_end)
    if bars:  # a line with bars only: the bar's ends stand in for the arrowhead's
        start, end = body.head_start == _BAR, body.head_end == _BAR
    both = start and end  # the shape popup draws a head at each end
    pts = (body.xs, body.ys)
    p = _to_frame(obj.attach, (pts[0][0], pts[1][0]), geometry, page)
    q = _to_frame(obj.attach, (pts[0][1], pts[1][1]), geometry, page)
    if p is None or q is None:
        return None, "log" if obj.attach != 1 else "page"
    if start and not both:  # one head is at the end: swap the points
        p, q = q, p
    if abs(p[0] - q[0]) < _TOL and abs(p[1] - q[1]) < _TOL:
        return None, "empty"
    cut = _clip(p, q)
    if cut is None:
        return None, "outside"
    a, b, t0, t1 = cut
    arrow = (start or end) and not bars
    if (start or end) and (t1 < 1.0 - _TOL or (both and t0 > _TOL)):
        return None, "head_outside"
    da, db = _to_data(a, geometry), _to_data(b, geometry)
    if da is None or db is None:
        return None, "log"
    shape: dict[str, Any] = {
        "kind": "arrow" if arrow else "line",
        "name": obj.name,
        "x1": da[0],
        "y1": da[1],
        "x2": db[0],
        "y2": db[1],
    }
    colour = ocolor(obj.colour)
    if colour:
        shape["stroke"] = colour
    if body.width > 0:
        shape["width"] = body.width
    if body.style:
        shape["dash"] = True
    if bars:
        shape["look"] = {"hd": "se" if both else "e", "hk": "bar"}
    elif both:
        shape["head"] = "both"
    return shape, ""


def _curve(
    obj: ShapeObject,
    arc: Any,
    geometry: Geometry,
    page: tuple[int, int] | None,
) -> tuple[dict[str, Any] | None, str]:
    """A curved arrow as the app's smooth line through 24 points of its Bezier (F-1006). The
    control points go to the layer's frame first, so a log axis bends it as it bends the page."""
    ends = [(code in _ARROWHEADS) for code in (arc.head_start, arc.head_end)]
    frame_pts = [
        _to_frame(obj.attach, (x, y), geometry, page) for x, y in zip(arc.xs, arc.ys, strict=True)
    ]
    if any(p is None for p in frame_pts):
        return None, "log" if obj.attach != 1 else "page"
    pts = sample_bezier([p for p in frame_pts if p is not None])
    if any(not (-_TOL <= u <= 1 + _TOL and -_TOL <= v <= 1 + _TOL) for u, v in pts):
        return None, "head_outside" if any(ends) else "outside"
    data = [_to_data(p, geometry) for p in pts]
    if any(d is None for d in data):
        return None, "log"
    shape: dict[str, Any] = {
        "kind": "curve",
        "name": obj.name,
        "pts": [[d[0], d[1]] for d in data if d is not None],
        "x1": data[0][0],  # type: ignore[index]
        "y1": data[0][1],  # type: ignore[index]
        "x2": data[-1][0],  # type: ignore[index]
        "y2": data[-1][1],  # type: ignore[index]
    }
    if colour := ocolor(obj.colour):
        shape["stroke"] = colour
    if arc.width > 0:
        shape["width"] = arc.width
    if arc.style:
        shape["dash"] = True
    if any(ends):
        shape["look"] = {"hd": "se" if all(ends) else "s" if ends[0] else "e"}
    return shape, ""


def _box(
    obj: ShapeObject,
    geometry: Geometry,
    page: tuple[int, int] | None,
    ellipse: bool,
) -> tuple[dict[str, Any] | None, str]:
    body = box_body(obj.body)
    if body is None:
        return None, "undecoded"
    if obj.attach == 2:
        return None, "box_data"
    p = _to_frame(obj.attach, (body.left, body.top), geometry, page)
    q = _to_frame(obj.attach, (body.left + body.width, body.top + body.height), geometry, page)
    if p is None or q is None:
        return None, "page"
    u0, u1 = max(min(p[0], q[0]), 0.0), min(max(p[0], q[0]), 1.0)
    v0, v1 = max(min(p[1], q[1]), 0.0), min(max(p[1], q[1]), 1.0)
    if u1 - u0 <= _TOL or v1 - v0 <= _TOL:
        return None, "outside"
    cut = abs((u1 - u0) - abs(q[0] - p[0])) > _TOL or abs((v1 - v0) - abs(q[1] - p[1])) > _TOL
    if ellipse and cut:
        return None, "ellipse_cut"
    da, db = _to_data((u0, v0), geometry), _to_data((u1, v1), geometry)
    if da is None or db is None:
        return None, "log"
    shape: dict[str, Any] = {
        "kind": "ellipse" if ellipse else "rect",
        "name": obj.name,
        "x1": da[0],
        "y1": da[1],
        "x2": db[0],
        "y2": db[1],
        "opacity": 1.0,
    }
    if body.fill != _NO_FILL and 0 < obj.shade < 100:
        shape["opacity"] = round(
            1.0 - obj.shade / 100.0, 2
        )  # header byte 111: fill transparency, percent
    if body.fill == _NO_FILL:
        shape["fill"] = (
            _CLEAR  # the shape's default fill is its stroke: say "none" with a clear colour
        )
    else:
        fill = ocolor(body.fill)
        if fill is None:
            return None, "undecoded"
        shape["fill"] = fill
    colour = _CLEAR if obj.colour == _NO_FILL else ocolor(obj.colour)
    if colour:
        shape["stroke"] = colour
    if body.border > 0:
        shape["width"] = body.border
    return shape, ""


def drawn_shapes(
    b: bytes,
    start: int,
    end: int,
    geometry: Geometry | None,
    page: tuple[int, int] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """``(shapes, refused)`` of the layer window ``b[start:end)`` (module docstring)."""
    refused: dict[str, int] = {}
    shapes: list[dict[str, Any]] = []

    def refuse(why: str) -> None:
        refused[why] = refused.get(why, 0) + 1

    objs = [o for o in shape_objects(b, start, end) if _NAME.match(o.name)]
    seen: dict[str, int] = {}
    for o in objs:
        seen[o.name] = seen.get(o.name, 0) + 1
    for o in objs:
        if o.hidden:
            continue
        if seen[o.name] > 1:
            refuse("ambiguous")
            continue
        if geometry is None:
            refuse("axes")
            continue
        kind = _NAME.match(o.name)
        assert kind is not None
        if kind.group(1) in ("Line", "Arrow"):
            shape, why = _line(o, geometry, page)
        else:
            shape, why = _box(o, geometry, page, kind.group(1) == "Circle")
        if shape is None:
            refuse(why)
        elif len(shapes) >= _MAX:
            refuse("many")
        else:
            shapes.append(shape)
    return shapes, refused
