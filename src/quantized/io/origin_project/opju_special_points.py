"""Single points Origin draws with their own look, ``.opju`` (F-1677).

Origin lets one data point of a plot carry its own symbol, size and colour. The layer keeps each
as an object named ``Style``, ``Style1``, ... of header type 71 (``opju_shape_records`` header:
bit ``0x10`` of offset 40 = hidden). Its body, 427 or 431 bytes unpacked, holds

* offset 0, u32: the plot's 0-based number in the layer;
* offset 4, u32: the 0-based worksheet row of the point;
* the plot record's own symbol fields, 9 bytes lower than there (``curve_style_color``): line width
  12, symbol kind 14, interior 15, symbol size 16 (u16, 1/500 pt);
* the record's colour fields, 44 bytes lower: body fill 258, symbol colour 262, line colour 318.

Judged against Origin (COM ``layer.obj.x / .y`` of every ``Style`` object outside sparklines): the
row names the point's own X and Y on every line, scatter and line + symbol plot read. On columns,
bars and pies the object sits on the bar's middle: those are only named.

A plot the app draws as a plain LINE has no symbol, so the point is missing there: it becomes one
more curve of the same columns, limited to its row (``rows``). On any other plot the point is
drawn already, with the look of its curve: ``point_looks_not_drawn`` says so.

Pure library: bytes in, plain structures out.
"""

from __future__ import annotations

import re
import struct
from collections.abc import Iterator, Mapping, Sequence
from typing import Any, NamedTuple

from quantized.io.origin_project.curve_style_color import ocolor_to_rgb, symbol_shape
from quantized.io.origin_project.opju_shape_records import object_blocks

__all__ = [
    "NOT_DRAWN",
    "TREATMENT",
    "SpecialPoint",
    "draw_special_points",
    "note_special_points",
    "special_points",
]

NOT_DRAWN = "point_looks_not_drawn"  # figure: single points with a look of their own, not drawn
POINTS = "_points"  # curve, while the import runs: its special points (never sent)

_NAME = re.compile(rb"[\x05-\x08](Style\d*)(?=[\xa1-\xa4]\x01)")
_TYPE = 71
_BODY_SIZES = (427, 431)
_HEADER_REACH = 160  # the packed header is at most this long before the name's end
_AUTO = 0xFFFFFFF7
_SOLID = 0
_PT500_MAX = 50_000
# What a mark does with each key of its curve. Every key of ``opju_second_axis_fields.CURVE_FIELDS``
# is in one of the three (tested); a key in none of them leaves the point named, not drawn.
PLACE = "where the curve is drawn: the mark takes it"
LOOK = "how the line looks, or drawn once by the line itself: the mark has its own or none"
MOVES = "the drawn point is not (x, y) of its row: the point is only named"
TREATMENT: dict[str, str] = {
    k: how
    for how, keys in {
        PLACE: "book x y xRecorded yOffset secondY",
        LOOK: """color colorBy connect dataLabels dropColor dropLines dropWidth errBand fillBetween
            lineFillNotDrawn lineStyle lineWidth markerAlpha markerEdge markerEdgeWidth markerFill
            markerFillColor markerInterior rows sizeBy style symbol symbolSize xErr xErrMinus
            xErrPlus yErr yErrMinus yErrPlus""",
        MOVES: """barAlpha barByPoint barCluster barEdge barEdgeWidth barFill barGradient barPattern
            barPatternColor barPatternWidth barSide barStack boxAlpha boxEdge boxEdgeWidth boxFill
            function histBins plotGroup plotType rowFilter vector xRows xStart xStep""",
    }.items()
    for k in keys.split()
}
_ON_THE_DATA = ("area", "step", "step_pre", "step_mid")  # plot types whose points are at (x, y)


class SpecialPoint(NamedTuple):
    """One individually edited data point of a layer."""

    plot: int
    row: int
    hidden: bool
    body: bytes


def special_points(b: bytes, start: int, end: int) -> Iterator[SpecialPoint | None]:
    """The special points of ``b[start:end)``; ``None`` for one whose record is not read."""
    for m in _NAME.finditer(b, start, end):
        name = m.group(1)
        for _, head, body, _ in object_blocks(
            b, max(start, m.start() - _HEADER_REACH), m.start(), (_TYPE,), _BODY_SIZES, stop=end
        ):
            if head[70 : 71 + len(name)] == name + b"\0":
                plot, row = struct.unpack_from("<II", body)
                yield SpecialPoint(plot, row, bool(head[40] & 0x10), body)
                break
        else:
            yield None


