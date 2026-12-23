"""Which worksheet, columns and rows a saved ``.opju`` fit read (ledger F-1521, F-1522).

The range text in a fit's tree (``[Book]Sheet2!A``) is the sheet's name AT FIT TIME: a rename,
a reorder or a swap of names does not update it, so it never picks a sheet here. Two proofs do:

* **Origin's live link.** A fit saved with recalculation Auto or Manual keeps a data-range
  record (``opju_data_ranges``) under the tree's ``DataRangeUID``: the sheet's object id and
  the CURRENT column positions of ``X`` / ``Y`` (and ``W``, the weights) with their rows. The
  object id gives the sheet (``opju_vm_links.sheet_refs``), and the sheet's column records, in
  file order, are its columns by position (``opju_sheet_segments``).
* **The fit's own statistics**, when no link was saved (recalculation off). A worksheet of the
  named book is the source only if its rows give Origin's saved point count AND residual sum of
  squares with the saved parameters, and no other worksheet does.

Anything else is unresolved, with a plain reason the user reads. Pure library.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import TYPE_CHECKING, NamedTuple

import numpy as np
from numpy.typing import NDArray

from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fit_origin_names import map_origin_function, registry_start
from quantized.datastruct import DataStruct
from quantized.io.origin_project.opju_blocks import find_headers
from quantized.io.origin_project.opju_data_ranges import DataRange, RangeRecord, read_range_records
from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages
from quantized.io.origin_project.opju_row_masks import MASKED_ROWS_KEY
from quantized.io.origin_project.opju_sheet_segments import record_segments, sheet_map_with_segments
from quantized.io.origin_project.opju_vm_links import sheet_refs

if TYPE_CHECKING:
    from quantized.io.origin_project.opju_fit_sessions import FitSession

__all__ = ["FitSource", "locate_fits"]

NO_WEIGHT, INSTRUMENTAL = "No Weighting", "Instrumental (=1/ei^2)"
_GONE = "The worksheet or a column this fit read is no longer in the project."
_LINK = "The fit's link to its worksheet could not be read."


class FitSource(NamedTuple):
    """One dataset a session's record goes on. ``y_channel`` is ``None`` when there is nothing
    to open there; ``unresolved`` says why the source is not proven (the user then chooses)."""

    dataset: int
    x_channel: int | None = None  # None: the sheet's own X
    y_channel: int | None = None
    x_name: str = ""
    y_name: str = ""
    w_channel: int | None = None
    rows: tuple[int, int] | None = None
    x_ends: tuple[float, float] | None = None  # X at both ends of ``rows``, to catch an edit
    masked: tuple[int, ...] = ()
    unresolved: str = ""
    blocked: str = ""  # the source is known but the fit cannot be rerun as Origin ran it
    note: str = ""  # the source is known but its data no longer gives Origin's numbers


def _names(ds: DataStruct) -> list[str]:
    return [str(c) for c in ds.metadata.get("origin_column_names") or []]


def _key(ds: DataStruct) -> str:
    return str(ds.metadata.get("origin_book", ""))


class _Link:
    """The file's sheet and column tables, built only when a fit has a link record."""

    def __init__(self, raw: bytes) -> None:
        table = column_id_table(raw, opju_pages(raw))
        off, _gates = sheet_map_with_segments(raw, table)
        self.sheets = sheet_refs(raw, table, off)
        datasets: dict[str, set[str]] = {}
        for h in find_headers(raw):
            if h.is_column:
                base, _, sheet = h.name.partition("@")
                book, _, col = base.rpartition("_")
                datasets.setdefault(f"{book}@{sheet}" if sheet else book, set()).add(col)
        columns: dict[str, list[list[str]]] = {}
        for (book, _k), ids in record_segments(raw, table.ids).items():
            keys = {off.get(c) or book for c in ids}
            if len(keys) == 1:
                columns.setdefault(keys.pop(), []).append([table.ids[c][1] for c in ids])
        # by position, only when the records are exactly the sheet's datasets
        self.columns = {
            k: v[0]
            for k, v in columns.items()
            if len(v) == 1 and len(set(v[0])) == len(v[0]) and set(v[0]) == datasets.get(k)
        }


