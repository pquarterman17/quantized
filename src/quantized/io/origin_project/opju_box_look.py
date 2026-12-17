"""A box page's own colours as ONE look on its figure (F-861 to F-866).

A statistics box plot of the app draws each box in its palette colour with black diamond means;
Origin draws what the author set: on ``BoxplotPubMed`` every box is the one teal ``#669999`` with
red star means. This module gathers what the file states into ``figure["box_look"]``, which the
importer seeds as the Stat Stage's look of "all groups". It is set ONLY when every part of the
look is proven and the same for every box of the layer; any part that is not leaves the page as
the app draws it.

``box_look`` keys (all ``#RRGGBB``): ``fill``, ``alpha`` (1 = opaque), ``edge``, ``whisker``,
``median``, ``outliers`` and, where the mean is shown, ``mean`` = ``{"shape", "edge", "fill"}``;
``percentiles`` = a list of ``{"p": 1 | 99 | "max" | "min", "shape", "edge", "fill"}`` for the
percentile symbols that are on (F-884).

What is read, and where:

* fill, edge, transparency: the curve record (``curve_style_box``: the curves' ``boxFill`` /
  ``boxEdge`` / ``boxAlpha``). Every curve must carry the same fill and transparency; the border
  is the first curve's (the group head's), no other curve stating another.
* whisker and median colour: the dwords at 61 and 77 of the plot record's ``51`` chunk (``f7 ff ff
  ff`` automatic, else ``0x01BBGGRR`` or a palette index), found by specimens with ONE colour set
  (``whisker_line_red``, ``median_line_red``: the whiskers AND caps, the median line turn red).
  Every plot of the page must hold the same dword.
* the mean symbol: ``_BCO2`` bytes 2 (kind), 7 (interior; only 0, solid, is drawn: the specimen
  draws it filled) and the colours at 272 / 276 (``opju_box_options``).
* AUTOMATIC means the BORDER colour: the specimen ``box_edge_red`` draws its whiskers, median,
  mean marker and outlier dots red when only the border is set. A mean fill of ``-4`` or ``-9`` is
  its edge colour (the specimen draws a triangle mean solid in its automatic colour).

Line widths and symbol size (F-885, F-887), all in ORIGIN POINTS (the frontend scales them with the
page, ``calc.figure_page_scale``), each only where the file states it and every box agrees:
``box_look["widths"]`` = ``{"whisker", "caps", "median", "edge"}`` and a ``"size"`` on the mean and
each percentile mark. The three line dwords of the ``51`` chunk (65 whisker, 73 caps, 81 median) are
``0x00FF0000`` automatic (the key is left out: the app's width stands) or a set width (byte 3 is 1,
byte 2 0x00 or 0xFF, low 16 bits = pt x 500); a plot that differs from the others, a dword
that is neither, or a width outside 0.1 to 10 pt leaves that ONE width out. The border width is
the head's record u16 at 208 (``boxEdgeWidth``), the symbol size ``_BCO2`` u16 at 108 (1 to 30 pt).

Outlier dots (F-925, F-935): while Origin's symbol is automatic (every plot of the corpus) Origin
draws a FILLED DIAMOND of 5 pt in the border's colour (``automatic_symbol``); an explicit size or
edge colour under AutoSymbol 1 applies too. A symbol the author set (``AutoSymbol`` 0) is read
from the plot's own run (``opju_box_outliers``) into ``box_look["outlier_mark"]`` =
``{"shape", "edge", "fill", "size"?}``, ``size`` in Origin points.

Fails closed: a page of several figures, a plot count that is not the curve count, a box that is
not the plain 25 to 75 box, the median symbol on (its look is not read), a further percentile
symbol of an unknown kind or a non-solid interior (bars excepted), a block that does not read,
an interior other than solid, a colour
index outside the palette, or differing plots read NOTHING.

Pure library: bytes and figures in, figures out.
"""

