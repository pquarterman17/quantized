"""A legend put by hand is drawn in the box it had on screen (``figure_legend_placed`` seats it).

* Its names wrap in the box's width, as the screen's do, and the box is as wide and as high as it
  was: shares of the plot frame. On a small page, where the text is larger beside the plot, the box
  is higher, and then wider too (:func:`grow`). A name is broken at its spaces and hyphens only: a
  box is never narrower than its longest word.
* On a polar plot it keeps its side of the circle: it hangs by its point nearest the circle's
  centre, so larger text makes it grow outwards, and it comes no nearer to that centre.

Pure layer: matplotlib objects in.
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable, Sequence
from functools import lru_cache
from typing import Any

from quantized.calc.figure_label_fit import split_words_keep_math
from quantized.calc.figure_legend_look import column_sizes
from quantized.calc.figure_legend_spot import Box
from quantized.calc.figure_legend_texts import disc_boxes
from quantized.heavy_import import heavy_imports

__all__ = ["ON_THE_CIRCLE", "facing", "fits_screen_box", "grow", "inner_disc", "lay_names",
           "lay_with_plot", "turned", "wrap_name"]

_HYPHEN = re.compile(r"(?<=\w-)(?=[^\W\d_])")  # where a browser breaks a word
ON_THE_CIRCLE = 0.5  # a box that comes nearer to the centre than this was put on the marks
_IN_FRAME = 0.97  # the most of its frame a box on the plot is made to take
_BESIDE = 0.42  # round a circle: the most of the page's width a box grows to
_HIGHER = 1.3  # how much higher a box gets before it also gets wider
_ROUNDS = 8  # of a plot and a box that depend on each other
_STEPS = 0.94  # flat boxes reach this much further out than the circle they stand for


def facing(box: Box) -> tuple[tuple[float, float, float, float], float]:
    """``box`` (left, top, width, height; shares of the circle's square) as a place, pinned by its
    point nearest the centre, and how far that point is from the centre (the rim: 1)."""

    def side(low: float, size: float) -> tuple[float, float]:
        pin = min(max((0.5 - low) / size, 0.0), 1.0) if size > 0 else 0.0
        return low + pin * size, pin

    (x, px), (y, py) = side(box[0], box[2]), side(box[1], box[3])
    return (x, y, px, py), 2.0 * math.hypot(x - 0.5, y - 0.5)


def turned(legend: Any, rend: Any) -> float:
    """How far round its circle, in degrees, the box stands from the side it was put on."""
    if not legend._qz_reach:
        return 0.0
    box, frame, place = legend.get_window_extent(rend), legend._qz_frame(rend), legend._qz_place
    cx, cy = (frame.x0 + frame.x1) / 2.0, (frame.y0 + frame.y1) / 2.0
    x, y = min(max(cx, box.x0), box.x1) - cx, cy - min(max(cy, box.y0), box.y1)
    way = math.degrees(math.atan2(y, x) - math.atan2(place[1] - 0.5, place[0] - 0.5)) % 360.0
    return min(way, 360.0 - way)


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


def wrap_name(name: str, width: float, measure: Callable[[str], float]) -> str:
    """``name`` broken after a space or a hyphen into lines no wider than ``width``. Math is never
    broken, and a word wider than ``width`` stays whole."""
    lines, now = [], ""
    for word in split_words_keep_math(name):
        for k, part in enumerate([word] if "$" in word else _HYPHEN.split(word)):
            trial = now + (" " if now and not k else "") + part
            if now and measure(trial) > width:
                lines.append(now)
                now = part
            else:
                now = trial
    return "\n".join([*lines, now])


def _shares(widths: Sequence[float], room: float) -> list[float]:
    """``room`` shared by columns of these ``widths``: a narrow one takes what it needs."""
    out, left = [0.0] * len(widths), room
    for k, i in enumerate(sorted(range(len(widths)), key=lambda i: widths[i])):
        out[i] = min(widths[i], left / (len(widths) - k))
        left -= out[i]
    return out


def _wanted(legend: Any, rend: Any) -> tuple[float, float, float]:
    """The box's width and height on screen, in pixels of this page (a height not sent: 0), and the
    width its names may take: as much more as :func:`grow` found they need."""
    frame = legend._qz_unit or legend._qz_frame(rend)
    wide, high = legend._qz_width, legend._qz_height or 0.0
    most = _BESIDE * float(legend.figure.bbox.width / frame.width)
    if legend.axes.name != "polar":
        most = 1.0
        if legend._qz_over:  # one drawn past two edges of its frame would cover the axis numbers
            wide, high = min(wide, _IN_FRAME), min(high, _IN_FRAME)
    room = max(wide, min(wide * legend._qz_wider, most))
    return wide * float(frame.width), high * float(frame.height), room * float(frame.width)


def fits_screen_box(legend: Any, rend: Any, higher: float = 1.0) -> bool:
    """Whether the box, its names wrapped, is no wider than it was on screen, and no more than
    ``higher`` times as high (one that was no higher than the frame: than that)."""
    _, high, wide = _wanted(legend, rend)
    box, frame = legend.get_window_extent(rend), float(legend._qz_frame(rend).height)
    if legend.axes.name != "polar":
        higher = min(higher, max(1.0, frame / high)) if high else higher
    return bool(box.width <= wide + 1.0 and (not high or box.height <= high * higher + 1.0))


def grow(legend: Any, rend: Any) -> None:
    """Make the box larger than it was on screen, as far as its names need it at this text size:
    higher alone at first, then as much wider as well."""
    legend._qz_wider = 1.0
    lay_names(legend, rend)
    room = 0.0
    while not fits_screen_box(legend, rend, _HIGHER * legend._qz_wider):
        legend._qz_wider *= 1.06
        lay_names(legend, rend)
        if _wanted(legend, rend)[2] <= room + 0.01:
            break  # as wide as it may be: the rest is height
        room = _wanted(legend, rend)[2]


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


def lay_with_plot(legend: Any, rend: Any, lay: Callable[[], None]) -> None:
    """Lay out a figure that leaves room for a box whose size is a share of the plot's: each
    changes the other, so it is tried from halfway until both agree."""
    unit = legend._qz_frame(rend)
    for _ in range(_ROUNDS):
        legend._qz_unit = unit
        lay_names(legend, rend)
        lay()
        now = legend._qz_frame(rend)
        if abs(now.width - unit.width) < 1.0 and abs(now.height - unit.height) < 1.0:
            break
        unit = now.from_bounds(0, 0, (now.width + unit.width) / 2, (now.height + unit.height) / 2)
    legend._qz_unit = None


def lay_names(legend: Any, rend: Any) -> None:
    """Wrap the names of ``legend`` in the width it had on screen and give the box its size there.
    A legend whose names did not wrap on screen is left alone."""
    if getattr(legend, "_qz_width", None) is None:
        return
    with heavy_imports("matplotlib.text"):
        from matplotlib.text import Text

    whole: dict[str, str] = legend.__dict__.setdefault("_qz_whole", {})
    known: dict[str, float] = {}
    em = float(legend._fontsize) * legend.figure.dpi / 72.0
    wide, high, most = _wanted(legend, rend)

    def measure(text: Any) -> Callable[[str], float]:
        def width(line: str) -> float:
            key = f"{text.get_fontproperties()}{line}"
            if key not in known:
                probe = Text(0, 0, line, fontproperties=text.get_fontproperties())
                probe.set_figure(legend.figure)
                known[key] = float(probe.get_window_extent(rend).width)
            return known[key]
        return width

    def name(text: Any) -> str:
        return whole.get(text.get_text(), text.get_text())

    def wrap(text: Any, room: float) -> None:
        full = name(text)
        if text.get_alpha() == 0.0:  # its runs are drawn over it in one line
            return
        text.set_text(wrap_name(full, room + 0.5, measure(text)))
        whole[text.get_text()] = full

    texts = legend.get_texts()
    columns, at = [], 0
    for rows in column_sizes(len(texts), int(legend._ncols)):
        columns.append(texts[at:at + rows])
        at += rows
    room = most - em * (
        2 * legend.borderpad + (len(columns) - 1) * legend.columnspacing
        + len(columns) * (legend.handlelength + legend.handletextpad)
    )
    widths = [max((measure(t)(name(t)) for t in col), default=0.0) for col in columns]
    for col, share in zip(columns, _shares(widths, room), strict=True):
        words = [
            measure(t)(w) for t in col for w in wrap_name(name(t), 0.0, measure(t)).split("\n")
        ]
        for text in col:
            wrap(text, max(share, *words, 0.0))
    title = legend.get_title()
    if title.get_visible() and title.get_text():
        wrap(title, most - 2 * em * legend.borderpad)
    pack = legend._legend_box
    pack.__class__ = _sized_pack()
    pack.align = "left"
    pack.set_width(None)
    pack.set_height(None)
    box, pad = pack.get_bbox(rend), 2 * em * legend.borderpad
    pack.set_width(max(float(box.width), wide) - pad)
    pack.set_height(max(float(box.height), high) - pad)
