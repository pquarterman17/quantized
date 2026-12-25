"""A legend put by hand is drawn in the box it had on screen (``figure_legend_settle`` tries it).

* Its names wrap in the box's width, as the screen's do, and the box is as wide and as high as it
  was: shares of the plot frame. On a small page, where the text is larger beside the plot, the box
  is higher, and then wider too (:func:`choose`). A name is broken at its spaces and hyphens only:
  a box is never narrower than its longest word.
* On a polar plot it keeps its side of the circle: it hangs by its point nearest the circle's
  centre, so larger text makes it grow outwards, and it comes no nearer to that centre.

Pure layer: matplotlib objects in.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from functools import lru_cache
from itertools import takewhile
from typing import Any

from quantized.calc.figure_legend_lines import lines_of
from quantized.calc.figure_legend_spot import Box
from quantized.calc.figure_legend_texts import disc_boxes
from quantized.heavy_import import heavy_imports

__all__ = ["ON_THE_CIRCLE", "choose", "facing", "inner_disc", "lay_names", "lay_with_plot",
           "side_of", "target", "turned"]

ON_THE_CIRCLE = 0.5  # a box that comes nearer to the centre than this was put on the marks
_MIDDLE = 0.3  # and one whose own middle does stands on no side of it
_IN_FRAME = 0.97  # the most of its frame, or of the page, a box is made to take
_BESIDE = 0.42  # not on a plot: the most of the page's width a box grows to
_HIGHER = 1.3  # how much higher a box gets before it also gets wider
_ROUNDS = 4  # of a plot and a box that depend on each other
_AGREE = 0.01  # of its size: a name that breaks elsewhere moves the plot by more than that
_STEPS = 0.94  # flat boxes reach this much further out than the circle they stand for


def facing(box: Box) -> tuple[tuple[float, float, float, float], float]:
    """``box`` (left, top, width, height; shares of the circle's square) as a place, pinned by its
    point nearest the centre, and how far that point is from the centre (the rim: 1)."""

    def side(low: float, size: float) -> tuple[float, float]:
        pin = min(max((0.5 - low) / size, 0.0), 1.0) if size > 0 else 0.0
        return low + pin * size, pin

    (x, px), (y, py) = side(box[0], box[2]), side(box[1], box[3])
    return (x, y, px, py), 2.0 * math.hypot(x - 0.5, y - 0.5)


def side_of(box: Box) -> float | None:
    """On which side of the circle ``box`` stands, by its middle, in degrees; None: on none."""
    x, y = box[0] + box[2] / 2.0 - 0.5, box[1] + box[3] / 2.0 - 0.5
    return math.degrees(math.atan2(y, x)) if 2.0 * math.hypot(x, y) >= _MIDDLE else None


def turned(legend: Any, rend: Any) -> float:
    """How far round its circle, in degrees, the box stands from the side it was put on."""
    if legend._qz_side is None:
        return 0.0
    box, frame = legend.get_window_extent(rend), legend._qz_frame(rend)
    now = side_of(((box.x0 - frame.x0) / frame.width, (frame.y1 - box.y1) / frame.height,
                   box.width / frame.width, box.height / frame.height))
    way = 180.0 if now is None else (now - legend._qz_side) % 360.0
    return float(min(way, 360.0 - way))


def inner_disc(frame: Any, reach: float) -> list[Box]:
    """The part of the circle in ``frame`` a box ``reach`` from its centre left free on screen."""
    boxes = disc_boxes(frame)
    if reach >= 1.0:
        return boxes
    share, cx, cy = reach * _STEPS, (frame.x0 + frame.x1) / 2.0, (frame.y0 + frame.y1) / 2.0
    return [
        (cx + share * (a - cx), cy + share * (b - cy), cx + share * (c - cx), cy + share * (d - cy))
        for a, b, c, d in boxes
    ] if share > 0.01 else []


def target(legend: Any, rend: Any) -> tuple[float, float, float]:
    """The box's width and height on screen, in pixels of this page (a height not sent: 0), and the
    most its names may be given."""
    frame, page = legend._qz_unit or legend._qz_frame(rend), legend.figure.bbox
    (wide, high), most = legend._qz_box, _BESIDE * float(page.width)
    wide, high = wide * float(frame.width), high * float(frame.height)
    wide, high = min(wide, _IN_FRAME * page.width), min(high, _IN_FRAME * page.height)
    if legend.axes.name != "polar" and legend._qz_over:
        # one drawn past two edges of its frame would cover the axis numbers
        most = float(frame.width)
        wide, high = min(wide, _IN_FRAME * most), min(high, _IN_FRAME * float(frame.height))
    return wide, high, max(wide, most)


def choose(legend: Any, rend: Any, sizes: list[float], cols: int) -> float:
    """The text size at which the names fit the box as it was on screen, the largest of ``sizes``.
    Where none does, the last, in a box as much higher, and then wider, as they need."""
    lines, (wide, high, most) = lines_of(legend, rend), target(legend, rend)
    legend._qz_wider = 1.0
    for size in sizes:
        w, h = lines.box(size, cols, wide)
        if w <= wide + 1.0 and (not high or h <= high + 1.0):
            return size
    top = float(legend._qz_frame(rend).height)
    on_plot = legend.axes.name != "polar" and legend._qz_over
    top = max(high, top) if on_plot else float(legend.figure.bbox.height)
    room, counts = wide, range(cols, 1 + (cols if on_plot else len(legend.get_texts())))

    def fits() -> bool:  # in some columns, for the page comes before the width
        boxes = (lines.box(sizes[-1], n, room) for n in counts)
        return any(h <= top for _, h in takewhile(lambda b: b[0] <= room + 1.0, boxes))

    while high and room < most:
        h = lines.box(sizes[-1], cols, room)[1]
        if h <= high * _HIGHER * legend._qz_wider and fits():
            break
        legend._qz_wider *= 1.06
        room = wide * legend._qz_wider
    return sizes[-1]


@lru_cache(maxsize=1)
def _sized_pack() -> type:
    """A legend's packer whose width and height are kept in inches: the page is laid out at one
    resolution and drawn at another (a PDF or SVG at 72 dpi, a picture at its own)."""
    with heavy_imports("matplotlib.offsetbox"):
        from matplotlib.offsetbox import VPacker

    def size(name: str) -> property:
        def get(self: Any) -> float | None:
            inches = self.__dict__.get(name)
            return None if inches is None else float(inches * self.figure.dpi)

        def put(self: Any, value: float | None) -> None:
            self.__dict__[name] = None if value is None else value / self.figure.dpi

        return property(get, put)

    return type("SizedPack", (VPacker,), {"width": size("_qz_wide"), "height": size("_qz_high")})


def lay_names(legend: Any, rend: Any) -> None:
    """Wrap the names of ``legend`` in its width on screen and give the box its size there."""
    wide, high, most = target(legend, rend)
    lines_of(legend, rend).wrap(
        float(legend._fontsize), int(legend._ncols), min(wide * legend._qz_wider, most))
    pack = legend._legend_box
    pack.__class__ = _sized_pack()
    pack.align = "left"
    pack.set_width(None)
    pack.set_height(None)
    pad = 2 * float(legend._fontsize) * legend.figure.dpi / 72.0 * legend.borderpad
    box = pack.get_bbox(rend)
    pack.set_width(max(float(box.width), wide) - pad)
    pack.set_height(max(float(box.height), high) - pad)


def lay_with_plot(legend: Any, rend: Any, lay: Callable[[], None], least: float) -> None:
    """Lay out a figure that leaves room for ``legend``. A box whose size is a share of the plot's
    changes with it: from the plot it was laid out for (``_qz_unit``) both are tried until they
    agree, or the plot is under ``least`` pixels wide."""
    if legend._qz_box is None:
        legend._qz_unit = None
        lay()
        return
    unit, was = legend._qz_unit or legend._qz_frame(rend), None
    for k in range(_ROUNDS):
        legend._qz_unit = unit
        if k:
            lay_names(legend, rend)
        lay()
        now = legend._qz_frame(rend)
        asked, got = (unit.width, unit.height), (now.width, now.height)
        close = all(abs(a - g) <= max(1.0, _AGREE * g) for a, g in zip(asked, got, strict=True))
        if close or (got[0] < least and (k or asked[0] < least)):
            break
        then = [_agree(i, asked, got, was) for i in (0, 1)]
        was, unit = (asked, got), now.from_bounds(0, 0, *then)
    legend._qz_unit = None


def _agree(i: int, asked: Any, got: Any, was: Any) -> float:
    """The size for which the plot would come out at that size: on the line through the last two
    tries, else halfway."""
    half = (asked[i] + got[i]) / 2.0
    if was is None or abs(asked[i] - was[0][i]) < 0.5:
        return float(half)
    slope = (got[i] - was[1][i]) / (asked[i] - was[0][i])
    if slope > 0.5:
        return float(half)
    low, high = sorted((asked[i], got[i]))
    return float(min(max(asked[i] + (got[i] - asked[i]) / (1.0 - slope), low), high))
