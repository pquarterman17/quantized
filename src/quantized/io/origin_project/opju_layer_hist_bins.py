"""Histogram layers of a MULTI-layer ``.opju`` page, drawn from Origin's own bins (F-255..F-264).

A page such as ``SOP_meas`` Graph4 is a scatter layer with a histogram strip under it (a row-less
219 plot per column, three to fifteen overlaid per layer). The Stat Stage cannot share a page, so
those curves were left out (``stat_layer_in_multi_layer_page``). The XY stage now draws a
histogram SERIES (``SeriesStyle.hist``, ``calc/hist_bins.py``), so a layer whose bins are PROVEN
gets ``histBins = {begin, end, width, closed, lastBin, norm}`` on each curve and is applied panel
by panel.

**What the specimens prove** (``hist_layer`` family, Origin 2026b over COM, wave 36):

* ``begin``, ``end``, ``width``: three doubles after the plot record tag (``opju_marginal_bins``,
  F-151). One triple serves a layer.
* ``lastBin = "full"``: the edges are ``begin + k * width`` up to ``ceil((end - begin) / width)``;
  the last bar is full width (``base`` (-30, 80, 20) draws 70..90, identical to ``end_whole``).
* ``closed = "left"``: bins are ``[a, b)`` (``one_column`` reads 1,3,3,3,3,1; right-closed would
  read 2,3,3,3,1,1). A value on the FINAL edge was not tested, so such a column is refused.
* ``norm``: the layer's ``Histogram/DataHeight`` node, 0 count, 1 relative frequency (a fraction
  of the total), 2 density. Origin has NO percent option.

**The DataHeight byte.** It is an entry of the layer's node block, which opens with the head
``0a f4 01 01 02 a0 0f 15 00`` (``_HEAD``). Count is the DEFAULT and is not written: the head is
followed directly by ``2f 01 00 01 00 2a 24 14 40`` in every count specimen (``base``,
``end_whole``, ``one_column``, ``inset``, ``stacked``; the NEG). A non-default value inserts the
entry ``04 3d 00`` before the next ``2f``, which then carries the value and a flag ``22`` in place
of ``2a``: ``04 3d 00 2f 01 00 01 00 22`` for ``norm_probability`` (1) and ``... 2f 02 ...`` for
``norm_density`` (2). The reader accepts exactly those three shapes by pattern, never by offset
(the block moves with every earlier name), and anything else is UNPROVEN, so the layer stays out.
All 52 hist layers of ``SOP_meas`` (47 with the count shape) were read this way (DIST in the PR).

**A layer is drawn only when EVERY condition holds**, else it stays omitted as before, with the
reason that failed:

* the layer has a place on the page (:mod:`opju_frame_insets`): its frame overlaps no other
  frame, or lies inside exactly ONE parent frame (an INSET, F-265: the stage paints it above its
  parent at its own frame); nested, doubly contained, partly overlapping or undecoded frames keep
  it out (``histogram_inset_not_placed``, never stacked under its scatter);
* the page holds exactly one record per curve of its histogram layers, consumed in layer order, one
  triple per layer, and each layer's records sit under ONE node-block head, a different one per
  layer (the layer to record association is checked, not assumed);
* the triple is valid (``calc.hist_bins.hist_spec``);
* the DataHeight is proven;
* the layer's decoded x range shows at least one bin. The axis is the layer's OWN (hand-set far
  more often than not: ``SOP_meas`` draws -30..80 over bins to 90): Origin draws the FULL bins and
  the axis clips them, so a bar from 70 to 90 shows half on an axis ending at 80 and none on one
  ending at 70. The live ``Histogram`` node equals the saved triple on all 54 comparable layers
  of the corpus (COM, ``hist_bins_oracle``, F-266), which is why the saved triple is trusted and
  the axis is not required to equal the edges. An axis that is not decoded, or that shows no bin,
  keeps the layer out (``histogram_axis_differs_from_bins``);
* every curve's column is finite somewhere, inside ``[begin, last edge)`` (no value on the final
  edge), and is one book's column.

Pure library: bytes, figures and books in, bins out.
"""

from __future__ import annotations

import bisect
import struct
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.calc.hist_bins import HistRefusal, hist_edges, hist_spec
from quantized.io.origin_project.opju_frame_insets import layer_placement
from quantized.io.origin_project.opju_page_titles import page_span

