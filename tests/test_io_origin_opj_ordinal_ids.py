"""A ``.opj`` plot of a dataset no window owns binds by the dataset's place (F-1030).

The id of a column is its 1-based place among the file's datasets in file order. Synthetic
shapes prove the gate (recorded ids must all agree, an id past the last dataset, a matrix or a
second-sheet dataset stay unresolved); the ``realdata`` anchors are the three Tsui template
projects, whose datasets have no workbook window at all: Origin 2026b COM lists their plots as
``[??]!Book1_B`` etc. and draws exactly the decoded values (10 of 10 plots, x and y equal to
1e-12, ``docs/origin_re/opj_loose_datasets_2026-12.md``).
"""

from __future__ import annotations

import struct

import numpy as np
import pytest

from origin_corpus import origin_corpus_dir
from origin_opj_fixtures import DOUBLE, dataset, dataset_header, project
from quantized.io.origin_project import opj_curves as oc
from quantized.io.origin_project.container import walk_blocks
from quantized.io.origin_project.opj_ordinal_ids import with_ordinal_ids


def _walk(names: list[str]) -> list[tuple[int, bytes]]:
    data = struct.pack("<2d", 1.0, 2.0)
    sets = [dataset(dataset_header(n, DOUBLE, total=2, used=2), data) for n in names]
    return list(walk_blocks(project(sets)))


def _anchor(cid: int, x: int = 0) -> list[tuple[int, bytes]]:
    rec = bytearray(519)
    rec[:4] = oc._CURVE_PREFIX
    struct.pack_into("<H", rec, 4, cid)
    struct.pack_into("<H", rec, 35, x)
    rec[37], rec[38] = 0x21, 0x61
    return [(519, bytes(rec)), (16, oc._DATAPLOT_MAGIC + b"\x00" * 8)]


def test_an_unrecorded_id_is_the_dataset_at_its_place() -> None:
    walked = _walk(["Book1_A", "Book1_B", "Book1_C", "Book1_D"]) + _anchor(4, 3)
    assert with_ordinal_ids(walked, {}) == {4: ("Book1", "D"), 3: ("Book1", "C")}


def test_recorded_ids_that_agree_are_kept_and_extended() -> None:
    walked = _walk(["Book1_A", "Book1_B", "Book1_C"]) + _anchor(3)
    ids = {1: ("Book1", "A"), 2: ("Book1", "B")}
    assert with_ordinal_ids(walked, ids) == {**ids, 3: ("Book1", "C")}


def test_a_recorded_id_at_another_place_withholds_the_reading() -> None:
    """NEG: one recorded id that is not at its dataset's place (a renamed or truncated name)."""
    walked = _walk(["Book1_A", "Book1_B", "Book1_C"]) + _anchor(3)
    ids = {1: ("Book1", "B"), 2: ("Book1", "A")}
    assert with_ordinal_ids(walked, ids) is ids


def test_a_single_recorded_id_is_too_little_to_prove_it() -> None:
    walked = _walk(["Book1_A", "Book1_B", "Book1_C"]) + _anchor(3)
    ids = {1: ("Book1", "A")}
    assert with_ordinal_ids(walked, ids) is ids


def test_an_id_past_the_last_dataset_stays_unresolved() -> None:
    walked = _walk(["Book1_A", "Book1_B"]) + _anchor(9)
    assert with_ordinal_ids(walked, {}) == {}


def test_a_dataset_that_is_not_a_worksheet_column_or_is_on_a_later_sheet_stays_unresolved() -> None:
    walked = _walk(["fn", "Book1_B@2"]) + _anchor(1) + _anchor(2)
    assert with_ordinal_ids(walked, {}) == {}


def test_nothing_missing_changes_nothing() -> None:
    walked = _walk(["Book1_A", "Book1_B"]) + _anchor(2)
    ids = {2: ("Book1", "B")}
    assert with_ordinal_ids(walked, ids) is ids


def _tsui(name: str) -> object:
    hits = sorted(origin_corpus_dir().rglob(name))
    if not hits:
        pytest.skip(f"{name} not in the corpus")
    return hits[0]


# page, layer -> (X, Y) of the Origin read-back (`[??]!Book_Y`), and Origin's point counts
ORIGIN = {
    "CV-TEST.opj": {("Graph1", 1): [("A", "B", 291), ("C", "D", 323), ("E", "F", 365)]},
    "XRD1.opj": {
        ("Graph1", 1): [("M", "N", 7001)],
        ("Graph1", 2): [("C", "D", 7001)],
        ("Graph1", 4): [("M", "N", 7001)],
        ("Graph1", 5): [("I", "J", 64)],
        ("Graph1", 6): [("K", "L", 15)],
    },
    "XRD3.opj": {("Graph4", 1): [("A", "B", 207)], ("Graph4", 2): [("E", "F", 2502)]},
}


# layers Origin hides (``layer.show`` = 0, F-1031): their plots bind but the page does not draw them
HIDDEN = {
    ("Graph1", 1),
    ("Graph1", 2),
    ("Graph1", 5),
    ("Graph1", 6),
}  # 5, 6: drop-line sticks (F-1032)


@pytest.mark.realdata
@pytest.mark.parametrize("name", sorted(ORIGIN))
def test_loose_dataset_plots_open_with_origins_columns(name: str) -> None:
    from quantized.routes.parsers import _import_with_books

    payload, _ = _import_with_books(_tsui(name))  # type: ignore[arg-type]
    seen = {
        (f["name"], f["layer"]): [(c["x"], c["y"]) for c in f["curves"]]
        for f in payload["figures"]
        if f["curves"]
    }
    want = {
        k: [(x, y) for x, y, _n in v]
        for k, v in ORIGIN[name].items()
        if not (name == "XRD1.opj" and k in HIDDEN)
    }
    assert seen == want
    assert all(
        o["reason"] == "drop_lines_not_drawn"
        for f in payload["figures"]
        for o in f.get("curve_sheet_omitted", [])
    )


@pytest.mark.realdata
def test_the_bound_columns_have_origins_point_counts() -> None:
    from quantized.io.origin_project.opj import parse_opj

    for name, pages in ORIGIN.items():
        books = parse_opj(_tsui(name)).books  # type: ignore[arg-type]
        cols = {c: np.asarray(v) for cols in books.values() for c, v in cols}
        for plots in pages.values():
            for x, y, n in plots:
                assert len(cols[x]) == len(cols[y]) == n