def _channel(ds: DataStruct, name: str) -> tuple[bool, int | None]:
    """``(found, channel)`` of column ``name``: ``None`` is the dataset's own X."""
    if name == str(ds.metadata.get("x_column_name", "")):
        return True, None
    names = _names(ds)
    return (True, names.index(name)) if names.count(name) == 1 else (False, None)


def _values(ds: DataStruct, channel: int | None) -> NDArray[np.float64]:
    return np.asarray(ds.time if channel is None else ds.values[:, channel], dtype=float)


def _masked(ds: DataStruct, names: Sequence[str], rows: tuple[int, int]) -> tuple[int, ...]:
    masks = ds.metadata.get(MASKED_ROWS_KEY) or {}
    hit = {r for n in names for r in masks.get(n, []) if rows[0] <= r <= rows[1]}
    return tuple(sorted(hit))


def _place(
    books: Sequence[DataStruct],
    i: int,
    s: FitSession,
    x: str,
    y: str,
    w: str | None,
    rows: tuple[int, int] | None,
) -> FitSource | None:
    """The source on dataset ``i`` with columns ``x`` / ``y`` (/ weights ``w``), or ``None``
    when those columns did not import as numbers."""
    ds = books[i]
    found_x, x_channel = _channel(ds, x)
    found_y, y_channel = _channel(ds, y)
    if not (found_x and found_y) or y_channel is None:
        return None
    n = len(ds.values)
    lo, hi = rows if rows else (0, n - 1)
    hi = min(hi, n - 1)
    if not 0 <= lo <= hi:
        return None
    blocked, w_channel = "", None
    if s.weighting not in ("", NO_WEIGHT):
        found_w, w_channel = _channel(ds, w) if w else (False, None)
        if s.weighting != INSTRUMENTAL or not found_w or w_channel is None:
            blocked = f"Origin weighted this fit by '{s.weighting}', which is not available"
            w_channel = None
    return FitSource(
        dataset=i,
        x_channel=x_channel,
        y_channel=y_channel,
        x_name=x,
        y_name=y,
        w_channel=w_channel,
        rows=None if (lo, hi) == (0, n - 1) else (lo, hi),
        x_ends=None
        if (lo, hi) == (0, n - 1)
        else (float(_values(ds, x_channel)[lo]), float(_values(ds, x_channel)[hi])),
        masked=_masked(ds, [x, y], (lo, hi)),
        blocked=blocked,
    )


def _span(g: DataRange) -> tuple[int, int] | None:
    """``(r1, r2)`` with ``r2 = -1`` for "to the last", or ``None`` for a multi-column range."""
    return (g.r1, g.r2) if g.c1 == g.c2 >= 0 and g.r1 >= 0 else None


def _linked(
    books: Sequence[DataStruct], s: FitSession, rec: RangeRecord, link: _Link
) -> FitSource | str:
    """The source Origin's record names, or the reason it cannot be followed."""
    ranges = {g.name: g for g in rec.ranges if g.name != "S"}
    if not ranges:
        return _GONE
    if set(ranges) - {"X", "Y", "W"} or not {"X", "Y"} <= set(ranges):
        return _LINK
    order = [g.name for g in rec.ranges if g.name != "S"]
    if len(rec.sheet_ids) < len(order):
        return _LINK
    ids = {name: rec.sheet_ids[k] for k, name in enumerate(order)}
    spans = {name: _span(g) for name, g in ranges.items()}
    sheet = link.sheets.get(ids["X"])
    if sheet is None or len(set(ids.values())) != 1 or len(set(spans.values())) != 1:
        return _LINK
    span, columns = spans["X"], link.columns.get(sheet.key)
    held = [i for i, ds in enumerate(books) if _key(ds) == sheet.key]
    if span is None or columns is None or len(held) != 1:
        return _LINK
    if any(g.c1 >= len(columns) for g in ranges.values()):
        return _LINK
    name = {n: columns[g.c1] for n, g in ranges.items()}
    last = len(books[held[0]].values) - 1
    rows = None if span == (0, -1) else (span[0], last if span[1] < 0 else span[1])
    at = _place(books, held[0], s, name["X"], name["Y"], name.get("W"), rows)
    return at if at else "The fit's columns did not import as numbers."


