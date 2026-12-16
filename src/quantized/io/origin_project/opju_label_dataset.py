"""Tick labels an ``.opju`` axis takes from a worksheet dataset of its own (F-1321 to F-1324).

**Where.** The twelve 519-byte axis records of a layer (``opju_stat_labels``): per axis the SIDE
record (id ``f7 ff``; X bottom is record 2, Y left is record 8) holds byte 37 = ``Labels/All/Type``
in its low nibble and, for the two dataset types, the label dataset's COLUMN ID as a u16 at byte
35. Type 1 is Origin's "Text from dataset" (format tree ``Labels/All/Type`` 1 with
``DatasetName``), type 10 its tree 8, the tick-indexed dataset. The id is the one every curve token
and column record of the file uses (``opju_curve_token``).

**Proof of the id.** Origin-built specimens read back by COM (``Labels/All/DatasetName`` =
``[Specimen]Sheet1!A``): 127 type-1 sides carry an id that resolves to ``Specimen`` column A;
``soil deep`` Graph1's type-10 side reads ``[Book1]Sheet1!A`` and carries id 1 = ``Book1`` A. Over
the corpus every id that resolves and has a plotted column to compare with names that column
(``tools/plot_corpus`` census, F-1321), except the ``sm_*`` family, whose ``Figure`` pages name the
book ``yLabels`` / ``xLabels`` that no curve plots, which is the point of the feature: Origin
draws "Qwen3 4B C0" where the page plots the positions 1 to 9.

**What is read.** Only a label dataset that is NOT the axis's own plotted column (that case is the
text category axis the importer already draws). The names are the dataset's cells at the tick
positions 1, 2, 3 ...: type 1 one per row, type 10 the distinct values in order of first
appearance (a text column's categories). A dataset on a book with several sheets, with more
than ``MAX_NAMES`` entries, with an empty cell inside, or that does not resolve reads NOTHING.
The figure gets ``tick_names`` (``{"x": [...], "y": [...]}``), drawn as typed ticks on the XY
stage and as the category names of a Stat page.

Pure library: bytes and books in, figures out.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

import numpy as np

from quantized.io.origin_project.opju_column_records import walk_fields
from quantized.io.origin_project.opju_curve_token import column_id_records
from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages
from quantized.io.origin_project.opju_stat_labels import _SIDE_ID

__all__ = ["MAX_NAMES", "REFS_KEY", "apply_label_datasets", "label_refs_of_records", "x_is_indexed"]

REFS_KEY = "_label_refs"  # scratch: the raw (type, id) per axis, popped by apply_label_datasets
MAX_NAMES = 50  # the typed-tick limit of the axis format (``MAX_CUSTOM_TICKS``)
_TEXT_FROM_DATASET = 1
_TICK_INDEXED = 10
_SIDES = {"x": 2, "y": 8}  # axis -> its bottom / left side record
_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_]*\Z")
_MAX_LEN = 100


def label_refs_of_records(recs: Sequence[bytes]) -> dict[str, dict[str, list[int]]]:
    """``{"_label_refs": {"y": [type, id]}}`` for the axes of a layer whose primary side labels
    come from a dataset (type 1 or 10), or ``{}``: only the 2D shape (twelve records, the four
    side records carrying ``f7 ff``) reads."""
    if len(recs) != 12 or any(recs[i][15:17] != _SIDE_ID for i in (2, 4, 8, 10)):
        return {}
    out: dict[str, list[int]] = {}
    for axis, at in _SIDES.items():
        kind = recs[at][37] & 0x0F
        cid = int.from_bytes(recs[at][35:37], "little")
        if kind in (_TEXT_FROM_DATASET, _TICK_INDEXED) and cid > 0:
            out[axis] = [kind, cid]
    return {REFS_KEY: out} if out else {}


def _unparsed_column(b: bytes, pages: list[tuple[int, str]], cid: int) -> tuple[str, str] | None:
    """``(book, column letter)`` of a column id record the id table left out (a column that is not
    a plain X / Y / error one, e.g. the Text column of a label sheet): exactly one record of that
    id, its name field the one before the ``09`` separator field. ``None`` for anything else."""
    found: list[tuple[str, str]] = []
    bounds = [*pages, (len(b), "")]
    for (start, book), (end, _next) in zip(bounds, bounds[1:], strict=False):
        for _off, rid, fields in column_id_records(b, start, end):
            if rid != cid:
                continue
            walked = walk_fields(b, fields)  # the field run starts at the <pb> byte
            for i in range(len(walked) - 1):
                name = walked[i][1:].decode("ascii", "replace")
                if walked[i][:1] == b"\x01" and _NAME.match(name) and walked[i + 1][:1] == b"\x09":
                    found.append((book, name))
                    break
    return found[0] if len(found) == 1 else None


def _book_of(books: Sequence[Any], name: str) -> Any | None:
    """The one imported sheet of workbook ``name``; ``None`` when there is none or several (a
    column id does not say which sheet it belongs to)."""
    sheets = [
        bk
        for bk in books
        if str((getattr(bk, "metadata", None) or {}).get("origin_book") or "").partition("@")[0]
        == name
    ]
    return sheets[0] if len(sheets) == 1 else None


def _cells(book: Any, letter: str) -> list[str] | None:
    """The cells of column ``letter`` of the imported sheet ``book`` as text, or ``None``."""
    meta = getattr(book, "metadata", None) or {}
    text = meta.get("origin_text_columns")
    if isinstance(text, dict) and letter in text:
        return [str(c) for c in text[letter]]
    names = [str(n) for n in meta.get("origin_column_names") or []]
    if letter == str(meta.get("x_column_name") or "\x00"):
        values = np.asarray(book.time, dtype=float)
    elif letter in names:
        values = np.asarray(np.asarray(book.values, dtype=float)[:, names.index(letter)])
    else:
        return None
    return ["" if not np.isfinite(v) else format(float(v), ".12g") for v in values]


def _is_text(book: Any, letter: str) -> bool:
    """Whether column ``letter`` of the imported sheet ``book`` is a text column."""
    text = (getattr(book, "metadata", None) or {}).get("origin_text_columns")
    return isinstance(text, dict) and letter in text


def _names(kind: int, cells: list[str]) -> list[str] | None:
    """The tick names a dataset's ``cells`` give (module docstring), or ``None``."""
    while cells and not cells[-1].strip():
        cells = cells[:-1]  # the worksheet's blank tail is not a label
    if not cells:
        return None
    if kind == _TICK_INDEXED:
        names = list(dict.fromkeys(c for c in cells if c.strip()))
    else:
        names = list(cells)
    ok = 0 < len(names) <= MAX_NAMES and all(n.strip() and len(n) <= _MAX_LEN for n in names)
    return names if ok else None


