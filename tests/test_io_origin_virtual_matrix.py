"""Virtual matrices of an ``.opju`` as matrix books (ledger F-677 to F-681): synthetic shapes of
the builder, and a corpus judgement against the axes Origin reads back (computed at run time)."""

from __future__ import annotations

import json
import os
from pathlib import Path

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_data_ranges import DataRange, RangeRecord
from quantized.io.origin_project.opju_virtual_books import build_virtual_book, column_letter
from quantized.io.origin_project.opju_vm_links import SheetRef, VmRef
from quantized.io.origin_project.windows import BookMeta, ColumnMeta

_SHEET = SheetRef("Book1", "Book1")


def _ref(texts: tuple[str, ...], **ranges: tuple[int, int, int, int]) -> VmRef:
    rec = RangeRecord(1, (9,), "", tuple(DataRange(k, *v) for k, v in ranges.items()))
    return VmRef("VM1", 0xA2, 1, rec, texts)


def _meta(names: list[str]) -> BookMeta:
    cols = {
        column_letter(i + 1): ColumnMeta(column_letter(i + 1), "Y", n) for i, n in enumerate(names)
    }
    return BookMeta("Book1", "Book1", cols)


def _sheet() -> tuple[dict[str, np.ndarray], dict[str, list[str]]]:
    num = {"A": np.array([10.0, 20.0, 30.0])}
    for i, c in enumerate("BCD"):
        num[c] = np.arange(3, dtype=float) + 10 * i
    return num, {}


def test_column_letters() -> None:
    assert [column_letter(i) for i in (0, 25, 26, 27, 51, 52)] == ["A", "Z", "AA", "AB", "AZ", "BA"]


def test_label_row_x_and_data_column_y() -> None:
    num, txt = _sheet()
    ref = _ref(("Long Name", "t"), X=(-1, 1, -1, 3), Y=(0, 0, 2, 0), Z=(0, 1, 2, 3))
    meta = _meta(["1", "2", "3"])
    ds = build_virtual_book(ref, _SHEET, num, txt, meta, [])
    assert ds is not None
    info = ds.metadata["origin_matrix"]
    assert (info["rows"], info["cols"]) == (3, 3) and info["coordinates_recovered"]
    assert info["x_range"] == [1.0, 3.0] and info["y_range"] == [10.0, 30.0]
    assert ds.metadata["origin_virtual_matrix"]["transposed"] is False
    assert list(ds.values[:3, 2]) == [0.0, 10.0, 20.0]  # first matrix row = sheet row 0


def test_data_column_x_is_stored_transposed() -> None:
    num, txt = _sheet()
    ref = _ref(("t",), X=(0, 0, 2, 0), Z=(0, 1, 2, 3))
    ds = build_virtual_book(ref, _SHEET, num, txt, None, [])
    assert ds is not None and ds.metadata["origin_virtual_matrix"]["transposed"] is True
    assert ds.metadata["origin_matrix"]["x_range"] == [10.0, 30.0]
    assert ds.metadata["origin_matrix"]["y_range"] == [1.0, 3.0]


def test_unnamed_label_source_gives_cell_index_not_a_refusal() -> None:
    num, txt = _sheet()
    ref = _ref(("sweeps",), X=(-2, 1, -2, 3), Y=(0, 0, 2, 0), Z=(0, 1, 2, 3))
    ds = build_virtual_book(ref, _SHEET, num, txt, _meta(["1", "2", "3"]), [])
    assert ds is not None and not ds.metadata["origin_matrix"]["coordinates_recovered"]
    assert ds.metadata["origin_matrix"]["x_range"] == [1.0, 3.0]


def test_descending_numeric_axis_is_kept_in_file_order() -> None:
    num, txt = _sheet()
    ref = _ref(("Long Name",), X=(-1, 1, -1, 3), Z=(0, 1, 2, 3))
    ds = build_virtual_book(ref, _SHEET, num, txt, _meta(["3", "2", "1"]), [])
    assert ds is not None and ds.metadata["origin_matrix"]["x_range"] == [3.0, 1.0]


