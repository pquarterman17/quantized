"""Loose datasets a figure plots are imported as hidden data-only books (F-914).

Synthetic shape: ``prune_data_only`` and ``settle_data_only`` on hand-built books and figures.
``realdata`` anchors: tech_gabp Graph2 / Graph3 draw their loose datasets, the books are flagged,
and every drawn x and y equals Origin 2026b's plotted points (2026-12-11, 13 of 13 plots over
tech_gabp and RSOS_TC_all, ``tools/plot_corpus/ordinal_ids_oracle.py``, rtol 1e-12).
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.datastruct import DataStruct
from quantized.io.origin_project import opju_data_only as do
from quantized.io.origin_project.opju_figure_curves import ColumnIdTable
from quantized.routes.parsers import _import_with_books

_TECH = "origin/public/2296844646-tech_gabp/迭代次数.opju"


def _book(name: str, cols: list[str], *, data_only: bool = False) -> DataStruct:
    meta: dict[str, object] = {
        "origin_book": name,
        "origin_column_names": cols[1:],
        "x_column_name": cols[0],
    }
    if data_only:
        meta[do.DATA_ONLY_KEY] = True
    return DataStruct(
        time=np.arange(3.0), values=np.ones((3, len(cols) - 1)), labels=cols[1:], metadata=meta
    )


def _fig(*curves: dict[str, str]) -> dict[str, object]:
    return {"name": "G", "curves": list(curves), "legend_labels": ["a"] * len(curves)}


def test_a_data_only_book_no_curve_draws_from_is_dropped() -> None:
    books = [_book("Book1", ["A", "B"]), _book("Gone", ["A", "D"], data_only=True)]
    assert [b.metadata["origin_book"] for b in do.prune_data_only(books, [_fig()])] == ["Book1"]


def test_a_data_only_book_a_curve_binds_to_is_kept() -> None:
    books = [_book("Book1", ["A", "B"]), _book("Gone", ["A", "D"], data_only=True)]
    figs = [_fig({"book": "Gone", "x": "A", "y": "D"})]
    assert len(do.prune_data_only(books, figs)) == 2


def test_an_ordinary_book_is_never_pruned() -> None:
    books = [_book("Book1", ["A", "B"])]
    assert do.prune_data_only(books, [_fig()]) == books


def _table() -> ColumnIdTable:
    return ColumnIdTable({}, {}, {}, frozenset())


def test_a_loose_curve_whose_column_was_not_imported_is_noted_not_drawn(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(do, "loose_keys", lambda _b, _t: frozenset({"Gone"}))
    books = [_book("Book1", ["A", "B"]), _book("Gone", ["A", "D"], data_only=True)]
    good = {"book": "Gone", "x": "A", "y": "D"}
    bad = {"book": "Gone", "x": "A", "y": "Z"}  # Z was not imported
    out = do.settle_data_only([_fig(good, bad)], books, b"", _table())
    assert out[0]["curves"] == [good]
    note = out[0]["curve_sheet_omitted"][0]
    assert (note["book"], note["y"], note["reason"]) == ("Gone", "Z", "column_not_imported")


def test_a_loose_curve_whose_book_is_missing_is_noted(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(do, "loose_keys", lambda _b, _t: frozenset({"Gone"}))
    out = do.settle_data_only(
        [_fig({"book": "Gone", "x": "A", "y": "D"})], [_book("Book1", ["A", "B"])], b"", _table()
    )
    assert out[0]["curves"] == []
    assert out[0]["curve_sheet_omitted"][0]["reason"] == "book_not_imported"


def test_a_file_with_no_loose_dataset_is_untouched(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(do, "loose_keys", lambda _b, _t: frozenset())
    figs = [_fig({"book": "Book1@2", "x": "A", "y": "Q"})]
    assert do.settle_data_only(figs, [], b"", _table()) is figs


@pytest.mark.realdata
def test_realdata_tech_gabp_graph2_draws_its_loose_dataset_from_a_hidden_book(
    corpus_dir: Path,
) -> None:
    p = corpus_dir / _TECH
    if not p.is_file():
        pytest.skip(f"{_TECH} not present")
    payload, _ = _import_with_books(p, full_books=True)
    books = {b["metadata"]["origin_book"]: b for b in payload["books"]}
    assert books["Book1A"]["metadata"][do.DATA_ONLY_KEY] is True
    assert do.DATA_ONLY_KEY not in books["Book1"]["metadata"]
    fig = next(f for f in payload["figures"] if f["name"] == "Graph2")
    assert [(c["book"], c["x"], c["y"]) for c in fig["curves"]] == [("Book1A", "A", "D")]
    assert not fig.get("curve_sheet_omitted")
    book = books["Book1A"]
    assert book["labels"] == ["D"]  # A is the book's X; the book holds its two columns, as Origin
    assert np.isfinite(np.asarray(book["values"], dtype=float)).sum() == 50
    assert np.isfinite(np.asarray(book["time"], dtype=float)).sum() == 50