__all__ = [
    "HISTOGRAM_AXIS_DIFFERS",
    "HISTOGRAM_HEIGHT_UNPROVEN",
    "HISTOGRAM_INSET_NOT_PLACED",
    "data_height",
    "hist_page_layers",
    "layer_hist_bins",
    "page_hist_plan",
]

HISTOGRAM_INSET_NOT_PLACED = "histogram_inset_not_placed"
HISTOGRAM_AXIS_DIFFERS = "histogram_axis_differs_from_bins"
HISTOGRAM_HEIGHT_UNPROVEN = "histogram_height_unproven"

_HEAD = bytes.fromhex("0af4010102a00f1500")
_COUNT = bytes.fromhex("2f010001002a241440")  # the default: DataHeight is not written
_ENTRY = bytes.fromhex("043d00")  # the DataHeight entry, then ``2f <value> 00 01 00 22``
_VALUE_TAIL = bytes.fromhex("00010022241440")
#: BinSize 5 writes ``04 a8 00 20 14 40`` in place of ``24 14 40`` (F-280); same prefixes, new tail.
_COUNT_A8 = bytes.fromhex("2f010001002a04a800201440")
_VALUE_TAIL_A8 = bytes.fromhex("0001002204a800201440")
_RECORD = bytes.fromhex("7a1111110300010028000000")
_TRIPLE = struct.Struct("<3d")

#: ``Histogram/DataHeight`` -> ``HistBins.norm``
_NORM = {0: "count", 1: "probability", 2: "density"}


def data_height(b: bytes, head: int, width: float | None = None) -> int | None:
    """The DataHeight of the node block whose head starts at ``head``: 0, 1 or 2, or ``None`` if the
    bytes after the head are none of the proven shapes (module docstring). The BinSize-5 tail
    ``04 a8 00 20 14 40`` is read only when the layer's SAVED bin width ``width`` is exactly 5
    (F-280/F-281: Origin writes it exactly then); a width-less call never reads it."""
    at = head + len(_HEAD)
    a8 = width is not None and width == 5.0
    if b.startswith(_COUNT, at) or (a8 and b.startswith(_COUNT_A8, at)):
        return 0
    if b.startswith(_ENTRY + b"\x2f", at):
        value = b[at + 4]
        if value in (1, 2) and (
            b.startswith(_VALUE_TAIL, at + 5) or (a8 and b.startswith(_VALUE_TAIL_A8, at + 5))
        ):
            return int(value)
    return None


def _heads(b: bytes, span: tuple[int, int]) -> list[int]:
    out: list[int] = []
    pos = span[0]
    while (i := b.find(_HEAD, pos, span[1])) >= 0:
        out.append(i)
        pos = i + 1
    return out


def _records(b: bytes, span: tuple[int, int]) -> list[int]:
    out: list[int] = []
    pos = span[0]
    while (i := b.find(_RECORD, pos, span[1])) >= 0:
        out.append(i)
        pos = i + 1
    return out


def page_hist_plan(
    b: bytes, name: str, layers: Sequence[tuple[int, int]]
) -> dict[int, tuple[tuple[float, float, float], int | None]] | None:
    """``{layer: (triple, DataHeight)}`` for a page's histogram layers, or ``None`` when the records
    cannot be tied to the layers. ``layers`` is ``(layer number, curve count)`` per histogram layer.
    The records are consumed in layer order by curve count; each layer's records must sit under one
    node-block head, a different one per layer, and share one triple."""
    span = page_span(b, name)
    if span is None:
        return None
    records = _records(b, span)
    if len(records) != sum(n for _, n in layers) or any(n < 1 for _, n in layers):
        return None
    heads = _heads(b, span)
    out: dict[int, tuple[tuple[float, float, float], int | None]] = {}
    used: set[int] = set()
    at = 0
    for layer, count in sorted(layers):
        group = records[at : at + count]
        at += count
        owner = {bisect.bisect_left(heads, r) - 1 for r in group}
        triples = {_TRIPLE.unpack_from(b, r + len(_RECORD)) for r in group}
        if len(owner) != 1 or min(owner) < 0 or len(triples) != 1 or owner & used:
            return None
        used |= owner
        triple = next(iter(triples))
        out[layer] = (triple, data_height(b, heads[min(owner)], triple[2]))
    return out


