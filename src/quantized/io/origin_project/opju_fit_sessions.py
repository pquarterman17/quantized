"""The function a saved ``.opju`` fit used (plan item 9, "name an imported fit").

Origin keeps a fit's session as ``<OriginStorage>`` XML inside a page record. The text
is stored as the same token stream ``opju_blocks.rle_expand`` reads: a count byte
``01..7f`` then that many literal bytes (so a count byte sits inside the text every
127 bytes), and ``c0..ff`` for a repeated byte (``6.3333`` is ``6.`` ``cb 33`` ``04``).
:func:`text_blobs` re-assembles it. A blob's tail can run into binary framing, so the
text is cut at the first byte below 0x20 and never parsed as a whole document; the
fields are read by pattern.

**The proven field** (ledger F-123, F-1520). A fit's tree is a run of parameter-name nodes
``<n_A>A</n_A>`` (each preceded by its value ``<A>9.5</A>``, with its ``f_A`` / ``lbon_A`` /
``lb_A`` settings) followed, within a few hundred characters, by the fitted function
``<func>Line</func><nfuncparams>2</nfuncparams>``, whose count must equal the run's length.
The tree is under ``<NLT>`` (nodes carry ``NodeID``) or under ``<TT>`` (some carry none): both
are read and duplicates collapse. A ``<func>`` without ``nfuncparams`` is an XF variable
(``NLBEGIN`` input, ``ADDTOOL_QUICKFIT`` memory), not the fit's function.

The data is the ``<Data1>`` node's ``<x1>`` / ``<y1>`` range (``[FitBook]Sheet1!A[1*:8*]``),
read only when exactly one ``Data`` node sits between the previous parameter run and this one.
That text holds the sheet's NAME at fit time and is not updated by a rename, so it is never
used to pick a sheet: ``opju_fit_source`` does that from the operation's ``DataRangeUID``.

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
from quantized.io.origin_project.opju_fit_source import FitSource, locate_fits
from quantized.io.origin_project.opju_memo import last_call

__all__ = ["FIT_SESSIONS_KEY", "FitSession", "fit_sessions", "mark_fit_sessions", "text_blobs"]

FIT_SESSIONS_KEY = "origin_fit_sessions"

_MAX_BLOB = 4_000_000
_MAX_GAP = 1500  # parameter-run to function, and between two parameters of one run
_START = re.compile(rb"<OriginStorage>")
_FUNC = re.compile(
    r'<func(?: NodeID="\d+")?>([^<]{1,80})</func>'
    r'<nfuncparams(?: NodeID="\d+")?>(\d+)\.?</nfuncparams>'
)
_MISSING = -1.23456789e-300  # Origin's missing value, as it writes it in a tree
_UID = re.compile(r'DataRangeUID="(\d+)"')
_ROWS = re.compile(r"\[(\d+)(\*?):(\d+)(\*?)\]$")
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
    uid: int | None = None  # the operation's data range object, when the tree names one
    rows: tuple[int, int] | None = None  # 0-based inclusive rows typed in the range, else all
    weighting: str = ""  # Origin's words: "No Weighting", "Instrumental (=1/ei^2)", ...
    w_col: str | None = None
    fixed: tuple[bool, ...] = ()
    lower: tuple[float | None, ...] = ()
    upper: tuple[float | None, ...] = ()
    constraints: int = 0
    pts: int | None = None
    ssr: float | None = None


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
    return v if math.isfinite(v) and v != _MISSING else None


def _ref(span: str, tag: str) -> re.Match[str] | None:
    m = re.search(rf"<{tag}>([^<]{{1,200}})</{tag}>", span)
    return _RANGE.match(html.unescape(m.group(1))) if m else None


def _source(span: str) -> dict[str, object]:
    """The ``FitSession`` fields the one ``Data`` node of ``span`` gives (empty: no source)."""
    if len(_DATA.findall(span)) != 1:
        return {}
    x, y = _ref(span, "x1"), _ref(span, "y1")
    if x is None or y is None or x["book"] != y["book"] or x["sheet"] != y["sheet"]:
        return {}
    rows = _ROWS.search(x.string)
    weight = re.search(r"<wmethod1>([^<]{0,80})</wmethod1>", span)
    w = _ref(span, "wdata1")
    return {
        "book": x["book"],
        "sheet": x["sheet"].strip('"'),
        "x_col": x["col"],
        "y_col": y["col"],
        # a starred end is "to the last row": Origin's own spelling of the whole column
        "rows": (int(rows[1]) - 1, int(rows[3]) - 1) if rows and not (rows[2] or rows[4]) else None,
        "weighting": html.unescape(weight[1]) if weight else "",
        "w_col": w["col"] if w else None,
    }


def _node(text: str, tag: str) -> float | None:
    hits = re.findall(rf'<{re.escape(tag)}(?: NodeID="\d+")?>([^<]{{1,40}})</', text)
    return _float(hits[-1]) if hits else None


def _settings(text: str, names: Sequence[str]) -> dict[str, object]:
    """Each parameter's fixed flag and bounds, from the nodes of one tree."""
    fixed = tuple(bool(_node(text, f"f_{n}")) for n in names)
    bounds = [
        tuple(_node(text, f"{side}_{n}") if _node(text, f"{side}on_{n}") else None for n in names)
        for side in ("lb", "ub")
    ]
    return {"fixed": fixed, "lower": bounds[0], "upper": bounds[1]}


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
    uids = set(_UID.findall(text))
    uid = int(uids.pop()) if len(uids) == 1 else None
    out: list[FitSession] = []
    for k, run in enumerate(runs):
        func = _FUNC.search(text, run[-1].end(), run[-1].end() + _MAX_GAP)
        if func is None or int(func[2]) != len(run):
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
            v = _node(text[prev : m.start()], m.group(1))
            if v is None:
                break
            values.append(v)
            prev = m.end()
        else:
            tree = text[lo : run[-1].end()]
            stats = text[run[-1].end() : func.start()]
            pts, ssr = _node(stats, "pts"), _node(stats, "ssr")
            # A fit that never completed: Origin wrote its statistics and there is no value
            # in them (one point left, fitstatus 102, parameters left at 0).
            free = len(names) - sum(bool(_node(text[lo : run[-1].end()], f"f_{n}")) for n in names)
            if ssr is None and ("<ssr" in stats or (pts is not None and pts < free)):
                continue
            out.append(
                FitSession(
                    func.group(1),
                    tuple(zip(names, values, strict=True)),
                    offset=offset + func.start(),
                    uid=uid,
                    pts=None if pts is None else int(pts),
                    ssr=ssr,
                    constraints=int(_node(text[func.end() : func.end() + 600], "constraints") or 0),
                    **_settings(tree, names),  # type: ignore[arg-type]
                    **{
                        "book": None,
                        "sheet": None,
                        "x_col": None,
                        "y_col": None,
                        **_source(text[lo : run[0].start()]),
                    },  # type: ignore[arg-type]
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


def _record(s: FitSession, at: FitSource) -> dict[str, object]:
    names = [n for n, _ in s.params]
    values = [v for _, v in s.params]
    mapped = map_origin_function(s.function, names)
    rec: dict[str, object] = {
        "function": s.function,
        "model": mapped.model,
        "refusal": mapped.refusal,
        "params": [{"name": n, "value": v} for n, v in s.params],
        "xColumn": at.x_name or s.x_col,
        "yColumn": at.y_name or s.y_col,
    }
    if at.y_channel is not None:
        rec["yChannel"] = at.y_channel
        rec["xChannel"] = at.x_channel
    if at.rows is not None:
        rec["rows"] = list(at.rows)
        rec["xEnds"] = [v if math.isfinite(v) else None for v in at.x_ends or ()]
    if at.masked:
        rec["maskedRows"] = list(at.masked)
    if at.w_channel is not None:
        rec["weightChannel"] = at.w_channel
    if at.note:
        rec["note"] = at.note
    if at.unresolved:
        rec["unresolved"] = at.unresolved
    if mapped.model:
        blocked = at.blocked or (
            "Origin tied parameters together in this fit, which Curve Fit cannot reproduce"
            if s.constraints
            else ""
        )
        if blocked:
            rec["model"], rec["refusal"] = None, blocked
        else:
            rec["p0"] = registry_start(mapped.model, values)
            slots = [float(i) for i in range(len(names))]
            order = [int(i) for i in registry_start(mapped.model, slots)]
            for key, held in (("fixed", s.fixed), ("lower", s.lower), ("upper", s.upper)):
                if any(v is not None and v is not False for v in held):
                    rec[key] = [held[i] for i in order]
    return rec


def mark_fit_sessions(books: list[DataStruct], raw: bytes) -> list[DataStruct]:
    """Stamp ``origin_fit_sessions`` (a list of records) on each worksheet a session ran on,
    or, when that cannot be proven, on each one the user may choose from, with the reason."""
    if b"func" not in raw:
        return books
    sessions = [s for s in fit_sessions(raw) if s.book and s.x_col and s.y_col]
    if not sessions:
        return books
    per_book: dict[int, list[dict[str, object]]] = {}
    for s, found in zip(sessions, locate_fits(books, raw, sessions), strict=True):
        for at in found:
            rec = _record(s, at)
            if rec not in per_book.setdefault(at.dataset, []):
                per_book[at.dataset].append(rec)
    if not per_book:
        return books
    out = list(books)
    for i, recs in per_book.items():
        md: Mapping[str, object] = {**books[i].metadata, FIT_SESSIONS_KEY: recs}
        out[i] = dataclasses.replace(books[i], metadata=dict(md))
    return out
