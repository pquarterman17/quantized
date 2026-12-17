"""Where a box page's tick labels, sub-groups and box spacing are stored in a ``.opju`` (F-387+).

Both settings are PLAIN FIELDS, found by comparing Origin-built specimens AFTER unpacking them (the
packed bytes differ only in lengths and timestamps; see ``docs/origin_re/ORIGIN_CONVENTIONS.md``).

**The label row** (``Axes/X/Labels/BottomLabels/ColumnLabelType``). After a graph page's header the
layer's axis records are packed ``80 <clen> <tokens>`` blocks (``opju_blocks.rle_expand``) whose
expansion is 519 bytes: ``11 00 00 00 00 00 0b`` then a u16 id at 15. Per axis there are two records
with id ``f7 ff``, one per side, in the order X bottom, X top, Y left, Y right (a 2D layer holds
exactly four). Byte 37 is the side's ``Labels/All/Type`` code (``0`` numeric, ``2``, ``6`` column
labels, ``10`` a dataset (tree 8)); byte 38 is ``0x40 | ColumnLabelType`` (0 long name, 3 comments;
1, 2 and 4 name rows that are empty in every specimen, so they are not named).

**The prefix** is the text of the object ``PB`` (the bottom labels' ``Prefix``), framed like the
``O?`` / ``F?`` tick-divide objects: ``3e 00 3e 00 c2 ff c2 ff 91 02 PB ... 00 80 <clen> <tokens>``.

**The sub-grouping.** A layer's plots each have a record ``0a <clen> <tokens>`` that expands to a
chain of tagged chunks (``<type> 11 11 11 <u16> <u16> <u32> ...``) beginning ``3d``, ``46``,
``51``. In the first plot's chunk ``51`` the byte at +122 is
``Groups/All/Subgrouping/SubgroupColLabel`` (0 none, 3 comments) and the byte at +196 is
``Spacing/SubgroupGap``.

Everything is read strictly: a record that does not expand exactly, a page whose record counts
are not the 2D shape, or a value outside the proven set reads NOTHING.

Pure library: bytes in, values out.
"""

from __future__ import annotations

import re
from typing import Any

from quantized.io.origin_project.opju_blocks import rle_expand

__all__ = [
    "LABEL_ROWS",
    "SUBGROUP_ROWS",
    "TOP_LABELS_SHOWN",
    "axis_label_fields",
    "bottom_label_type",
    "custom_label_text",
    "page_prefix",
    "plot_group_fields",
    "top_label_row",
]

LABEL_ROWS = {0: "long_name", 3: "comments"}  # proven by specimen + COM (F-381)
SUBGROUP_ROWS = {0: "none", 3: "comments"}
_AXIS_LEN = 519
_AXIS_HEAD = re.compile(rb"\x80(.)\x01\x11\x82\x01\x0b", re.DOTALL)
_CHUNK_MAGIC = re.compile(rb"([\x01-\xff])\x11\x11\x11", re.DOTALL)
_PB = re.compile(rb"\x3e\x00\x3e\x00\xc2\xff\xc2\xff\x91\x02PB")
_BODY_SEARCH = 24
_SIDE_ID = b"\xf7\xff"
TOP_LABELS_SHOWN = 0x40  # byte 38 of a side record: the side's labels are on (F-1302, F-1480)


def _varint(b: bytes, p: int) -> tuple[int, int]:
    v = s = 0
    while p < len(b):
        c = b[p]
        p += 1
        v |= (c & 0x7F) << s
        s += 7
        if not c & 0x80:
            return v, p
    return 0, p


def axis_label_fields(region: bytes) -> dict[str, Any] | None:
    """The bottom labels' type and row, or ``None`` when the layer is not the 2D shape or a value is
    outside the proven set. ``{"type": 6, "row": "comments" | "long_name"}``."""
    sides: list[bytes] = []
    total = 0
    for m in _AXIS_HEAD.finditer(region):
        e = rle_expand(region, m.start() + 2, m.group(1)[0], 4096)
        if e is None or len(e) != _AXIS_LEN or e[6] != 0x0B:
            continue
        total += 1
        if e[15:17] == _SIDE_ID:
            sides.append(e)
    if len(sides) != 4 or total != 12:
        return None
    bottom, top = sides[0], sides[1]
    if bottom[37] != top[37] or bottom[37] != 6 or not bottom[38] & 0x40:
        return None  # only column labels are proven; both X sides must agree
    row = LABEL_ROWS.get(bottom[38] & 0x3F)
    return None if row is None else {"type": 6, "row": row}


