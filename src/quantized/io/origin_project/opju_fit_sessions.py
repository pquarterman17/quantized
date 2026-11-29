"""The function a saved ``.opju`` fit used (plan item 9, "name an imported fit").

Origin keeps a fit's session as ``<OriginStorage>`` XML inside a page record. The text
is stored as the same token stream ``opju_blocks.rle_expand`` reads: a count byte
``01..7f`` then that many literal bytes (so a count byte sits inside the text every
127 bytes), and ``c0..ff`` for a repeated byte (``6.3333`` is ``6.`` ``cb 33`` ``04``).
:func:`text_blobs` re-assembles it. A blob's tail can run into binary framing, so the
text is cut at the first byte below 0x20 and never parsed as a whole document; the
fields are read by pattern.

**The proven field** (ledger F-119). The fit's final state is the ``NLT`` tree: a run of
parameter-name nodes ``<n_A NodeID="..">A</n_A>`` (each preceded by its value
``<A NodeID="..">9.5</A>``) followed, within a few hundred characters, by the fitted
function ``<func NodeID="..">Line</func>``. ``fitreport2.opju`` (a specimen: Origin's
Line fit of x = 1..8, y = 9.5 - 1.5 x) stores ``Line`` with ``A = 9.5``, ``B = -1.5``,
and the same tree appears in the public ``Degree of impact ...`` file
(``AsymmetricGaussLT``, 5 parameters). The ``<func>`` WITHOUT a ``NodeID`` is an XF
variable (``NLBEGIN`` input, ``ADDTOOL_QUICKFIT`` memory), not the fit's function:
``Hc2 data.opju`` stores ``Gauss`` there beside a fit whose parameters are ``A, Tc, n``.
Only the ``NodeID`` form beside its own parameter run is read.

The data the fit ran on is the ``<Data1>`` node's ``<x1>`` / ``<y1>`` range
(``[FitBook]Sheet1!A[1*:8*]``), read only when exactly one ``Data`` node sits between
the previous parameter run and this one; otherwise the session has no source and is not
attached to any book (a fit on a graph page's multi-fit history).

Fail closed: a parameter without a finite value, a name tag that disagrees with its
content, a repeated parameter name, or a function with no parameter run yields no
session.
"""

from __future__ import annotations

import dataclasses
import html
import math
import re
from collections.abc import Mapping, Sequence
from typing import NamedTuple

from quantized.calc.fit_origin_names import map_origin_function, registry_start
from quantized.datastruct import DataStruct
from quantized.io.origin_project.opju_memo import last_call

__all__ = ["FIT_SESSIONS_KEY", "FitSession", "fit_sessions", "mark_fit_sessions", "text_blobs"]

FIT_SESSIONS_KEY = "origin_fit_sessions"

_MAX_BLOB = 4_000_000
_MAX_GAP = 1500  # parameter-run to function, and between two parameters of one run
_START = re.compile(rb"<OriginStorage>")
_FUNC = re.compile(r'<func NodeID="\d+">([^<]{1,80})</func>')
_PARAM = re.compile(r'<n_([^ >/]{1,40})(?: NodeID="\d+")?>([^<]{1,40})</n_\1>')
_DATA = re.compile(r"<Data(\d+)>")
_RANGE = re.compile(r"^\[(?P<book>[^\]]+)\](?P<sheet>\"[^\"]*\"|[^!]*)!(?P<col>[A-Za-z]{1,3})")


class FitSession(NamedTuple):
    function: str
    params: tuple[tuple[str, float], ...]  # Origin's order
    book: str | None  # the data's workbook, when the session names one
    sheet: str | None
    x_col: str | None
    y_col: str | None
    offset: int


def _literal_run(b: bytes, p: int) -> bytes:
    out = bytearray()
    n = len(b)
    while p < n and len(out) < _MAX_BLOB:
        t = b[p]
        if 0xC0 <= t and p + 2 <= n:
            chunk = bytes((b[p + 1],)) * ((t & 0x3F) + 3)
            step = 2
        elif 1 <= t <= 0x7F and p + 1 + t <= n:
            chunk = b[p + 1 : p + 1 + t]
            step = 1 + t
        else:
            break
        bad = next((i for i, c in enumerate(chunk) if c < 0x20 and c not in (9, 10, 13)), None)
        if bad is not None:
            out += chunk[:bad]
            break
        out += chunk
        p += step
    return bytes(out)


@last_call
def text_blobs(b: bytes) -> list[tuple[int, str]]:
    """Every ``<OriginStorage>`` text blob that holds a fit tree, as
    ``(offset of its first count byte, text)``."""
    found: list[tuple[int, str]] = []
    covered = 0
    for m in _START.finditer(b):
        s = m.start()
        if s < covered or s == 0 or not 1 <= b[s - 1] <= 0x7F:
            continue
        raw = _literal_run(b, s - 1)
        covered = s - 1 + len(raw)
        if b"NodeID" in raw and b"<func " in raw:
            found.append((s - 1, raw.decode("utf-8", "replace")))
    return found


