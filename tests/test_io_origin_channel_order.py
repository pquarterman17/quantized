"""A worksheet's numeric channels stand in the sheet's order (F-590), and a book a saved workspace
still holds as an older preview is read again in the file's order, so channel numbers keep meaning
the same columns."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from origin_corpus import has_project, origin_corpus_dir
from quantized.app import app
from quantized.datastruct import DataStruct
from quantized.io.origin_project import read_origin_project_all
from quantized.io.origin_project.opj_books import _build_book
from quantized.io.origin_project.sheet_order import in_sheet_order
from quantized.io.origin_project.windows import BookMeta, ColumnMeta
from quantized.io.origin_project.writer import opj_bytes
from quantized.routes import _bookcache
from quantized.routes import _originimport as originimport_route
from quantized.routes import parsers as parsers_route

client = TestClient(app)


@pytest.fixture(autouse=True)
def _clear_bookcache():
    _bookcache._cache.clear()
    yield
    _bookcache._cache.clear()


def _col(name: str, base: float) -> tuple[str, np.ndarray]:
    return name, np.array([base + 0.0, base + 1.0, base + 2.0])


def _meta(designations: dict[str, str]) -> dict[str, BookMeta]:
    cols = {
        c: ColumnMeta(c, d, long_name=f"long {c}", unit=f"u{c}") for c, d in designations.items()
    }
    return {"Book1": BookMeta("Book1", "Book1", cols)}


def _build(cols, designations, *, file_order=False, text=None, fmt="origin_opju") -> DataStruct:
    return _build_book(
        "Book1",
        cols,
        _meta(designations),
        [],
        source_format=fmt,
        text_cols=text,
        file_order=file_order,
    )


def test_in_sheet_order_is_stable_and_lists_an_unknown_name_last() -> None:
    cols = [("D", 4), ("B", 2), ("Q", 9), ("A", 1)]
    assert [c for c, _ in in_sheet_order(cols, ["A", "B", "C", "D"])] == ["A", "B", "D", "Q"]
    assert in_sheet_order(cols, None) == cols
    assert in_sheet_order(cols, []) == cols


def test_channels_follow_the_sheet_and_every_per_channel_field_follows_them() -> None:
    cols = [_col("D", 40), _col("B", 20), _col("A", 10), _col("C", 30)]
    des = {"A": "X", "B": "Y", "C": "Y", "D": "Y"}
    ds = _build(cols, des)
    assert ds.metadata["origin_column_names"] == ["B", "C", "D"]
    assert ds.metadata["origin_channel_order"] == "sheet"
    assert list(ds.time) == [10.0, 11.0, 12.0]
    assert [row[0] for row in ds.values[:1]] == [20.0]
    assert list(ds.values[0]) == [20.0, 30.0, 40.0]
    assert list(ds.labels) == ["long B", "long C", "long D"]
    assert list(ds.units) == ["uB", "uC", "uD"]
    assert ds.metadata["origin_column_labels"] == ["long B", "long C", "long D"]


def test_file_order_is_the_old_reader_exactly_and_carries_no_stamp() -> None:
    cols = [_col("D", 40), _col("B", 20), _col("A", 10), _col("C", 30)]
    des = {"A": "X", "B": "Y", "C": "Y", "D": "Y"}
    old = _build(cols, des, file_order=True)
    assert old.metadata["origin_column_names"] == ["D", "B", "C"]
    assert "origin_channel_order" not in old.metadata
    assert list(old.values[0]) == [40.0, 20.0, 30.0]
    new = _build(cols, des)
    names = new.metadata["origin_column_names"]
    perm = [names.index(c) for c in old.metadata["origin_column_names"]]
    assert np.array_equal(new.values[:, perm], old.values)
    assert [new.labels[i] for i in perm] == list(old.labels)
    assert np.array_equal(new.time, old.time)


def test_the_x_column_is_the_files_pick_in_both_orders() -> None:
    # two columns designated X: the first in the file's order is the axis, as before.
    cols = [_col("D", 40), _col("B", 20), _col("A", 10)]
    des = {"A": "Y", "B": "X", "D": "X"}
    new, old = _build(cols, des), _build(cols, des, file_order=True)
    assert new.metadata["x_column_name"] == old.metadata["x_column_name"] == "D"
    assert sorted(new.metadata["origin_column_names"]) == ["A", "B"]
    assert new.metadata["origin_column_names"] == ["A", "B"]
    assert old.metadata["origin_column_names"] == ["B", "A"]


def test_a_book_without_a_recovered_x_orders_all_its_channels() -> None:
    cols = [_col("C", 30), _col("B", 20)]
    des = {"A": "X", "B": "Y", "C": "Y"}  # the X (A) did not decode: the axis is the row index
    ds = _build(cols, des)
    assert ds.metadata["x_column_recovered"] is False
    assert ds.metadata["origin_column_names"] == ["B", "C"]


def test_a_sheet_with_a_typed_column_name_keeps_the_files_order() -> None:
    cols = [_col("C", 30), _col("Wave.", 20), _col("A", 10)]
    des = {"A": "X", "C": "Y", "Wave.": "Y"}
    ds = _build(cols, des)
    assert ds.metadata["origin_column_names"] == ["C", "Wave."]
    assert ds.metadata["origin_channel_order"] == "sheet"  # the stamp says what the reader does


def test_text_columns_keep_their_record_and_a_numeric_only_sheet_writes_none() -> None:
    cols = [_col("C", 30), _col("A", 10), _col("D", 40)]
    des = {"A": "X", "B": "Y", "C": "Y", "D": "Y"}
    ds = _build(cols, des, text=[("B", ["t", "u", "v"])])
    assert ds.metadata["origin_column_order"] == ["A", "B", "C", "D"]
    assert ds.metadata["origin_column_names"] == ["C", "D"]
    assert "origin_column_order" not in _build(cols, des).metadata


def _two_book_opj(tmp_path: Path) -> Path:
    def book(name: str, n: int) -> DataStruct:
        t = np.arange(n, dtype=float)
        return DataStruct(
            time=t,
            values=np.column_stack([t + k for k in range(2)]),
            labels=["a", "b"],
            units=["V", "V"],
            metadata={"origin_book": name, "x_column_long": "X"},
        )

    p = tmp_path / "two.opj"
    p.write_bytes(opj_bytes([book("Big", 400), book("Small", 10)]))
    return p


def test_the_book_route_takes_file_order_and_caches_the_two_lists_apart(tmp_path: Path) -> None:
    p = _two_book_opj(tmp_path)
    imp = client.post("/api/parsers/import", json={"path": str(p)}).json()
    stub = next(b for b in imp["books"] if b.get("lazy"))
    assert stub["metadata"]["origin_channel_order"] == "sheet"
    src = {"book_id": stub["id"], **imp["book_source"]}
    new = client.post("/api/parsers/books/data", json=src).json()
    old = client.post("/api/parsers/books/data", json={**src, "file_order": True}).json()
    assert new["metadata"]["origin_channel_order"] == "sheet"
    assert "origin_channel_order" not in old["metadata"]
    assert new["values"] == old["values"]  # nothing to reorder in this sheet
    assert len(_bookcache._cache) == 2  # one entry per order
    again = client.post("/api/parsers/books/data", json={**src, "file_order": True}).json()
    assert again["metadata"] == old["metadata"]


def test_the_book_route_serves_a_single_book_project_in_file_order(tmp_path: Path) -> None:
    """A single-book project has no lazy stub; its re-import asks the route by the source path."""
    t = np.arange(5, dtype=float)
    one = DataStruct(
        time=t,
        values=np.column_stack([t, t + 1]),
        labels=["a", "b"],
        units=["V", "V"],
        metadata={"origin_book": "Solo", "x_column_long": "X"},
    )
    p = tmp_path / "one.opj"
    p.write_bytes(opj_bytes([one]))
    got = client.post(
        "/api/parsers/books/data", json={"book_id": "Solo", "path": str(p), "file_order": True}
    )
    assert got.status_code == 200
    assert got.json()["metadata"]["origin_book"] == "Solo"
    assert "origin_channel_order" not in got.json()["metadata"]


def _corpus_book(rel: str, book: str, *, file_order: bool) -> DataStruct:
    p = origin_corpus_dir() / rel
    if not has_project(p):
        pytest.skip("corpus project absent")
    _, books = read_origin_project_all(p, file_order=file_order)
    return next(b for b in books if b.metadata["origin_book"] == book)


@pytest.mark.realdata
def test_realdata_a_moved_opj_column_stands_where_the_window_lists_it() -> None:
    new = _corpus_book("Moke.opj", "Book1", file_order=False)
    old = _corpus_book("Moke.opj", "Book1", file_order=True)
    names = new.metadata["origin_column_names"]
    assert names != old.metadata["origin_column_names"]
    assert sorted(names) == sorted(old.metadata["origin_column_names"])
    perm = [names.index(c) for c in old.metadata["origin_column_names"]]
    assert np.array_equal(new.values[:, perm], old.values, equal_nan=True)
    # the same sheet, as Origin's window section lists it: the moved column H stands third
    assert names[:3] == ["B", "E", "H"]


@pytest.mark.realdata
def test_realdata_every_permuted_book_of_a_project_is_a_pure_permutation() -> None:
    rel = "public/Swicano_Origin_scripts/Temperature Profile analysis/2x glass Epoxy 160mW.opju"
    p = origin_corpus_dir() / rel
    if not has_project(p):
        pytest.skip("corpus project absent")
    _, new = read_origin_project_all(p)
    _, old = read_origin_project_all(p, file_order=True)
    assert [b.metadata["origin_book"] for b in new] == [b.metadata["origin_book"] for b in old]
    for a, b in zip(new, old, strict=True):
        an = a.metadata.get("origin_column_names") or []
        bn = b.metadata.get("origin_column_names") or []
        assert sorted(an) == sorted(bn)
        if an:
            perm = [an.index(c) for c in bn]
            assert np.array_equal(a.values[:, perm], b.values, equal_nan=True)


def _stub_project(monkeypatch, moved: set[str]):
    def book(name: str) -> DataStruct:
        t = np.arange(300, dtype=float)
        meta = {"origin_book": name, "origin_channel_order": "sheet"}
        if name in moved:
            meta["origin_channels_moved"] = True
        values = np.column_stack([t, t + 1])
        return DataStruct(time=t, values=values, labels=["a", "b"], units=["", ""], metadata=meta)

    books = [book("Prim"), book("Moved"), book("Plain")]
    monkeypatch.setattr(
        originimport_route, "read_origin_project_all", lambda *a, **k: (books[0], books)
    )
    monkeypatch.setattr(originimport_route, "origin_figures_and_fidelity", lambda *a, **k: ([], {}))
    return books


def test_a_book_whose_channels_moved_is_sent_loaded_never_as_a_preview(
    tmp_path: Path, monkeypatch
) -> None:
    """F-590: an autosave of a moved book must hold its data, since an older release reads a stub
    again in the file's order. Only the moved book is full; the plain one stays a lazy preview."""
    _stub_project(monkeypatch, {"Moved"})
    p = tmp_path / "x.opju"
    p.write_bytes(b"CPYUA")
    payload, _ = parsers_route._import_with_books(p)
    by_id = {(b.get("id") or b["metadata"]["origin_book"]): b for b in payload["books"]}
    assert by_id["Prim"].get("primary") is True
    assert "lazy" not in by_id["Moved"] and len(by_id["Moved"]["time"]) == 300
    assert by_id["Moved"]["metadata"]["origin_channel_order"] == "sheet"
    assert by_id["Plain"]["lazy"] is True
    lazy = [b for b in payload["books"] if b.get("lazy")]
    assert not [b for b in lazy if b["metadata"].get("origin_channels_moved")]


@pytest.mark.realdata
def test_realdata_a_moved_book_of_a_project_comes_loaded() -> None:
    p = origin_corpus_dir() / "Moke.opj"
    if not has_project(p):
        pytest.skip("corpus project absent")
    payload, _ = parsers_route._import_with_books(p)
    moved = [b for b in payload["books"] if b.get("metadata", {}).get("origin_channels_moved")]
    assert moved and all(("time" in b or b.get("primary")) and not b.get("lazy") for b in moved)
    lazy = [b for b in payload["books"] if b.get("lazy")]
    lazy_moved = [b for b in lazy if "origin_channels_moved" in b["metadata"]]
    assert not lazy_moved