from __future__ import annotations

import struct
from collections import Counter
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.curve_style_bar import colour_of
from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, symbol_shape
from quantized.io.origin_project.opju_box_alpha import box_alphas, default_alpha
from quantized.io.origin_project.opju_box_cap import auto_cap_pitch
from quantized.io.origin_project.opju_box_extreme import extreme_symbol
from quantized.io.origin_project.opju_box_options import box_options
from quantized.io.origin_project.opju_box_outliers import (
    automatic_symbol,
    outlier_symbol,
    plot_outlier_records,
)
from quantized.io.origin_project.opju_box_spacing import box_fraction
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_box_settings import page_box_blocks, symbol_size
from quantized.io.origin_project.opju_stat_labels import _plot_chunks

__all__ = ["apply_box_look", "plot_line_colours", "plot_line_widths"]

_AUTO = 0xFFFFFFF7
_WIDTH_AT = {"whisker": 65, "caps": 73, "median": 81}
_WIDTH_PER_POINT = 500
_WIDTH_RANGE = (0.1, 10.0)  # the app's own range for a line width
_SIZE_RANGE = (1.0, 30.0)  # and for a symbol
_WHISKER_AT, _MEDIAN_AT = 61, 77
_EXTRA_BITS = 0x1B  # min, 1 %, 99 %, max: drawn from ``percentiles``
_SYMBOLS = (("1", 0x02, 1), ("99", 0x08, 99), ("max", 0x10, "max"), ("min", 0x01, "min"))
_DRAWN_BITS = 0x04 | _EXTRA_BITS
_FOLLOW = (-9, -4)  # a symbol colour that is the automatic one: the border's


def plot_line_colours(chunks: Sequence[bytes]) -> tuple[str | None, str | None] | None:
    """``(whisker, median)`` colour of the plots' ``51`` chunks as ``#RRGGBB``, ``None`` for the
    automatic one; ``None`` when the plots differ or a colour is not one a dword states."""
    out: list[str | None] = []
    for at in (_WHISKER_AT, _MEDIAN_AT):
        found = {struct.unpack_from("<I", c, at)[0] for c in chunks if len(c) >= at + 4}
        if len(found) != 1 or sum(len(c) >= at + 4 for c in chunks) != len(chunks):
            return None
        (field,) = found
        rgb = None if field == _AUTO else colour_of(field, ORIGIN_PALETTE)
        if field != _AUTO and rgb is None:
            return None
        out.append(rgb)
    return out[0], out[1]


def _in(value: float, span: tuple[float, float]) -> bool:
    return span[0] <= value <= span[1]


def plot_line_widths(chunks: Sequence[bytes]) -> dict[str, float]:
    """``{"whisker", "caps", "median"}`` widths in Origin points of the plots' ``51`` chunks, each
    only where EVERY plot states the same set width (F-885). Automatic (``0x00FF0000``), differing,
    unreadable or out-of-range ones are left out (the app's width stands)."""
    out: dict[str, float] = {}
    for key, at in _WIDTH_AT.items():
        if not chunks or any(len(c) < at + 4 for c in chunks):
            continue
        found = {struct.unpack_from("<I", c, at)[0] for c in chunks}
        if len(found) != 1:
            continue
        (field,) = found
        width = (field & 0xFFFF) / _WIDTH_PER_POINT
        # set: byte 3 is 1 and byte 2 is 0x00 (the specimens) or 0xFF (the corpus's set dwords);
        # any other byte 2 is not proven
        if field >> 24 == 1 and (field >> 16) & 0xFF in (0x00, 0xFF) and _in(width, _WIDTH_RANGE):
            out[key] = width
    return out


def _edge_width(curves: Sequence[dict[str, Any]]) -> float | None:
    """The border width every curve that states one agrees on (a member states none), in points."""
    found = {c.get("boxEdgeWidth") for c in curves} - {None}
    if len(found) != 1:
        return None
    (width,) = found
    if not isinstance(width, (int, float)) or not _in(float(width), _WIDTH_RANGE):
        return None
    return float(width)


