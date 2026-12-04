"""``.opju`` heatmap / contour / ternary layers: the plot bound to its matrix or XYZ columns.

A graph layer's curve token (``opju_curve_token``) names ONE dataset id and
its record's byte 76 the plot type (``DataPlot::GetPlotType()``). An XY curve
resolves that id through the column-id table (``opju_figure_curves``); a map
plot names a dataset that table deliberately leaves out:

* **Matrix plots** -- 105 heatmap, 226 contour, 220 image (plan item 7 code
  table). The id is the matrix object's own column record, in the matrix
  book's page span: designation code 0, NO short name (offset 18 is NUL),
  flags 0x01 / 0x60 (``opju_column_fixed`` layout). A page holding exactly
  one such record and no named column is a one-matrix book; its id maps to
  the page name, which is the imported matrix book's ``origin_book``.
* **XYZ contour** -- 243. The id is the Z column (designation code 5,
  flags 0x00 / 0x60); its record's offset-35 associated id is its Y, whose
  own associated id is its X: the plot is ``(X, Y, Z)``.
* **Ternary** -- a scatter / line / line+symbol (201 / 200 / 202) on a page
  made from Origin's ``Ternary`` template, bound to a Z column the same way:
  Origin's axes are ``(A, B, C)`` = ``(X, Y, Z)`` in that order.

Evidence (Origin 2026b Student COM, ``DataPlot::GetRangeString`` /
``GetDatasetName``, 2026-11-15): ``heatmap_matrix`` ``[Mat]MSheet1!1``,
``contour_matrix`` ``[Mat]MSheet1!1``, ``contour_xyz``
``[XYZ]Sheet1!(A"x",B"y",C"height")``, ``ternary`` ``[Tern]Sheet1!(A,B,C)``
with ``GetCoordinateType()`` 2 -- every one equal to the chain above. Real
corpus: see ``ORIGIN_PLOT_TYPE_PARITY_PLAN`` item 7.

* **Ternary contour** -- plot 243 on a ``Ternary*`` page: the plotted Z column
  is the VALUE; X / Y come from its chain and the one other Z column on that
  Y is the third composition (``ternary`` gets ``z``; ledger F-135). A polar
  map (105 on a polar template) stays the matrix heatmap (F-136).

The figure gets ``map`` (``{"book", "kind"[, "x", "y", "z"]}``) or
``ternary`` (``{"book", "a", "b", "c"}``) only when that plot is the layer's
ONLY token: a map with XY overlays, a second map, a matrix book with more
than one matrix object, or a column on another sheet fails closed (the layer
keeps what it had). A matrix map's colour scale (levels and colours) is read by ``opju_map_scale``
into ``map_scale``; a map whose record holds no complete table carries
``map_scale_not_decoded`` (quantized draws its own colormap over the data's own
Z range). A map plot type whose dataset does not resolve is never
drawn as an XY line: ``map_plot_not_decoded`` names it instead.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from quantized.io.origin_project.opju_column_fixed import record_prefix
from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN, column_id_records, token_id
from quantized.io.origin_project.opju_layer_kind import page_layer_kind
from quantized.io.origin_project.opju_map_scale import decode_map_scale
from quantized.io.origin_project.opju_plot_gates import PLOT_TYPE_OFF
from quantized.io.origin_project.opju_style_record import opju_style_record
from quantized.io.origin_project.opju_vm_links import vm_refs

__all__ = [
    "MAP_NOT_DECODED",
    "MAP_SCALE",
    "MAP_SCALE_NOT_DECODED",
    "MapIds",
    "bind_map_books",
    "layer_map",
    "map_ids",
]

MATRIX_KINDS = {105: "heatmap", 226: "contour", 220: "image"}
XYZ_CONTOUR = 243
_XY_TYPES = frozenset({200, 201, 202})  # a ternary layer's curves
MAP_SCALE_NOT_DECODED = "map_scale_not_decoded"
MAP_SCALE = "map_scale"
_TOKEN_POS = "_token_pos"  # internal: the matrix plot's curve token, never returned
MAP_NOT_DECODED = "map_plot_not_decoded"
_TERNARY = ((re.compile(rb"(?i)ternary"), "ternary"),)
_Z_CODE = 5
# Z column fixed flags (offsets 37 / 38): (0x00, 0x60) on a column Origin
# designated after the fact, (0x20, 0x61) on one made Z with its sheet
# (``ternary_map`` specimen, ``designations.opju``); both are plain Z columns.
_Z_FLAGS = ((0x00, 0x60), (0x20, 0x61))


@dataclass(frozen=True)
class MapIds:
    """``matrix``: id -> one-matrix book page; ``z``: Z column id -> (book,
    name, Y id); ``cols``: X / Y column id -> (book, name, associated id);
    ``pages``: the matrix book pages (book pages, not graph pages); ``vm``: a virtual
    matrix's plot id (its stub's ordinal, ``opju_vm_links``) -> its book name."""

    matrix: dict[int, str] = field(default_factory=dict)
    z: dict[int, tuple[str, str, int]] = field(default_factory=dict)
    cols: dict[int, tuple[str, str, int, int]] = field(default_factory=dict)
    pages: frozenset[str] = frozenset()
    vm: dict[int, str] = field(default_factory=dict)


def _name(buf: bytes, lit: bytes) -> str | None:
    end = buf.find(b"\x00", 18, 30)
    if end < 0 or not all(lit[18:end]):
        return None
    try:
        return buf[18:end].decode("ascii")
    except UnicodeDecodeError:
        return None


def map_ids(b: bytes, pages: Sequence[tuple[int, str]]) -> MapIds:
    """Matrix-object and column ids of every book page (module docstring)."""
    matrix: dict[int, str] = {}
    z: dict[int, tuple[str, str, int]] = {}
    cols: dict[int, tuple[str, str, int, int]] = {}
    seen: dict[int, tuple[str, str]] = {}
    poisoned: set[int] = set()
    bounds = [*pages, (len(b), "")]
    for (start, page), (end, _next) in zip(bounds, bounds[1:], strict=False):
        unnamed: list[int] = []
        named = False
        for off, cid, _fields in column_id_records(b, start, end):
            got = record_prefix(b, off)
            if got is None:
                continue
            buf, lit = got
            name = _name(buf, lit)
            if name is None or int.from_bytes(buf[4:6], "little") != cid:
                continue
            if seen.get(cid, (page, name)) != (page, name):
                poisoned.add(cid)
            seen[cid] = (page, name)
            code, flags = buf[17], (buf[37], buf[38])
            assoc = int.from_bytes(buf[35:37], "little")
            if not name:
                if code == 0 and flags == (0x01, 0x60) and assoc == 0:
                    unnamed.append(cid)
                continue
            named = True
            if code == _Z_CODE and flags in _Z_FLAGS:
                z[cid] = (page, name, assoc)
            elif code in (0, 3):
                cols[cid] = (page, name, assoc, code)
        if len(unnamed) == 1 and not named:
            matrix[unnamed[0]] = page
    for cid in poisoned:
        for d in (matrix, z, cols):
            d.pop(cid, None)
    vm = {o: r.name for o, r in vm_refs(b, link=False).items()}
    for cid in set(vm) & set(matrix):  # one plot id, two readings: neither is trusted
        del vm[cid], matrix[cid]
    return MapIds(matrix, z, cols, frozenset(matrix.values()), vm)


def _xyz(ids: MapIds, cid: int, off_sheet: Mapping[int, str]) -> tuple[str, str, str, str] | None:
    """``(book, X, Y, Z)`` of a Z column: Z -> its Y -> the Y's X, one book,
    first sheet (an id on another sheet fails closed)."""
    zc = ids.z.get(cid)
    yc = ids.cols.get(zc[2]) if zc else None
    xc = ids.cols.get(yc[2]) if yc else None
    if zc is None or yc is None or xc is None or (yc[3], xc[3]) != (0, 3):
        return None
    if len({zc[0], yc[0], xc[0]}) != 1 or {cid, zc[2], yc[2]} & set(off_sheet):
        return None
    return zc[0], xc[1], yc[1], zc[1]


def _ternary_value(ids: MapIds, cid: int, off_sheet: Mapping[int, str]) -> dict[str, str] | None:
    """A ternary CONTOUR's ``{book, a, b, c, z}``: ``cid`` is the plotted VALUE
    column (Z), its Y / X come from the association chain, and the third
    composition column is the ONE other Z column on the same Y (``ternary_map``
    specimen: X, Y, Z, Z-value; Origin's axes read A, B, C and the colour bar
    the value). Any other shape fails closed."""
    zc = ids.z.get(cid)
    if zc is None or cid in off_sheet:
        return None
    abc = _xyz(ids, cid, off_sheet)  # (book, X, Y, value): the chain, value last
    if abc is None:
        return None
    others = [
        (k, v)
        for k, v in ids.z.items()
        if k != cid and v[0] == zc[0] and v[2] == zc[2] and k not in off_sheet
    ]
    if len(others) != 1:
        return None
    return {"book": abc[0], "a": abc[1], "b": abc[2], "c": others[0][1][1], "z": abc[3]}


def _is_ternary_page(b: bytes, page: tuple[int, str], cache: dict[str, bool]) -> bool:
    if "t" not in cache:
        cache["t"] = page_layer_kind(b, page[0], page[1], _TERNARY) == "ternary"
    return cache["t"]


def layer_map(
    b: bytes,
    start: int,
    end: int,
    ids: MapIds,
    off_sheet: Mapping[int, str],
    page: tuple[int, str] | None,
) -> dict[str, Any]:
    """The ``map`` / ``ternary`` keys for the layer whose tokens lie in
    ``b[start:end]`` (module docstring); ``{}`` when it has no map plot."""
    tokens = list(CURVE_TOKEN.finditer(b, start, end))
    found: list[dict[str, Any]] = []
    plain = 0  # tokens that are not a map plot
    undecoded = False
    ternary: bool | None = None
    cache: dict[str, bool] = {}
    for m in tokens:
        cid = token_id(b, m)
        rec = opju_style_record(b, m.start() + 3)
        pt = rec[PLOT_TYPE_OFF] if rec is not None and len(rec) > PLOT_TYPE_OFF else None
        if pt in MATRIX_KINDS:
            book = ids.matrix.get(cid) if cid is not None else None
            if book is None and cid is not None:
                book = ids.vm.get(cid)  # a virtual matrix: bound only if its book was built
            if book is not None:
                spec = {"book": book, "kind": MATRIX_KINDS[pt]}
                found.append({"map": spec, _TOKEN_POS: m.start()})
            else:
                undecoded = True
        elif pt == XYZ_CONTOUR and page is not None and _is_ternary_page(b, page, cache):
            tv = None if cid is None else _ternary_value(ids, cid, off_sheet)
            if tv is None:
                undecoded = True
            else:
                found.append({"ternary": tv})
        elif pt == XYZ_CONTOUR:
            xyz = None if cid is None else _xyz(ids, cid, off_sheet)
            if xyz is None:
                undecoded = True
            else:
                bk, x, y, z = xyz
                found.append({"map": {"book": bk, "kind": "contour", "x": x, "y": y, "z": z}})
        elif pt in _XY_TYPES and cid in ids.z and page is not None:
            if ternary is None:
                ternary = page_layer_kind(b, page[0], page[1], _TERNARY) == "ternary"
            abc = _xyz(ids, cid, off_sheet) if ternary else None
            if abc is None:
                plain += 1
            else:
                bk, a, bb, c = abc
                found.append({"ternary": {"book": bk, "a": a, "b": bb, "c": c}})
        else:
            plain += 1
    if len(found) == 1 and not plain and not undecoded:
        pos = found[0].pop(_TOKEN_POS, None)
        # a contour's level table is not proven to be this one: heatmaps only
        heat = found[0].get("map", {}).get("kind") == "heatmap"
        scale = decode_map_scale(b, pos) if pos is not None and heat else None
        if scale is not None:  # the colour scale: its levels and colours (opju_map_scale, F-375)
            return {**found[0], MAP_SCALE: scale}
        return {**found[0], MAP_SCALE_NOT_DECODED: True}
    if found or undecoded:
        return {MAP_NOT_DECODED: True}
    return {}


def bind_map_books(figs: list[dict[str, Any]], books: Sequence[Any]) -> list[dict[str, Any]]:
    """Keep a figure's ``map`` / ``ternary`` only when the import produced its
    book -- a matrix map's book as a matrix (``origin_matrix``), an XYZ /
    ternary book as a worksheet; else drop it for ``map_plot_not_decoded``."""
    kinds: dict[str, bool] = {}
    for bk in books:
        meta = getattr(bk, "metadata", {}) or {}
        name = str(meta.get("origin_book") or "")
        if name and "@" not in name:
            kinds.setdefault(name, bool(meta.get("origin_matrix")))
    out: list[dict[str, Any]] = []
    for fig in figs:
        spec = fig.get("map") or fig.get("ternary")
        if not spec:
            out.append(fig)
            continue
        want_matrix = "map" in fig and "z" not in spec
        if kinds.get(str(spec.get("book"))) is want_matrix:
            out.append(fig)
            continue
        gone = ("map", "ternary", MAP_SCALE, MAP_SCALE_NOT_DECODED)
        rest = {k: v for k, v in fig.items() if k not in gone}
        out.append({**rest, MAP_NOT_DECODED: True})
    return out
