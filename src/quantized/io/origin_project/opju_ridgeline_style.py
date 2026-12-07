"""Styling of a ``.opju`` Stat page: the legend flag, and a ridgeline's colours,
overlap and x title (F-240 to F-249).

Every fact below was proven on Origin 2026b specimens in which only that property
changed (``oracle.json`` steps; the picture is ``specimen.png``), with a negative
control; a shape no specimen shows is left out, never guessed.

**Legend visibility (F-240).** A ``Legend`` object's header ends
``00 <flag> 80 <w> 00 <h> 00 <4 bytes> 8a 01 10 83 06 Legend``. Flag ``0x20`` /
``0x21`` is a drawn legend, ``0x30`` / ``0x31`` a hidden one (bit ``0x10``): the
ridgeline, marginal and Q-Q specimens flip exactly that byte between ``Legend/Show``
0 and 1, and the CDF specimen (whose picture draws no legend) holds ``0x30``. Of the
corpus's 939 legends of this shape none is ``0x30``.

**Ridge colours (F-241).** The page's last colour list (``30 80``, then entries, then
Origin's default palette from its fourth entry) holds the fill of ridge ``k`` in entry
``k``. Entry 0 is ``31 RR GG BB 01`` when set by the user and ``c0 51 2e 01`` while it
is Origin's default grey ``515151`` (the control's picture); entries 1 and 2 are plain
``RR GG BB 01``. Read only for a page of at most three ridges: the fourth entry on was
never drawn by a specimen.

**Overlap (F-242).** The page's second ``fa 8e 03 <u16> 32 8e 01 f7 c0 ff`` field (the
first sits in the legend object, then one per ridge; the value, not the count, is the
gate, because the importer may bind fewer ridges than the page holds) is ``2500`` /
``5000`` / ``7500`` for the group ``Spacing/Gap`` +50 / 0 / -50, and the ridge is that many
``/ 2500`` row spacings high (measured on the pictures: 1, 2, 3 spacings). The Overlap node's
own specimen stores a different field shape, so it reads nothing, as its picture
(unchanged) requires.

**X axis title (F-243).** ``XB``'s header is preceded by ``<flag> 01 <w> 00 <h> 00
<x> ff <y> ff``: flag ``0x22`` shows the title, ``0x32`` hides it (specimens
``x_title`` / ``x_title_shown``, same text). A template (``%(?X)``) is never carried.

Pure library: bytes and figures in, figures out.
"""

from __future__ import annotations

import re
from typing import Any

from quantized.io.origin_project.opju_figure_text import _object_headers
from quantized.io.origin_project.opju_page_titles import _text_after, page_span

__all__ = ["apply_ridgeline_style", "legend_flag"]

_LEGEND = re.compile(
    rb"\x00([\x20\x21\x30\x31])\x80.\x00.\x00....\x8a\x01\x10\x83\x06Legend", re.DOTALL
)
_LIST_TAIL = bytes.fromhex(
    "37ad6b01b177de01cc99000100cbcc017d4e4e018e8e0001fb6501016699cc016fb80201"
)
_ENTRY0_DEFAULT = bytes.fromhex("c0512e01")
_OVERLAP = re.compile(rb"\xfa\x8e\x03(..)\x32\x8e\x01\xf7\xc0\xff", re.DOTALL)
_XB_FLAG = re.compile(rb"([\x22\x32])\x01.\x00.\x00.\xff.\xff$", re.DOTALL)
MAX_RIDGES_COLOURED = 3
_OVERLAP_PROVEN = {2500: 1.0, 5000: 2.0, 7500: 3.0}


def legend_flag(b: bytes, span: tuple[int, int]) -> bool | None:
    """True when the page's first legend is hidden, False when drawn, ``None`` when
    its header is not the proven shape (module docstring)."""
    m = _LEGEND.search(b, *span)
    if m is None:
        return None
    return m.group(1)[0] & 0x10 != 0