def _index_colour(value: int) -> str | None:
    """A symbol colour index of the box options (0-based into Origin's palette)."""
    return ORIGIN_PALETTE[value] if 0 <= value < len(ORIGIN_PALETTE) else None


def _mean_look(opts: dict[str, Any], edge: str) -> dict[str, str] | None:
    """The mean symbol of a layer whose mean is shown (``edge`` where its colours are automatic).

    A SOLID interior (0) is filled with the symbol's fill colour (automatic: the border's). An OPEN
    interior (1, F-1171; specimens ``box_mean/*``) is filled with the fill colour too, but
    automatic (-9) fills it WHITE and -4 leaves it hollow (not drawn: the app has no hollow mean).
    Any other interior is not told apart."""
    shape = symbol_shape(int(opts["mean_shape"]))
    interior = opts["mean_interior"]
    if shape is None or interior not in (0, 1):
        return None
    own = int(opts["mean_edge"])
    line = edge if own in _FOLLOW else _index_colour(own)
    fill_raw = int(opts["mean_fill"])
    if interior == 1:
        if fill_raw == -4:
            return None
        fill = "#FFFFFF" if fill_raw == -9 else _index_colour(fill_raw)
    else:
        fill = line if fill_raw in _FOLLOW else _index_colour(fill_raw)
    if line is None or fill is None:
        return None
    return {"shape": shape, "edge": line, "fill": fill}


def _percentile_marks(opts: dict[str, Any], edge: str) -> list[dict[str, Any]] | None:
    """The 1 %, 99 %, maximum and minimum symbols that are on, each ``{"p", "shape", "edge",
    "fill"}``; ``None`` when one cannot be drawn as Origin does. The colours are the layer's one
    ``Percentile`` edge / fill (the specimen with edge 2 draws both dashes green), automatic = the
    border's. A bar (horizontal / vertical) has no inside: its interior is not told apart (the
    specimens with interior 3 and 0 draw the same dash); any other kind needs a solid interior, as
    the mean does."""
    out: list[dict[str, Any]] = []
    for key, bit, p in _SYMBOLS:
        if not opts["enable"] & bit:
            continue
        shape = symbol_shape(int(opts["pct_shape"][key]))
        solid = int(opts["pct_interior"][key]) == 0 or shape in ("hbar", "vbar")
        look = _mean_look({**opts, "mean_shape": opts["pct_shape"][key], "mean_interior": 0}, edge)
        if shape is None or not solid or look is None:
            return None
        out.append({"p": p, "shape": shape, "edge": look["edge"], "fill": look["fill"]})
    return out


def _mark_of(sym: dict[str, Any], edge: str) -> dict[str, Any]:
    line = sym.get("edge") or edge
    fill = line if sym["solid"] else sym.get("fill", "#FFFFFF")
    mark = {"shape": sym["shape"], "edge": line, "fill": fill}
    return {**mark, "size": sym["size"]} if "size" in sym else mark