def test_ranges_that_do_not_fit_stay_unopened() -> None:
    num, txt = _sheet()
    short = _ref(("t",), X=(0, 0, 1, 0), Z=(0, 1, 2, 3))  # X shorter than Z
    assert build_virtual_book(short, _SHEET, num, txt, None, []) is None
    both = _ref(("t",), X=(0, 0, 2, 0), Y=(0, 0, 2, 0), Z=(0, 1, 2, 3))  # both down the rows
    assert build_virtual_book(both, _SHEET, num, txt, None, []) is None
    typed = {**num, "Notes": num["B"]}  # a column name the author typed: no lettering
    assert build_virtual_book(_ref(("t",), Z=(0, 1, 2, 3)), _SHEET, typed, txt, None, []) is None


def test_text_and_missing_cells_are_nan() -> None:
    num, _ = _sheet()
    txt = {"C": ["a", "b", "c"]}
    del num["C"]
    ds = build_virtual_book(_ref(("t",), Z=(0, 1, 2, 3)), _SHEET, num, txt, None, [])
    assert ds is not None
    z = ds.values[:, 2].reshape(ds.metadata["map_shape"])
    assert np.isnan(z).sum() == 3


_ORACLE = os.environ.get("QZ_ORIGIN_SPECIMENS_W35", str(Path.home() / "origin_specimens_w35"))


def test_corpus_virtual_matrices_match_the_axes_origin_reads_back() -> None:
    """Every opened virtual matrix is judged on the span of its two axes against Origin's
    read-back (a reversed axis counts: only the length is compared). Author-zoomed pages differ."""
    root = Path(_ORACLE)
    cs, ar = (
        root / "curve_style_oracle/curve_style.json",
        root / "axis_reverse_oracle/axis_reverse.json",
    )
    if not (cs.is_file() and ar.is_file()):
        pytest.skip("no oracle")
    from quantized.io.origin_project.opju import parse_opju

    styles = json.loads(cs.read_text(encoding="utf-8"))
    axes = json.loads(ar.read_text(encoding="utf-8"))
    opened = equal = 0
    for rel, rec in styles.items():
        path = origin_corpus_dir() / rel
        if rel == "_meta" or not isinstance(rec, dict) or not has_project(path):
            continue
        plots = [
            (p["name"], lay["index"], pl["dataset"].split(":")[0])
            for p in rec.get("pages", [])
            for lay in p["layers"]
            for pl in lay["plots"]
            if str(pl.get("ref", "")).startswith("[??]!VM")
        ]
        if not plots:
            continue
        books = {d.metadata["origin_book"]: d for d in _books(parse_opju, path)}
        lay_ax = {
            (p["name"], lay["index"]): lay
            for p in axes.get(rel, {}).get("pages", [])
            for lay in p["layers"]
        }
        for page, idx, ds_name in plots:
            d, lay = books.get(ds_name), lay_ax.get((page, idx))
            if d is None or lay is None:
                continue
            opened += 1
            ny, nx = d.metadata["map_shape"]
            xs, ys = d.values[:nx, 0], d.values[::nx, 1]
            equal += _span(xs) == pytest.approx(
                abs(lay["x_to"] - lay["x_from"]), rel=1e-6, abs=1e-9
            ) and (_span(ys) == pytest.approx(abs(lay["y_to"] - lay["y_from"]), rel=1e-6, abs=1e-9))
    if not opened:
        pytest.skip("no virtual matrix project in this corpus")
    assert equal >= 0.85 * opened, (equal, opened)


def _books(parse, path: Path):  # type: ignore[no-untyped-def]
    from quantized.io.origin_project.opju import build_opju_books

    return [d for d in build_opju_books(parse(path)) if d.metadata.get("origin_virtual_matrix")]


def _span(a: np.ndarray) -> float:
    if len(a) == 1:
        return 1.0
    return float(abs(a[-1] - a[0]) + (abs(a[1] - a[0]) + abs(a[-1] - a[-2])) / 2)