def _colours(b: bytes, span: tuple[int, int], n: int) -> list[str] | None:
    """The first ``n`` ridge fills as ``#rrggbb`` from the page's last colour list."""
    at = b.rfind(_LIST_TAIL, span[0], span[1])
    if at < 0 or not 1 <= n <= MAX_RIDGES_COLOURED:
        return None
    head = b[at - 12 : at]
    if b[at - 14 : at - 12] == b"\x30\x80" and head.startswith(_ENTRY0_DEFAULT):
        entries = [bytes.fromhex("515151"), head[4:7], head[8:11]]
        ok = head[7] == 1 and head[11] == 1
    elif b[at - 15 : at - 13] == b"\x30\x80" and b[at - 13 : at - 12] == b"\x31":
        head = b[at - 12 : at]
        entries = [head[0:3], head[4:7], head[8:11]]
        ok = head[3] == 1 and head[7] == 1 and head[11] == 1
    else:
        return None
    return [f"#{e.hex()}" for e in entries[:n]] if ok else None


def _overlap(b: bytes, span: tuple[int, int]) -> float | None:
    hits = list(_OVERLAP.finditer(b, *span))
    if len(hits) < 2:  # the legend's, then one per ridge
        return None
    return _OVERLAP_PROVEN.get(int.from_bytes(hits[1].group(1), "little"))


def _x_title(b: bytes, span: tuple[int, int]) -> str:
    headers = _object_headers(b, *span)
    for i, (pos, name) in enumerate(headers):
        if name != "XB":
            continue
        m = _XB_FLAG.search(b[pos - 10 : pos])
        if m is None or m.group(1) != b"\x22":
            return ""
        stop = headers[i + 1][0] if i + 1 < len(headers) else span[1]
        text = _text_after(b, pos, stop)
        return "" if "%(" in text else text
    return ""


def _x_hidden(b: bytes, span: tuple[int, int]) -> bool:
    """Whether the page's ``XB`` object carries the hidden flag ``0x32`` (F-243)."""
    for pos, name in _object_headers(b, *span):
        if name == "XB":
            m = _XB_FLAG.search(b[pos - 10 : pos])
            return m is not None and m.group(1) == b"2"
    return False


def _style(fig: dict[str, Any], b: bytes, span: tuple[int, int]) -> dict[str, Any]:
    kinds = {c.get("plotType") for c in fig.get("curves") or []}
    hidden = legend_flag(b, span)
    patch: dict[str, Any] = {}
    if hidden is True:
        patch["show_legend"] = False
    if kinds != {"ridgeline"}:
        return patch
    n = len(fig["curves"])
    ridge: dict[str, Any] = {}
    if hidden is not None:
        ridge["legend"] = not hidden
    # Colours are entries BY RIDGE POSITION: a page that lost a ridge (an omission note) would
    # hand its first entries to the wrong ridges, so a partial binding reads no colours.
    colours = None if fig.get("curve_sheet_omitted") else _colours(b, span, n)
    if colours:
        ridge["colors"] = colours
    overlap = _overlap(b, span)
    if overlap is not None:
        ridge["overlap"] = overlap
    title = _x_title(b, span)
    if title:
        ridge["title"] = title
    elif _x_hidden(b, span):
        ridge["x_hidden"] = True  # XB flag 0x32: Origin draws no x title (F-243)
    if ridge:
        patch["ridge"] = ridge
    return patch


def apply_ridgeline_style(figs: list[dict[str, Any]], b: bytes) -> list[dict[str, Any]]:
    """``figs`` with a Stat page's decoded ``show_legend`` and, for a ridgeline page,
    ``ridge`` (``legend`` / ``colors`` / ``overlap`` / ``title``); other figures are
    returned as they were."""
    names: dict[str, int] = {}
    for f in figs:
        names[str(f.get("name") or "")] = names.get(str(f.get("name") or ""), 0) + 1
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        kinds = {c.get("plotType") for c in fig.get("curves") or []}
        span = page_span(b, name) if name and names[name] == 1 else None
        if span is None or not kinds or not kinds <= {"ridgeline", "marginal", "qq"}:
            out.append(fig)
            continue
        out.append({**fig, **_style(fig, b, span)})
    return out