def _outlier_marks(
    b: bytes, span: tuple[int, int], edge: str, n_plots: int, shown: bool = True
) -> tuple[dict[str, Any], dict[str, Any]]:
    """The outlier symbol the author set (``opju_box_outliers``, F-925) as the look's mark
    ``{"shape", "edge", "fill", "size"?}``, or ``{}`` where it is not proven, and the symbol of the
    EXTREME outliers (beyond 3 IQR of the box, ``opju_box_extreme``, F-1012) when it differs.
    Origin's AUTOMATIC symbol (AutoSymbol 1) is a filled 5 pt diamond in the border's colour
    (F-935). The edge is the border's where automatic (specimen ``own_border_red``); ``Fill`` 0 is
    solid in the edge colour, else the fill colour, automatic = open, drawn white. A transparency
    (AutoAlpha 0, ``opju_box_alpha``, F-1160) is the mark's ``opacity``. An Extreme node
    that cannot be proven leaves BOTH marks out: the outlier mark alone would be drawn on the
    extreme values too. ``shown`` is whether Origin draws outliers at all: a page that does NOT and
    whose alpha state is not the default keeps the old reading (no mark), because the app draws its
    own dots there where Origin draws none, and a restyled one must not appear
    (``Significance_boxplot``, F-1160; its 135 plots state AutoAlpha 0)."""
    records = plot_outlier_records(b[span[0] : span[1]])
    if len(records) != n_plots:
        return {}, {}
    if not shown and not default_alpha(records):
        return {}, {}
    sym = outlier_symbol(records) or automatic_symbol(records)
    if sym is None:
        return {}, {}
    readable, ext = extreme_symbol(records, sym)
    sub_a, ext_a, alpha_ok = box_alphas(records)  # F-1160: an unreadable alpha leaves both out
    if not readable or not alpha_ok:
        return {}, {}
    mark = _mark_of(sym, edge)
    if sub_a is not None:
        mark["opacity"] = sub_a
    if not ext and ext_a == sub_a:
        return mark, {}
    extreme = _mark_of(ext or sym, edge)
    if ext_a is not None:
        extreme["opacity"] = ext_a
    return mark, extreme


def _outlier_mark(b: bytes, span: tuple[int, int], edge: str, n_plots: int) -> dict[str, Any]:
    """Just the outlier symbol of ``_outlier_marks``."""
    return _outlier_marks(b, span, edge, n_plots)[0]


def _colours(
    ctx: dict[str, Any], fill: str, alpha: float, edge: str
) -> dict[str, Any] | None:
    """The colour-bearing keys of the look of a box with this fill, transparency and border:
    everything that follows the border where Origin's own colour is automatic (whisker, median,
    outlier dots, mean and percentile symbols) is built from ``edge``. ``None`` where a symbol
    cannot be drawn as Origin does (a further percentile symbol)."""
    lines = ctx["lines"]
    look: dict[str, Any] = {
        "fill": fill,
        "alpha": alpha,
        "edge": edge,
        "whisker": lines[0] or edge,
        "median": lines[1] or edge,
        "outliers": edge,
    }
    opts, size = ctx["opts"], ctx["size"]
    if opts["mean"] and (mean := _mean_look(opts, edge)) is not None:
        look["mean"] = {**mean, **size}  # an unproven mean symbol (F-862) is left to the app's own
    if opts["enable"] & _EXTRA_BITS:
        marks = _percentile_marks(opts, edge)
        if marks is None:
            return None
        look["percentiles"] = [{**m, **size} for m in marks]
    mark, extreme = _outlier_marks(
        ctx["b"], ctx["span"], edge, ctx["n_plots"], bool(opts.get("outliers", True))
    )
    if mark:
        look["outlier_mark"] = mark
    if extreme:
        look["extreme_mark"] = extreme
    return look


def _own_boxes(
    curves: Sequence[dict[str, Any]],
    borders: Sequence[str],
    ctx: dict[str, Any],
    base: dict[str, Any],
) -> list[dict[str, Any]] | None:
    """What each box adds to ``base`` (the first box's look): the colour-bearing keys that differ,
    one dict per curve in order, or ``None`` where some box is not proven (its record states no
    fill or transparency, or a symbol cannot be drawn). F-955."""
    out: list[dict[str, Any]] = []
    for c, edge in zip(curves, borders, strict=True):
        if None in (c.get("boxFill"), c.get("boxAlpha")):
            return None
        look = _colours(ctx, c["boxFill"], c["boxAlpha"], edge)
        if look is None:
            return None
        out.append({k: v for k, v in look.items() if base.get(k) != v})
    return out