def _reproduces(ds: DataStruct, s: FitSession, at: FitSource) -> bool:
    """Whether the rows of ``at`` give Origin's saved point count and residual sum of squares."""
    names = [n for n, _ in s.params]
    model = map_origin_function(s.function, names).model
    if model is None or s.pts is None or s.ssr is None:
        return False
    p = np.asarray(registry_start(model, [v for _, v in s.params]), dtype=float)
    keep = np.zeros(len(ds.values), dtype=bool)
    lo, hi = at.rows or (0, len(ds.values) - 1)
    keep[lo : hi + 1] = True
    keep[list(at.masked)] = False
    x, y = _values(ds, at.x_channel), _values(ds, at.y_channel)
    keep &= np.isfinite(x) & np.isfinite(y)
    w = np.ones(len(ds.values))
    if at.w_channel is not None:
        e = _values(ds, at.w_channel)
        keep &= np.isfinite(e) & (e != 0)
        w[keep] = 1.0 / e[keep] ** 2
    if int(keep.sum()) != s.pts:
        return False
    with np.errstate(all="ignore"):
        fit = np.asarray(FIT_MODELS[model]["fcn"](x[keep], p), dtype=float)
    ssr = float(np.sum(w[keep] * (y[keep] - fit) ** 2))
    exact = 1e-20 * float(np.sum(w[keep] * y[keep] ** 2))
    return math.isfinite(ssr) and abs(ssr - s.ssr) <= max(1e-7 * s.ssr, exact)


def _checked(ds: DataStruct, s: FitSession, at: FitSource) -> FitSource:
    """A linked source with a note when its rows no longer give the saved statistics (data
    edited or rows added after Origin computed them)."""
    model = map_origin_function(s.function, [n for n, _ in s.params]).model
    if model is None or at.blocked or s.pts is None or s.ssr is None or _reproduces(ds, s, at):
        return at
    return at._replace(
        note="The worksheet no longer gives Origin's saved statistics, so a new fit may differ."
    )


def _by_statistics(books: Sequence[DataStruct], s: FitSession) -> list[FitSource]:
    """No link was saved: the worksheets of the named book that reproduce the saved fit."""
    assert s.book and s.x_col and s.y_col
    mine = [i for i, ds in enumerate(books) if _key(ds).partition("@")[0] == s.book]
    if not mine:
        return []
    shaped = [at for i in mine if (at := _place(books, i, s, s.x_col, s.y_col, s.w_col, s.rows))]
    held = [at for at in shaped if _reproduces(books[at.dataset], s, at)]
    if len(held) == 1:
        return held
    if held:
        reason = (
            "The project kept no link to the worksheet, and more than one worksheet matches "
            "this fit."
        )
        return [at._replace(unresolved=reason) for at in held]
    reason = (
        "The project kept no link to the worksheet, and none could be confirmed from the "
        "fit's saved statistics."
    )
    return [at._replace(unresolved=reason) for at in shaped]


def locate_fits(
    books: Sequence[DataStruct], raw: bytes, sessions: Sequence[FitSession]
) -> list[list[FitSource]]:
    """For each session (each with a data range in its text), where its record goes: one proven
    worksheet, or the candidates with the reason. Empty when the book did not import."""
    records = read_range_records(raw) if any(s.uid is not None for s in sessions) else {}
    link: _Link | None = None
    out: list[list[FitSource]] = []
    for s in sessions:
        rec = records.get(s.uid) if s.uid is not None else None
        if rec is None:
            out.append(_by_statistics(books, s))
            continue
        link = link or _Link(raw)
        found = _linked(books, s, rec, link)
        if isinstance(found, FitSource):
            out.append([_checked(books[found.dataset], s, found)])
            continue
        mine = [i for i, ds in enumerate(books) if _key(ds).partition("@")[0] == s.book]
        out.append([FitSource(mine[0], unresolved=found)] if mine else [])
    return out