def _float(text: str) -> float | None:
    try:
        v = float(text)
    except ValueError:
        return None
    return v if math.isfinite(v) else None


def _source(span: str) -> tuple[str, str, str, str] | None:
    if len(_DATA.findall(span)) != 1:
        return None
    refs = []
    for tag in ("x1", "y1"):
        m = re.search(rf"<{tag}>([^<]{{1,200}})</{tag}>", span)
        r = _RANGE.match(html.unescape(m.group(1))) if m else None
        if r is None:
            return None
        refs.append(r)
    x, y = refs
    if x["book"] != y["book"] or x["sheet"] != y["sheet"]:
        return None
    return x["book"], x["sheet"].strip('"'), x["col"], y["col"]


def _runs(text: str) -> list[list[re.Match[str]]]:
    runs: list[list[re.Match[str]]] = []
    for m in _PARAM.finditer(text):
        if runs and m.start() - runs[-1][-1].end() <= _MAX_GAP:
            runs[-1].append(m)
        else:
            runs.append([m])
    return runs


def _blob_sessions(offset: int, text: str) -> list[FitSession]:
    runs = _runs(text)
    out: list[FitSession] = []
    for k, run in enumerate(runs):
        func = _FUNC.search(text, run[-1].end(), run[-1].end() + _MAX_GAP)
        if func is None:
            continue
        if k + 1 < len(runs) and runs[k + 1][0].start() < func.start():
            continue  # the function belongs to the next run
        names = [m.group(2) for m in run]
        if any(m.group(1) != m.group(2) for m in run) or len(set(names)) != len(names):
            continue
        lo = runs[k - 1][-1].end() if k else 0
        values: list[float] = []
        prev = lo
        for m in run:
            tag = re.escape(m.group(1))
            hits = list(
                re.finditer(
                    rf'<{tag}(?: NodeID="\d+")?>([^<]{{1,40}})</{tag}>', text[prev : m.start()]
                )
            )
            v = _float(hits[-1].group(1)) if hits else None
            if v is None:
                break
            values.append(v)
            prev = m.end()
        else:
            src = _source(text[lo : run[0].start()])
            book, sheet, x_col, y_col = src if src else (None, None, None, None)
            out.append(
                FitSession(
                    func.group(1),
                    tuple(zip(names, values, strict=True)),
                    book,
                    sheet,
                    x_col,
                    y_col,
                    offset + func.start(),
                )
            )
    return out


@last_call
def fit_sessions(b: bytes) -> list[FitSession]:
    """Every fit session in the file, in file order."""
    out: list[FitSession] = []
    for offset, text in text_blobs(b):
        out += _blob_sessions(offset, text)
    return out


def _book_for(books: Sequence[DataStruct], s: FitSession) -> int | None:
    """The one book the session's data range names: its FIRST sheet (``Sheet1``), whose X
    column and Y column both exist there. Another sheet name is not resolved (a sheet's
    position is not its name), so it attaches to nothing."""
    if not (s.book and s.x_col and s.y_col) or s.sheet != "Sheet1":
        return None
    hits = [
        i
        for i, ds in enumerate(books)
        if str(ds.metadata.get("origin_book", "")) == s.book
        and str(ds.metadata.get("x_column_name", "")) == s.x_col
        and s.y_col in [str(c) for c in ds.metadata.get("origin_column_names") or []]
    ]
    return hits[0] if len(hits) == 1 else None


def _record(ds: DataStruct, s: FitSession) -> dict[str, object]:
    names = [n for n, _ in s.params]
    values = [v for _, v in s.params]
    mapped = map_origin_function(s.function, names)
    rec: dict[str, object] = {
        "function": s.function,
        "model": mapped.model,
        "refusal": mapped.refusal,
        "params": [{"name": n, "value": v} for n, v in s.params],
        "xColumn": s.x_col,
        "yColumn": s.y_col,
        "yChannel": [str(c) for c in ds.metadata.get("origin_column_names") or []].index(
            str(s.y_col)
        ),
    }
    if mapped.model:
        rec["p0"] = registry_start(mapped.model, values)
    return rec


def mark_fit_sessions(books: list[DataStruct], raw: bytes) -> list[DataStruct]:
    """Stamp ``origin_fit_sessions`` (a list of records) on each book a session ran on."""
    if b"func" not in raw:
        return books
    per_book: dict[int, list[dict[str, object]]] = {}
    for s in fit_sessions(raw):
        i = _book_for(books, s)
        if i is None:
            continue
        rec = _record(books[i], s)
        if rec not in per_book.setdefault(i, []):
            per_book[i].append(rec)
    if not per_book:
        return books
    out = list(books)
    for i, recs in per_book.items():
        md: Mapping[str, object] = {**books[i].metadata, FIT_SESSIONS_KEY: recs}
        out[i] = dataclasses.replace(books[i], metadata=dict(md))
    return out