def top_label_row(region: bytes) -> str | None:
    """``"comments"`` when the page's TOP X labels are SHOWN with the Comments row (the header band
    of mcm Graph124 / Graph125, F-1302, F-1480), else ``None``.

    The top side record (the second ``f7 ff`` record of the page's 2D shape) has byte 37 = 6
    (column labels, as the bottom side) and byte 38 = ``0x40 | ColumnLabelType``: bit ``0x40`` is
    the side's "labels shown" flag (``opju_tick_labels``). Sweep of the corpus (2026-12-17, 1,095
    layers of the 2D shape in 359 files): ``0x43`` on exactly Graph124 and Graph125; ``0x03`` (the
    row set, the labels hidden) on four OverallError pages, which carry no band; ``0x4b`` (the
    nested rows, type 11) on three pages, not read here."""
    sides: list[bytes] = []
    total = 0
    for m in _AXIS_HEAD.finditer(region):
        e = rle_expand(region, m.start() + 2, m.group(1)[0], 4096)
        if e is None or len(e) != _AXIS_LEN or e[6] != 0x0B:
            continue
        total += 1
        if e[15:17] == _SIDE_ID:
            sides.append(e)
    if len(sides) != 4 or total != 12:
        return None
    top = sides[1]
    if top[37] != 6 or not top[38] & TOP_LABELS_SHOWN:
        return None
    return "comments" if top[38] & 0x3F == 3 else None


def bottom_label_type(region: bytes) -> int | None:
    """The bottom X labels' ``Labels/All/Type`` code (record byte 37) of a page in the 2D shape
    (four side records, twelve axis records), or ``None`` for any other shape. 6 is the proven
    column-label row (``axis_label_fields``); 13 is a custom label text (``custom_label_text``,
    F-829)."""
    sides: list[bytes] = []
    total = 0
    for m in _AXIS_HEAD.finditer(region):
        e = rle_expand(region, m.start() + 2, m.group(1)[0], 4096)
        if e is None or len(e) != _AXIS_LEN or e[6] != 0x0B:
            continue
        total += 1
        if e[15:17] == _SIDE_ID:
            sides.append(e)
    return sides[0][37] if len(sides) == 4 and total == 12 else None


_XBL = re.compile(rb"\xc2\xff\x91\x03XBL.{0,16}?\x0a([ -~]{1,300})\x00", re.DOTALL)


def custom_label_text(region: bytes) -> str | None:
    """The text of the page's ``XBL`` object (the bottom tick labels of a layer whose label type is
    13), the category names joined by one space (``SOC Temperature SOH_Q SOH_R`` on
    SOP_meas fig_SHAP_stability, ``Adelie Chinstrap Gentoo`` on fig04_box_raw_penguins Graph9), or
    ``None`` when there is not exactly one."""
    found = _XBL.findall(region)
    return found[0].decode("ascii") if len(found) == 1 else None


def page_prefix(region: bytes) -> str | None:
    """The bottom labels' prefix text (``""`` when the page has no ``PB`` object), or ``None`` when
    the object is there and its body does not read."""
    heads = [m.end() for m in _PB.finditer(region)]
    if not heads:
        return ""
    if len(heads) != 1:
        return None
    start = heads[0]
    window = region[start : start + _BODY_SEARCH + 4]
    k = window.find(b"\x00\x80")
    if k < 0 or k > _BODY_SEARCH:
        return None
    clen = window[k + 2] if k + 2 < len(window) else 0
    body = rle_expand(region, start + k + 3, clen, 256)
    if not body or b"\x00" not in body:
        return None
    raw = body.split(b"\x00", 1)[0]
    if not all(0x20 <= c < 0x7F for c in raw):
        return None
    return raw.decode("ascii")


def plot_runs(region: bytes) -> list[tuple[bytes, list[int]]]:
    """``(expansion, chunk starts)`` of every plot record's packed run, in file order: the run
    whose chunks open ``3D``, ``46``, ``51`` (types are the first byte of each chunk)."""
    out: list[tuple[bytes, list[int]]] = []
    p = 0
    while True:
        p = region.find(b"\x0a", p)
        if p < 0:
            return out
        n, q = _varint(region, p + 1)
        if 20 <= n < 8000 and q + n <= len(region):
            e = rle_expand(region, q, n, 8192)
            if e is not None:
                starts = [m.start() for m in _CHUNK_MAGIC.finditer(e)]
                if [e[s] for s in starts[:3]] == [0x3D, 0x46, 0x51]:
                    out.append((e, starts))
                    p = q + n
                    continue
        p += 1


def _plot_chunks(region: bytes) -> list[bytes]:
    """The ``51`` chunk (641 bytes with its header) of every plot record, in file order."""
    return [
        e[starts[2] : starts[3] if len(starts) > 3 else len(e)] for e, starts in plot_runs(region)
    ]


def plot_group_fields(region: bytes, n_plots: int) -> dict[str, Any] | None:
    """``{"col_label": 0 | 3, "gap": <SubgroupGap>}`` of the page's plots, or ``None``.

    The plot records must be exactly ``n_plots`` and the setting is the FIRST plot's (Origin reads
    the group's settings from it); every other plot must carry the same row."""
    chunks = _plot_chunks(region)
    if len(chunks) != n_plots or n_plots < 1 or any(len(c) < 200 for c in chunks):
        return None
    col = chunks[0][122]
    if col not in SUBGROUP_ROWS or any(c[122] != col for c in chunks):
        return None
    return {"col_label": col, "gap": chunks[0][196]}
