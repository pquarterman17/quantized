"""An Origin date or time column opens as dates (F-781 to F-783).

The readers (``io/origin_project``) keep Origin's numbers raw: a Date column holds a day number,
a Time column a
fraction of a day. The app needs epoch seconds (UTC) for a date, seconds since midnight for a
time of day
(``metadata.time_is_datetime`` / ``time_columns``). THIS module is the one place that converts,
where a project leaves
the reader for the app: the import route, the lazy book route and the command line converter call
:func:`convert_project` with the books and the figures that use them.

A column opens as dates only when all of these hold; otherwise it stays day numbers, with the
grid's "day numbers"
mark, and the import report says why:

1. its record proves the format: the ``.opj`` property byte (``opj_books.column_format_hint``),
or for an ``.opju``
   a column whose every record holds the plain Date byte (``opju_column_formats``);
2. every number it holds is a plausible day number of that epoch (Julian day 1721426 to 5373484,
years 1 to 9999; a
   time of day: 0 to 1). The epoch itself is Altaxo's (``tests/test_io_origin_opj_corpus.py``):
   2440587.0 is
   1970-01-01 00:00;
3. its book holds nothing else that keeps numbers of the column (a worksheet filter, a fit
session, complex cells);
4. every page that plots it converts as a whole (``origin_dates_figures``).

Month and day-of-week columns are not converted: a month is 1 to 12 either way, and which
weekday is 1 is not proven.
"""

from __future__ import annotations

import dataclasses
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct
from quantized.io.origin_dates_figures import (
    DAY,
    EPOCH_DAY,
    analyse_pages,
    convert_figure,
)
from quantized.io.origin_project.opju_column_formats import opju_date_columns
from quantized.row_sidecars import CELL_MASK_KEY

__all__ = ["RULE_KEY", "Converted", "convert_project"]

# : ``metadata[RULE_KEY]`` is stamped on every book this module has judged: ``{"converted": [...],
# "kept": {...}}``.
# : A book WITHOUT it (a preview a saved workspace holds from before the rule) is read raw again
# (``raw_dates``).
RULE_KEY = "origin_dates"
_JD_MIN, _JD_MAX = 1721426.0, 5373484.0
_BOOK_GUARDS = ("origin_worksheet_filter", "origin_fit_sessions", "origin_matrix", "is2D")
Col = tuple[str, str]


@dataclass(frozen=True)
class Converted:
    primary: DataStruct
    books: list[DataStruct]
    figures: list[dict[str, Any]]
    notes: list[str]


def _book_id(ds: DataStruct) -> str:
    return str(ds.metadata.get("origin_book", ""))


def _located(ds: DataStruct, col: str) -> np.ndarray | None:
    """The numbers of column ``col`` of ``ds`` (the X or a value channel); None if neither."""
    meta = ds.metadata
    if col == meta.get("x_column_name") and meta.get("x_column_recovered", True) is True:
        return np.asarray(ds.time, dtype=float)
    names = list(meta.get("origin_column_names") or [])
    return np.asarray(ds.values, dtype=float)[:, names.index(col)] if col in names else None


def _label_shared(ds: DataStruct, col: str) -> bool:
    """Does another column (a channel, or the X) carry the label of value column ``col``?
    ``metadata.time_columns`` is keyed by label, so a second column of that label would read as
    a date too. Labels are compared as Origin names them, before the reader's " (2)" suffix."""
    meta = ds.metadata
    names = list(meta.get("origin_column_names") or [])
    labels = [str(x) for x in (meta.get("origin_column_labels") or ds.labels)]
    mine = labels[names.index(col)] if names.index(col) < len(labels) else ""
    others = [lb for j, lb in enumerate(labels) if names[j : j + 1] != [col]]
    if meta.get("x_column_recovered", True) is True:
        others.append(str(meta.get("x_column_long") or ""))
    return mine in others


def _judge(ds: DataStruct, col: str, kind: str) -> str | None:
    """Why column ``col`` cannot be converted (None: it can)."""
    meta = ds.metadata
    if any(meta.get(k) for k in _BOOK_GUARDS):
        return "its sheet carries a filter, a fit or a matrix that keeps numbers of it"
    if col in (meta.get("origin_complex_imaginary") or {}):
        return "a complex column"
    v = _located(ds, col)
    if v is None:
        return "the column's numbers are not in the book"
    if col in (meta.get("origin_column_names") or []) and _label_shared(ds, col):
        return "its label is not unique in the sheet, and a date flag is kept by label"
    f = v[np.isfinite(v)]
    if f.size == 0:
        return "it holds no number"
    lo, hi = (_JD_MIN, _JD_MAX) if kind == "datetime" else (0.0, 1.0)
    if f.min() < lo or f.max() > hi:
        return (
            "its numbers are not day numbers of Origin's epoch"
            if kind == "datetime"
            else "its numbers are not times of day"
        )
    return None