def _plots(fig: dict[str, Any], axis: str, book: str, letter: str) -> bool:
    """Whether ``(book, letter)`` is a column the axis itself plots (X: the curves' X columns; Y:
    their Y columns): the text categories the importer already draws."""
    key = "x" if axis == "x" else "y"
    return any(
        str(c.get("book") or "").partition("@")[0] == book and str(c.get(key) or "") == letter
        for c in fig.get("curves") or []
    )


def apply_label_datasets(
    figs: list[dict[str, Any]], b: bytes, books: Sequence[Any]
) -> list[dict[str, Any]]:
    """``figs`` with ``tick_names`` where an axis takes its labels from a dataset it does not plot
    (module docstring); the scratch ``_label_refs`` of every figure is dropped."""
    if not any(REFS_KEY in f for f in figs):
        return figs
    pages = opju_pages(b)
    ids = column_id_table(b, pages).ids
    out: list[dict[str, Any]] = []
    for fig in figs:
        refs = fig.get(REFS_KEY)
        fig = {k: v for k, v in fig.items() if k != REFS_KEY}
        names: dict[str, list[str]] = {}
        for axis, (kind, cid) in (refs or {}).items():
            hidden = axis in (fig.get("tick_labels_hidden") or []) or not fig.get("curves")
            where = ids.get(cid) or _unparsed_column(b, pages, cid)
            sheet = _book_of(books, where[0]) if where else None
            if hidden or where is None or sheet is None or _plots(fig, axis, *where):
                continue
            cells = _cells(sheet, where[1])
            if kind == _TICK_INDEXED and not _is_text(sheet, where[1]):
                cells = None  # a numeric index dataset names no tick (F-1362)
            got = _names(kind, cells) if cells is not None else None
            if got:
                names[axis] = got
        out.append({**fig, "tick_names": names} if names else fig)
    return out


def x_is_indexed(fig: dict[str, Any], b: bytes) -> bool:
    """Whether the layer's X axis labels its ticks from the very column its curves plot as X (a
    dataset type, F-1322): Origin then puts a column's bars at the positions 1, 2, 3 ... and
    writes the X values as the names, whatever their spacing (``SOP_meas`` Graph5A: -20, 0, 25
    stand evenly). Needs one book and one X column over every curve."""
    ref = (fig.get(REFS_KEY) or {}).get("x")
    curves = fig.get("curves") or []
    xs = {(str(c.get("book") or "").partition("@")[0], str(c.get("x") or "")) for c in curves}
    if not ref or len(xs) != 1:
        return False
    return column_id_table(b, opju_pages(b)).ids.get(ref[1]) == next(iter(xs))
