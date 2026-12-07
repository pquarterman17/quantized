"""A box page's own colours as ONE look on its figure (F-861 to F-866).

A statistics box plot of the app draws each box in its palette colour with black diamond means;
Origin draws what the author set: on ``BoxplotPubMed`` every box is the one teal ``#669999`` with
red star means. This module gathers what the file states into ``figure["box_look"]``, which the
importer seeds as the Stat Stage's look of "all groups". It is set ONLY when every part of the
look is proven and the same for every box of the layer; any part that is not leaves the page as
the app draws it.

``box_look`` keys (all ``#RRGGBB``): ``fill``, ``alpha`` (1 = opaque), ``edge``, ``whisker``,
``median``, ``outliers`` and, where the mean is shown, ``mean`` = ``{"shape", "edge", "fill"}``.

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

Outlier dots: no byte of their colour is located; Origin's read-back says automatic on all 623
box plots of the corpus, so they take the border colour. A page that coloured them would not be
told apart (booked, ledger F-866).

Fails closed: a page of several figures, a plot count that is not the curve count, a box that is
not the plain 25 to 75 box, another percentile symbol (min, max, 1 %, 99 %, median: their
look is not drawn), a block that does not read, an interior other than solid, a colour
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
from quantized.io.origin_project.opju_box_options import box_options
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_box_settings import page_box_blocks
from quantized.io.origin_project.opju_stat_labels import _plot_chunks

__all__ = ["apply_box_look", "plot_line_colours"]

_AUTO = 0xFFFFFFF7
_WHISKER_AT, _MEDIAN_AT = 61, 77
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


def _index_colour(value: int) -> str | None:
    """A symbol colour index of the box options (0-based into Origin's palette)."""
    return ORIGIN_PALETTE[value] if 0 <= value < len(ORIGIN_PALETTE) else None


def _mean_look(opts: dict[str, Any], edge: str) -> dict[str, str] | None:
    """The mean symbol of a layer whose mean is shown (``edge`` where its colours are automatic)."""
    shape = symbol_shape(int(opts["mean_shape"]))
    if shape is None or opts["mean_interior"] != 0:
        return None
    own = int(opts["mean_edge"])
    line = edge if own in _FOLLOW else _index_colour(own)
    fill_raw = int(opts["mean_fill"])
    fill = line if fill_raw in _FOLLOW else _index_colour(fill_raw)
    if line is None or fill is None:
        return None
    return {"shape": shape, "edge": line, "fill": fill}


def _same(curves: Sequence[dict[str, Any]], key: str) -> Any:
    """The value of ``key`` when every curve has the same one, else ``None``."""
    found = {c.get(key) for c in curves}
    return found.pop() if len(found) == 1 else None


def _look(fig: dict[str, Any], b: bytes, span: tuple[int, int]) -> dict[str, Any] | None:
    curves = fig.get("curves") or []
    fill, alpha = (_same(curves, k) for k in ("boxFill", "boxAlpha"))
    heads = {c.get("boxEdge") for c in curves} - {None}  # a member states none: the head's stands
    edge: str | None = curves[0].get("boxEdge") if len(heads) == 1 else None
    layer = fig.get("layer")
    blocks = page_box_blocks(b, span)
    chunks = _plot_chunks(b[span[0] : span[1]])
    if (
        not isinstance(layer, int)
        or None in (fill, edge, alpha)
        or blocks is None
        or layer < 1
        or layer > len(blocks)
        or len(chunks) != len(curves)
    ):
        return None
    opts = box_options(blocks[layer - 1])
    lines = plot_line_colours(chunks)
    if (
        opts is None
        or lines is None
        or opts["box_type"] != 0
        or opts["box_style"] != 1
        or opts["enable"] & ~0x04
    ):
        return None
    look: dict[str, Any] = {
        "fill": fill,
        "alpha": alpha,
        "edge": edge,
        "whisker": lines[0] or edge,
        "median": lines[1] or edge,
        "outliers": edge,
    }
    if opts["mean"]:
        mean = _mean_look(opts, str(edge))
        if mean is None:
            return None
        look["mean"] = mean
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
