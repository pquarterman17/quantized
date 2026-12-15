"""The bins of a single-layer ``.opju`` histogram page (F-805).

A page of one histogram layer keeps its bins as ``(begin, end, width)``, three little-endian
doubles after the plot record tag (the record of ``opju_marginal_bins`` / ``opju_layer_hist_bins``,
F-151), and the layer's ``Histogram/DataHeight`` in the node block before it. Read back live from
Origin 2026b COM (``tools/plot_corpus/hist_bins_oracle.py``): Meyer-Jackson ``rise time data``
Graph2 / Graph31 / Graph49 read ``BinBegin`` 0, ``BinEnd`` 100 / 65 / 240, ``BinSize`` 4 / 2 / 4,
``AutoBin`` 0, ``DataHeight`` 0 (count), equal to the saved triples.

``hist_bins`` (``{begin, end, width}``) is put on the figure, and ``histogram_bins_not_decoded``
leaves it, only when ALL of these hold; else the figure is returned untouched:

- the page is one figure of row-less histogram curves and its span holds exactly ONE bin record
  per curve (several columns: F-1132), all with the SAME triple and under ONE node-block head;
- the record's node block reads DataHeight count (``opju_layer_hist_bins.data_height``);
- the triple is a valid spec (``calc.hist_bins.hist_spec``, Origin's last bin is full width, so
  ``end`` is moved up to the last edge: Graph31's 65 / 2 draws to 66);
- every plotted column (its X column included: the importer names a designated-X column ``time``)
  is finite somewhere and lies inside ``[begin, last edge)`` (a value on the final edge was not
  tested, F-257).

Pure library: bytes, figures and books in, figures out.
"""

from __future__ import annotations

import bisect
import struct
from collections.abc import Sequence
from typing import Any

from quantized.calc.hist_bins import HistRefusal, hist_edges, hist_spec
from quantized.io.origin_project.opju_layer_hist_bins import _heads, _records, data_height
from quantized.io.origin_project.opju_marginal_bins import _column
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_plots import HISTOGRAM_BINS_NOT_DECODED

__all__ = ["apply_page_hist_bins"]

_TRIPLE = struct.Struct("<3d")
_RECORD_LEN = 12  # opju_layer_hist_bins._RECORD: the tag and the 0x28 length


def _bins(
    b: bytes, name: str, curves: list[dict[str, Any]], books: Sequence[Any]
) -> dict[str, float] | None:
    span = page_span(b, name)
    if span is None:
        return None
    records = _records(b, span)
    if not curves or len(records) != len(curves):
        return None
    triples = {_TRIPLE.unpack_from(b, r + _RECORD_LEN) for r in records}
    heads = _heads(b, span)
    owners = {bisect.bisect_left(heads, r) - 1 for r in records}
    if len(triples) != 1 or len(owners) != 1 or min(owners) < 0:
        return None
    ((begin, end, width),) = triples
    if data_height(b, heads[min(owners)], width) != 0:
        return None
    try:
        edges = hist_edges(
            hist_spec(
                {"begin": begin, "end": end, "width": width, "closed": "left", "lastBin": "full"}
                | {"norm": "count"}
            )
        )
    except HistRefusal:
        return None
    for curve in curves:
        values = _column(books, str(curve.get("book") or ""), str(curve.get("y") or ""))
        if values is None or values.size == 0:
            return None
        if float(values.min()) < edges[0] or float(values.max()) >= edges[-1]:
            return None
    return {"begin": float(edges[0]), "end": float(edges[-1]), "width": float(width)}


def apply_page_hist_bins(
    figs: list[dict[str, Any]], b: bytes, books: Sequence[Any]
) -> list[dict[str, Any]]:
    """``figs`` with ``hist_bins`` on each provable single-layer histogram page (one or several
    columns)."""
    count: dict[str, int] = {}
    for f in figs:
        count[str(f.get("name") or "")] = count.get(str(f.get("name") or ""), 0) + 1
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        curves = fig.get("curves") or []
        rowless = bool(curves) and all(
            c.get("plotType") == "histogram" and c.get("x") == "" for c in curves
        )
        got = _bins(b, name, curves, books) if name and count[name] == 1 and rowless else None
        if got is None:
            out.append(fig)
            continue
        kept = {k: v for k, v in fig.items() if k != HISTOGRAM_BINS_NOT_DECODED}
        out.append({**kept, "hist_bins": got})
    return out
