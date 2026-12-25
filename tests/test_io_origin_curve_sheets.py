"""A graph curve is drawn from the sheet the file records for its column
(``opj_curve_sheets``; owner decision 2026-12-24). Where that sheet's column is
not imported, the curve keeps the workbook binding and the figure says so.

Synthetic fixture (layouts as in ``origin_opj_fixtures`` and
``test_io_origin_figures_opj_curves``): workbook ``Book1`` has two sheets,
each with columns A (X) and B. Property-block object ids: sheet 1 A=1, B=2;
sheet 2 A=11, B=12. The datasets ``Book1_B`` / ``Book1_B@2`` name their X
by id (1 / 11), which binds sheet id 2 to the second sheet. Graph1 plots
column id 12 (B on sheet 2) and the decoy id 2 (B on sheet 1).
"""

from __future__ import annotations

import struct
from pathlib import Path

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from origin_opj_fixtures import (
    DOUBLE,
    block,
    dataset,
    dataset_header,
    label_block,
    project,
    prop_block,
    sheet_header,
    window_header,
)
from quantized.io.origin_project import read_origin_books
from quantized.io.origin_project.fidelity import assess_origin_figures
from quantized.io.origin_project.figures import extract_figures


def _doubles(values: list[float]) -> bytes:
    return b"".join(struct.pack("<d", v) for v in values)


def _xy(sheet: str, x_id: int, columns: str = "AB") -> list[bytes]:
    return [
        dataset(
            dataset_header(
                f"Book1_{c}{sheet}", DOUBLE, total=2, used=2, x_ref=0 if c == "A" else x_id
            ),
            _doubles([1, 2] if c == "A" else [3, 4]),
        )
        for c in columns
    ]


def _sheet(name: str, first_id: int) -> bytes:
    return (
        sheet_header(name, cols=2, rows=2)
        + prop_block("A", 3, DOUBLE, value_format=0, object_id=first_id)
        + label_block("x", "")
        + prop_block("B", 0, DOUBLE, value_format=0, object_id=first_id + 1)
        + label_block("y", "")
    )


def _layer() -> bytes:
    p = bytearray(240)
    p[0:4] = bytes([0, 0, 0x1F, 0])
    struct.pack_into("<dddd", p, 15, 0.0, 1.0, 0.0, 0.0)
    struct.pack_into("<dd", p, 58, 0.0, 1.0)
    return block(bytes(p))


def _curve(cid: int, record_x: int | None = None) -> bytes:
    anchor = bytearray(519)
    anchor[0:4] = b"\x01\x00\x00\x00"
    struct.pack_into("<H", anchor, 4, cid)
    if record_x is not None:  # offsets 35-38: the X column id and its pair
        struct.pack_into("<H", anchor, 35, record_x)
        anchor[37:39] = b"\x21\x61"
    dataplot = bytearray(852)
    dataplot[0:8] = b"\x58\x00\x00\x00\x98\x03\x40\xb3"
    return block(bytes(anchor)) + block(bytes(dataplot))


def _project(
    *curve_ids: int,
    second_sheet: bool = True,
    second_columns: str = "AB",
    record_x: int | None = None,
) -> bytes:
    datasets = _xy("", 1) + (_xy("@2", 11, second_columns) if second_sheet else [])
    windows = window_header("Book1") + _sheet("Sheet1", 1)
    if second_sheet:
        windows += _sheet("Sheet2", 11)
    curves = b"".join(_curve(c, record_x) for c in curve_ids)
    return project(datasets, windows + window_header("Graph1") + _layer() + curves)


def _bound(fig: dict) -> list[tuple[str, str, str]]:
    return [(c["book"], c["x"], c["y"]) for c in fig["curves"]]


@pytest.mark.parametrize("record_x", [None, 11])
def test_curve_is_drawn_from_the_recorded_sheet(record_x: int | None) -> None:
    (fig,) = extract_figures(_project(12, record_x=record_x))
    assert _bound(fig) == [("Book1@2", "A", "B")]
    assert bool(fig["curves"][0].get("xRecorded")) is (record_x is not None)
    assert "_recorded" not in fig["curves"][0]
    assert "curve_sheet_notes" not in fig
    (assessed,), manifest = assess_origin_figures([fig], container="opj")
    assert "curve_sheet_mismatch" not in assessed["fidelity"]["omissions"]
    assert "curve_sheet_mismatch" not in manifest["omissions"]


def test_curves_of_both_sheets_keep_their_own() -> None:
    (fig,) = extract_figures(_project(12, 2))
    assert _bound(fig) == [("Book1@2", "A", "B"), ("Book1", "A", "B")]
    assert "curve_sheet_notes" not in fig