def _candidates(raw: bytes, suffix: str, books: Sequence[DataStruct]) -> dict[Col, str]:
    cand: dict[Col, str] = {}
    by_id = {_book_id(b): b for b in books}
    for ds in books:
        for col, hint in (ds.metadata.get("origin_column_formats") or {}).items():
            kind = hint.get("kind") if isinstance(hint, Mapping) else None
            if kind in ("datetime", "time"):
                cand[(_book_id(ds), str(col))] = str(kind)
    if suffix == ".opju":
        for book, col in opju_date_columns(raw):
            if book in by_id:
                cand.setdefault((book, col), "datetime")
    return cand


def plan(
    raw: bytes, suffix: str, books: Sequence[DataStruct], figures: Sequence[Mapping[str, Any]]
) -> tuple[dict[Col, str], dict[Col, str], dict[str, str]]:
    """``(converted columns, kept columns with the reason, page reasons)``."""
    by_id = {_book_id(b): b for b in books}
    cand = _candidates(raw, suffix, books)
    kept: dict[Col, str] = {}
    for key in list(cand):
        why = (
            _judge(by_id[key[0]], key[1], cand[key])
            if key[0] in by_id
            else "its book was not imported"
        )
        if why:
            kept[key] = why
            del cand[key]
    pages: dict[str, str] = {}
    while True:  # a page that fails keeps its columns raw for every page: repeat to the fixed point
        drop, why_pages = analyse_pages(figures, cand)
        if not drop:
            break
        for key in drop:
            kept[key] = "a page that plots it is not converted whole"
            cand.pop(key, None)
        pages.update(why_pages)
    return cand, kept, pages


def _seconds(v: Any, kind: str) -> Any:
    return np.round((v - EPOCH_DAY) * DAY if kind == "datetime" else v * DAY, 4)


def convert_book(
    ds: DataStruct, cols: Mapping[str, str], kept: Mapping[str, str] | None = None
) -> DataStruct:
    """``ds`` with the numbers of ``cols`` ({short name: kind}) in seconds, flagged and stamped."""
    meta: dict[str, Any] = dict(ds.metadata)
    time, values = ds.time, np.array(ds.values, dtype=float)
    formats = {
        k: dict(v) if isinstance(v, Mapping) else v
        for k, v in (meta.get("origin_column_formats") or {}).items()
    }
    names = list(meta.get("origin_column_names") or [])
    tcols = dict(meta.get("time_columns") or {})
    for col, kind in cols.items():
        v = _located(ds, col)
        assert v is not None
        out = _seconds(v, kind)
        if col == meta.get("x_column_name") and meta.get("x_column_recovered", True) is True:
            time = out
            meta.update(
                {"time_is_datetime": True, "time_timezone": "UTC"}
                if kind == "datetime"
                else {"time_is_clock": True}
            )
        else:
            j = names.index(col)
            values[:, j] = out
            side = meta.get(CELL_MASK_KEY)
            if isinstance(side, Mapping) and str(j) in side:  # its masked cells are days too
                cells = [_seconds(c, kind) if c != "" else "" for c in side[str(j)]]
                meta[CELL_MASK_KEY] = {**side, str(j): cells}
            tcols[str(ds.labels[j])] = "datetime" if kind == "datetime" else "clock"
        formats[col] = {"kind": kind, "unit": "epoch_seconds" if kind == "datetime" else "seconds"}
    if tcols:
        meta["time_columns"] = tcols
    if formats:
        meta["origin_column_formats"] = formats
    meta[RULE_KEY] = {"converted": sorted(cols), "kept": dict(sorted((kept or {}).items()))}
    return dataclasses.replace(ds, time=np.asarray(time, dtype=float), values=values, metadata=meta)


def convert_project(
    raw: bytes,
    suffix: str,
    primary: DataStruct,
    books: Sequence[DataStruct],
    figures: Sequence[dict[str, Any]],
) -> Converted:
    """The project as the app should see it (module docstring); ``books`` are the library books."""
    every = (
        list(books) if any(_book_id(b) == _book_id(primary) for b in books) else [primary, *books]
    )
    cand, kept, page_why = plan(raw, suffix, every, figures)

    def one(ds: DataStruct) -> DataStruct:
        bid = _book_id(ds)
        mine = {c: k for (b, c), k in cand.items() if b == bid}
        refused = {c: w for (b, c), w in kept.items() if b == bid}
        return convert_book(ds, mine, refused)

    notes = [
        f"{book} column {col} stays Origin day numbers: {why}"
        for (book, col), why in sorted(kept.items())
    ] + [f"page {name} is left as it was: {why}" for name, why in sorted(page_why.items())]
    figs = [convert_figure(f, cand) if cand else f for f in figures]
    return Converted(one(primary), [one(b) for b in books], figs, notes)