def hist_page_layers(figs: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """The per-page cache ``layer_hist_bins`` shares: ``layers[name]`` lists ``(layer, n curves)``
    of each layer of a named multi-layer page that holds row-less histogram curves, ``n`` counting
    those curves only. A layer that mixes them with XY curves (``fig_CCCVerror`` layers 7, 8, 11,
    12: a step line over the histograms) is listed too: its records are on the page and are consumed
    in layer order, so leaving it out made the page's record count disagree and kept every other
    layer of the page out (F-269). It is never drawn itself (``apply_stat_kinds`` only asks for a
    layer whose curves are ALL histograms)."""
    count: dict[str, int] = {}
    for f in figs:
        count[str(f.get("name") or "")] = count.get(str(f.get("name") or ""), 0) + 1
    layers: dict[str, list[tuple[int, int]]] = {}
    for f in figs:
        name = str(f.get("name") or "")
        n = sum(
            1
            for c in f.get("curves") or []
            if c.get("x") == "" and c.get("plotType") == "histogram"
        )
        if name and count[name] > 1 and n:
            layers.setdefault(name, []).append((int(f.get("layer") or 0), n))
    return {"layers": layers}


def _finite_column(books: Sequence[Any], book: str, name: str) -> np.ndarray | None:
    """The finite values of column ``name`` of book ``book`` (``None``: no such book or column; an X
    column is not a histogram's column here, so it is not looked up)."""
    for bk in books:
        meta = getattr(bk, "metadata", None) or {}
        if str(meta.get("origin_book") or "") != book:
            continue
        names = [str(n) for n in meta.get("origin_column_names") or []]
        if name not in names:
            return None
        col = np.asarray(np.asarray(bk.values, dtype=float)[:, names.index(name)], dtype=float)
        return np.asarray(col[np.isfinite(col)], dtype=float)
    return None


def _axis_shows_a_bin(edges: np.ndarray, fig: Mapping[str, Any]) -> bool:
    """The layer's decoded x range is a real range and overlaps ``[edges[0], edges[-1]]``."""
    lo, hi = fig.get("x_from"), fig.get("x_to")
    if not isinstance(lo, int | float) or not isinstance(hi, int | float) or isinstance(lo, bool):
        return False
    lo, hi = min(float(lo), float(hi)), max(float(lo), float(hi))
    return bool(hi > lo and lo < edges[-1] and hi > edges[0])


def layer_hist_bins(
    b: bytes,
    name: str,
    page_figs: Sequence[Mapping[str, Any]],
    fig: Mapping[str, Any],
    curves: Sequence[Mapping[str, Any]],
    books: Sequence[Any],
    cache: dict[str, Any],
) -> tuple[dict[str, Any] | None, str | None]:
    """``(histBins, None)`` for a provable histogram layer, else ``(None, reason)``; a ``None``
    reason keeps the page's existing one. ``page_figs`` are the page's layers, ``cache`` is the
    per-page cache of :func:`hist_page_layers`, shared by the caller."""
    frames = [o.get("frame") for o in page_figs]
    where = next((i for i, o in enumerate(page_figs) if o.get("layer") == fig.get("layer")), None)
    if where is None or frames[where] is None:
        return None, None  # no decoded frame: the page's own reason stands (not an inset)
    if layer_placement(frames, where) == "refused":
        return None, HISTOGRAM_INSET_NOT_PLACED  # the layer has nowhere to be drawn
    plan = cache.get(name)
    if plan is None:
        plan = cache[name] = page_hist_plan(b, name, cache["layers"].get(name, []))
    layer = int(fig.get("layer") or 0)
    if not plan or layer not in plan:
        return None, None
    (begin, end, width), height = plan[layer]
    norm = _NORM.get(height) if height is not None else None
    if norm is None:
        return None, HISTOGRAM_HEIGHT_UNPROVEN
    bins = {
        "begin": begin,
        "end": end,
        "width": width,
        "closed": "left",
        "lastBin": "full",
        "norm": norm,
    }
    try:
        edges = hist_edges(hist_spec(bins))
    except HistRefusal:
        return None, None
    if not _axis_shows_a_bin(edges, fig):
        return None, HISTOGRAM_AXIS_DIFFERS
    for c in curves:
        values = _finite_column(books, str(c.get("book") or ""), str(c.get("y") or ""))
        if values is None or values.size == 0:
            return None, None
        if float(values.min()) < edges[0] or float(values.max()) >= edges[-1]:
            return None, None  # outside the bins, or on the FINAL edge (not tested)
    return bins, None