@pytest.mark.parametrize(
    ("columns", "record_x"),
    [("B", None), ("A", None), ("AB", 1)],
    ids=["x-not-imported", "y-not-imported", "record-x-on-another-sheet"],
)
def test_nothing_is_guessed_where_the_sheet_cannot_be_drawn(
    columns: str, record_x: int | None
) -> None:
    (fig,) = extract_figures(_project(12, second_columns=columns, record_x=record_x))
    assert _bound(fig) == [("Book1", "A", "B")]
    note = {"book": "Book1", "x": "A", "y": "B", "recorded": "Book1@2"}
    assert fig["curve_sheet_notes"] == [note]
    (assessed,), manifest = assess_origin_figures([fig], container="opj")
    # The wording is the frontend's (it knows which books were imported).
    assert "curve_sheet_mismatch" in assessed["fidelity"]["omissions"]
    assert "curve_sheet_mismatch" in manifest["omissions"]
    assert "notes" not in assessed["fidelity"]


def test_a_record_x_on_another_sheet_than_the_y_is_noted() -> None:
    # Y is B on sheet 1 (id 2), the record's X is A of sheet 2 (id 11): a binding names one sheet
    (fig,) = extract_figures(_project(2, record_x=11))
    assert _bound(fig) == [("Book1", "A", "B")]
    assert "_recorded" not in fig["curves"][0] and "_recorded_axis" not in fig["curves"][0]
    note = {"book": "Book1", "x": "A", "y": "B", "recorded": "Book1@2", "axis": "x"}
    assert fig["curve_sheet_notes"] == [note]


def test_a_curve_on_a_sheet_that_cannot_be_placed_is_noted() -> None:
    # Sheet 2 is in the window but no dataset is on it, so it has no sheet id
    windows = window_header("Book1") + _sheet("Sheet1", 1) + _sheet("Sheet2", 11)
    graph = window_header("Graph1") + _layer() + _curve(12)
    (fig,) = extract_figures(project(_xy("", 1), windows + graph))
    assert _bound(fig) == [("Book1", "A", "B")]
    note = {"book": "Book1", "x": "A", "y": "B", "recorded": "sheet 2 of Book1"}
    assert fig["curve_sheet_notes"] == [note]


def test_curves_on_the_first_sheet_are_untouched() -> None:
    (fig,) = extract_figures(_project(2))
    assert _bound(fig) == [("Book1", "A", "B")] and "curve_sheet_notes" not in fig
    (single,) = extract_figures(_project(2, second_sheet=False))
    assert _bound(single) == [("Book1", "A", "B")] and "curve_sheet_notes" not in single


def _corpus(name: str) -> Path:
    found = origin_corpus_dir() / name
    if not has_project(found):
        found = next((origin_corpus_dir() / "public").rglob(name), found)
    if not has_project(found):
        pytest.skip(f"{name} is not in the local corpus")
    return found


def _realdata(name: str) -> tuple[dict[str, list[tuple[int, str, str]]], list[dict], dict]:
    """``(graph -> [(layer, book, y)], figures, book -> metadata)`` of a corpus project,
    having checked that every curve's book holds its X and Y with numbers."""
    path = _corpus(name)
    figures = extract_figures(path.read_bytes())
    books = {str(d.metadata["origin_book"]): d for d in read_origin_books(path)}
    curves: dict[str, list[tuple[int, str, str]]] = {}
    for fig in figures:
        for c in fig["curves"]:
            curves.setdefault(fig["name"], []).append((fig["layer"], c["book"], c["y"]))
            ds = books[c["book"]]
            names = list(ds.metadata["origin_column_names"])
            assert np.isfinite(ds.values[:, names.index(c["y"])]).any()
            assert c["x"] == ds.metadata["x_column_name"] or c["x"] in names
    return curves, figures, {k: d.metadata for k, d in books.items()}


@pytest.mark.realdata
def test_realdata_hc2convert_fit_curves_come_from_their_own_sheets() -> None:
    curves, figures, _ = _realdata("hc2convert.opj")
    for graph in (28, 29, 30, 31, 32, 34):
        fits = [(b, y) for _, b, y in curves[f"Graph{graph}"] if y == "B"]
        # every column B these graphs draw is a fit sheet's, never the data sheet's
        assert fits and all("@" in book for book, _ in fits), graph
    assert not any(f.get("curve_sheet_notes") for f in figures)


@pytest.mark.realdata
def test_realdata_do_graphs_are_drawn_from_sheet_6() -> None:
    curves, figures, books = _realdata("DO.opj")
    assert "Book1" not in books
    for graph in ("Graph1", "Graph6"):
        assert [(b, y) for _, b, y in curves[graph]] == [("Book1@6", c) for c in "BDF"]
    assert not any(f.get("curve_sheet_notes") for f in figures)


@pytest.mark.realdata
def test_realdata_cycling_graph3_is_on_the_sheet_the_library_calls_book1() -> None:
    """``Book1`` is one sheet (id 3): the workbook binding already is that sheet."""
    curves, _, books = _realdata("CYCLING.opj")
    assert [(b, y) for _, b, y in curves["Graph3"]] == [("Book1", c) for c in "EGH"]
    assert books["Book1"]["origin_sheet_id"] == "3"