def _on_automatic_axis(fig: dict[str, Any], n: int) -> bool:
    """The category axis runs from 0.5 to n + 0.5: one box slot per curve and no other (an X
    column drawn as a box, or an empty slot, makes it longer: ``Graph10`` of the stock pages)."""
    lo, hi = fig.get("x_from"), fig.get("x_to")
    if not isinstance(lo, (int, float)) or not isinstance(hi, (int, float)):
        return False
    return abs(lo - 0.5) < 1e-6 and abs(hi - (n + 0.5)) < 1e-6


def _borders(curves: Sequence[dict[str, Any]]) -> list[str] | None:
    """Every box's border, or ``None`` where one is not proven. A member that states none draws the
    group head's border OR the list's black (F-956): the same only where the head's is black."""
    head = curves[0].get("boxEdge")
    out: list[str] = []
    for c in curves:
        edge = c.get("boxEdge")
        if edge is None:
            if head != "#000000":
                return None
            edge = head
        out.append(str(edge))
    return out


def _look(fig: dict[str, Any], b: bytes, span: tuple[int, int]) -> dict[str, Any] | None:
    curves = fig.get("curves") or []
    layer = fig.get("layer")
    blocks = page_box_blocks(b, span)
    chunks = _plot_chunks(b[span[0] : span[1]])
    borders = _borders(curves) if curves else None
    if (
        borders is None
        or not isinstance(layer, int)
        or blocks is None
        or layer < 1
        or layer > len(blocks)
        or len(chunks) != len(curves)
    ):
        return None
    # a stated fill (a member's zero is none, F-956); the page's colours differ where any box's do
    triples = [
        (c.get("boxFill"), c.get("boxAlpha"), e) for c, e in zip(curves, borders, strict=True)
    ]
    varying = len(set(triples)) > 1
    fill, alpha, edge = triples[0]
    if None in (fill, edge, alpha):
        return None
    opts = box_options(blocks[layer - 1])
    lines = plot_line_colours(chunks)
    if (
        opts is None
        or lines is None
        or opts["box_type"] != 0
        or opts["box_style"] != 1
        or opts["enable"] & ~_DRAWN_BITS  # the median symbol's look is not read
    ):
        return None
    got = symbol_size(blocks[layer - 1] or b"")
    ctx = {
        "opts": opts, "lines": lines, "b": b, "span": span, "n_plots": len(curves),
        "size": {"size": got} if got is not None and _in(got, _SIZE_RANGE) else {},
    }  # fmt: skip
    look = _colours(ctx, str(fill), float(alpha), str(edge))
    if look is None:
        return None
    if varying:
        boxes = _own_boxes(curves, borders, ctx, look)
        if boxes is None or not _on_automatic_axis(fig, len(curves)):
            return None
        look["boxes"] = boxes
    widths = plot_line_widths(chunks)
    if (edge_w := _edge_width(curves)) is not None:
        widths["edge"] = edge_w
    if widths:
        look["widths"] = widths
    if (cap := auto_cap_pitch(b[span[0] : span[1]], chunks, len(curves))) is not None:
        look["cap_pitch"] = cap
    if (frac := box_fraction(b[span[0] : span[1]], chunks, blocks[layer - 1])) is not None:
        look["box_frac"] = frac  # the drawn box, a share of the category pitch (F-1500)
    return look


def apply_box_look(figs: list[dict[str, Any]], b: bytes) -> list[dict[str, Any]]:
    """``figs`` with ``box_look`` on every box figure whose look is proven (module docstring);
    every other figure comes back as it was."""
    names = Counter(str(f.get("name") or "") for f in figs)
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        curves = fig.get("curves") or []
        if (
            not name
            or names[name] != 1
            or not curves
            or {c.get("plotType") for c in curves} != {"box"}
            or fig.get("stat_box") is None
        ):
            out.append(fig)
            continue
        span = page_span(b, name)
        look = _look(fig, b, span) if span else None
        out.append({**fig, "box_look": look} if look else fig)
    return out
