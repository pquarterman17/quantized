"""Histogram bin width of a ``.opju`` marginal-histogram page (F-151 / F-160, plan item 51).

Origin keeps each histogram strip's bins as (begin, end, width), three little-endian
doubles, in the strip layer's plot record (specimen ``marginal``, Origin 2026b COM,
2026-11-29). The record opens with ``7a 11 11 11 03 00 01 00 28 00 00 00`` and the three
doubles follow it at once (top strip -2.5, 2.5, 0.5; right strip -3.5, 3.0, 0.5, which
is the 0.5-wide bins of the specimen's picture).

**What is carried.** ``bin_x`` / ``bin_y`` (``{"width", "start"}``) on the folded figure
(``opju_marginal``), which opens the Stat Stage marginal plot with its explicit bin
width (``StatPicks.dist2Extra``). It replaces ``histogram_bins_not_decoded``, and only
when ALL of these hold, else the figure keeps that note exactly as before:

- the page span holds exactly TWO such records, taken in file order as the top strip
  (X) then the right strip (Y), the layer order the fold itself requires (a box strip
  beside a histogram strip leaves its record unread: only the histogram strip's own
  axis gets a spec, F-899; both box strips: no bins at all);
- each is finite with ``0 < width <= end - begin`` and ``(end - begin) / width`` a whole
  number (Origin's bins tile their range);
- the bins ``calc.statplots_binwidth.width_edges`` makes from the plotted column's values
  (start ``begin``, width ``width``) are EXACTLY ``begin, begin + width, ..., end``, so
  what quantized draws is what Origin's record says, not an approximation of it. A column
  the record does not cover, or whose extent would need more or fewer bins, is refused.

The axis assignment (first record = X) is proven by the specimen's data: A lies inside
-2.5..2.5 and B inside -3.5..3.0, and swapped the check above fails.

Pure library: bytes, figures and books in, figures out.
"""

from __future__ import annotations

import math
import struct
from collections.abc import Sequence
from typing import Any

import numpy as np

from quantized.calc.statplots_binwidth import width_edges
from quantized.io.origin_project.opju_marginal import strip_kinds
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_plots import HISTOGRAM_BINS_NOT_DECODED

__all__ = ["apply_marginal_bins", "strip_bin_records"]

_RECORD = bytes.fromhex("7a11111103000100" "28000000")  # tag + the 0x28 length; the doubles follow
_TRIPLE = struct.Struct("<3d")


def strip_bin_records(b: bytes, span: tuple[int, int]) -> list[tuple[float, float, float]]:
    """Every ``(begin, end, width)`` record inside ``span`` of ``b``, in file order."""
    out: list[tuple[float, float, float]] = []
    pos = span[0]
    while (i := b.find(_RECORD, pos, span[1])) >= 0:
        j = i + len(_RECORD)
        if j + _TRIPLE.size <= span[1]:
            out.append(_TRIPLE.unpack_from(b, j))
        pos = i + 1
    return out


def _tiles(begin: float, end: float, width: float) -> bool:
    if not all(math.isfinite(v) for v in (begin, end, width)) or width <= 0 or end <= begin:
        return False
    n = (end - begin) / width
    return n >= 1 and abs(n - round(n)) < 1e-9


def _column(books: Sequence[Any], book: str, name: str) -> np.ndarray | None:
    """The finite values of column ``name`` of book ``book`` (its X column included)."""
    for bk in books:
        meta = getattr(bk, "metadata", None) or {}
        if str(meta.get("origin_book") or "") != book:
            continue
        if str(meta.get("x_column_name") or "") == name:
            col = np.asarray(bk.time, dtype=float)
        else:
            names = [str(n) for n in meta.get("origin_column_names") or []]
            if name not in names:
                return None
            col = np.asarray(bk.values, dtype=float)[:, names.index(name)]
        return np.asarray(col[np.isfinite(col)], dtype=float)
    return None


def _spec(rec: tuple[float, float, float], values: np.ndarray | None) -> dict[str, float] | None:
    begin, end, width = rec
    if values is None or values.size < 1 or not _tiles(begin, end, width):
        return None
    try:
        edges = width_edges(values, width, begin)
    except ValueError:
        return None
    want = begin + width * np.arange(round((end - begin) / width) + 1)
    if edges.shape != want.shape or not np.allclose(edges, want, rtol=0, atol=1e-9 * width):
        return None
    return {"width": width, "start": begin}


def apply_marginal_bins(
    figs: list[dict[str, Any]], b: bytes, books: Sequence[Any]
) -> list[dict[str, Any]]:
    """``figs`` with a folded marginal figure's ``bin_x`` / ``bin_y`` (module docstring);
    every other figure is returned as it was."""
    count: dict[str, int] = {}
    for f in figs:
        count[str(f.get("name") or "")] = count.get(str(f.get("name") or ""), 0) + 1
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        curves = fig.get("curves") or []
        one = len(curves) == 1 and curves[0].get("plotType") == "marginal"
        top_kind, right_kind = strip_kinds(fig)
        if not name or count[name] != 1 or not one or top_kind == right_kind == "box":  # no bins
            out.append(fig)
            continue
        span = page_span(b, name)
        recs = strip_bin_records(b, span) if span else []
        c = curves[0]
        book = str(c.get("book") or "")
        if len(recs) != 2:
            out.append(fig)
            continue
        # only a histogram strip has bins; a box strip beside it keeps no spec (F-899)
        bx = by = None
        if top_kind == "histogram":
            bx = _spec(recs[0], _column(books, book, str(c.get("x") or "")))
        if right_kind == "histogram":
            by = _spec(recs[1], _column(books, book, str(c.get("y") or "")))
        if (top_kind == "histogram" and bx is None) or (right_kind == "histogram" and by is None):
            out.append(fig)
            continue
        kept = {k: v for k, v in fig.items() if k != HISTOGRAM_BINS_NOT_DECODED}
        out.append({**kept, **({"bin_x": bx} if bx else {}), **({"bin_y": by} if by else {})})
    return out