def _colour(body: bytes, base: object) -> str | None:
    """The mark's colour: its symbol colour, for "auto" its line colour, for "auto" the plot's."""
    for off in (262, 318):
        field = int(struct.unpack_from("<I", body, off)[0])
        if field != _AUTO:
            kind = field >> 24
            return ocolor_to_rgb(field + 1 if kind == 0 else field) if kind in (0, 1) else None
    return base if isinstance(base, str) else None


def _stays(key: str, value: object) -> bool:
    """Whether ``key`` of a curve leaves each point at the x and y of its own row."""
    if key == "plotType":
        return value in _ON_THE_DATA
    return TREATMENT.get(key) in (PLACE, LOOK)


def _fills_past_the_end(curves: Sequence[Mapping[str, Any]]) -> bool:
    """Does a band fill to a plot by its place, past the last curve: a mark there would be it?"""
    fills = ((i, c.get("fillBetween")) for i, c in enumerate(curves))
    return any(
        fill and not fill.get("partner") and i + max(fill.get("offset") or 1, 1) >= len(curves)
        for i, fill in fills
    )


def _mark(point: SpecialPoint, curve: Mapping[str, Any]) -> dict[str, Any] | None:
    """The one-row curve that draws ``point`` on the line ``curve``, or ``None``."""
    body = point.body
    shape = symbol_shape(body[14])
    size = struct.unpack_from("<H", body, 16)[0]
    fill = struct.unpack_from("<I", body, 258)[0]
    colour = _colour(body, curve.get("color"))
    rows = curve.get("rows") or {"from": 0, "to": point.row}
    if (
        curve.get("style") != "line"
        or not all(_stays(k, v) for k, v in curve.items() if k != POINTS)
        or not shape
        or body[15] != _SOLID
        or fill != _AUTO
        or not 0 < size <= _PT500_MAX
        or colour is None
        or not rows["from"] <= point.row <= rows["to"]
    ):
        return None
    return {
        **{k: v for k, v in curve.items() if TREATMENT.get(k) is PLACE},
        "style": "scatter",
        "symbol": shape,
        "symbolSize": size / 500.0,
        "color": colour,
        "markerFill": "solid",
        "rows": {"from": point.row, "to": point.row},
    }


def note_special_points(
    b: bytes,
    start: int,
    end: int,
    numbers: Sequence[int],
    omitted: Sequence[tuple[int, Any]],
    curves: Sequence[dict[str, Any]],
) -> dict[str, bool]:
    """Put each visible special point of the layer window ``b[start:end)`` on its curve
    (:data:`POINTS`), for :func:`draw_special_points`. ``numbers``: the plot number of each curve of
    the reader's list (``opju_plot_numbers``, empty where not known); ``omitted``: ``(index, note)``
    of that list's curves not in ``curves``. ``{NOT_DRAWN: True}`` when a point is not on a line
    drawn here.
    """
    points = [p for p in special_points(b, start, end) if p is None or not p.hidden]
    if not points:
        return {}
    left = {i for i, _ in omitted}
    kept = [n for i, n in enumerate(numbers) if i not in left]
    # one plot number per drawn curve, or the numbers are not known here
    base = dict(zip(kept, curves, strict=True)) if len(kept) == len(curves) else {}
    lost = False
    for p in points:
        if p is None or base.get(p.plot, {}).get("style") != "line":
            lost = True  # said here: a later step may turn the curve into bars or a pie
        else:
            base[p.plot].setdefault(POINTS, []).append(p)
    return {NOT_DRAWN: True} if lost else {}


def draw_special_points(figs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The last step: ``figs`` with a mark for every noted point that can be drawn, listed in
    ``legend_unlisted`` (Origin's legend never lists a point), and :data:`NOT_DRAWN` for the rest.
    """
    out: list[dict[str, Any]] = []
    for fig in figs:
        curves = fig.get("curves") or []
        if not any(POINTS in c for c in curves):
            out.append(fig)
            continue
        kept = [{k: v for k, v in c.items() if k != POINTS} for c in curves]
        taken = _fills_past_the_end(kept)
        tried = [None if taken else _mark(p, c) for c in curves for p in c.get(POINTS, ())]
        marks = [m for m in tried if m]
        fig = {**fig, "curves": [*kept, *marks]}
        if marks:
            new = range(len(kept), len(kept) + len(marks))
            fig["legend_unlisted"] = [*(fig.get("legend_unlisted") or ()), *new]
        if len(marks) < len(tried):
            fig[NOT_DRAWN] = True
        out.append(fig)
    return out
