"""A column id with no record is read as its dataset's place in the file (F-911).

Synthetic shape: fake dataset headers and a hand-built id table drive ``ordinal_columns`` and the
layer retry. The ``realdata`` anchors name the datasets Origin 2026b COM reports for the same
plots (2026-12-11, ``tools/plot_corpus/ordinal_ids_oracle.py``: every plot's dataset equal, 20 of
22 y vectors equal value by value, the other two Y-error plots).
"""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace

import pytest

from quantized.io.origin_project import opju_loose_books as loose_mod
from quantized.io.origin_project import opju_ordinal_ids as oi
from quantized.io.origin_project.opju_figure_curves import (
    ColumnIdTable,
    column_id_table,
    opju_pages,
)
from quantized.io.origin_project.opju_unresolved_columns import (
    COLUMN_ID_UNRESOLVED,
    LOOSE_DATASET,
    extract_curves_noting_unresolved,
    settle_unresolved,
)
from quantized.routes.parsers import _import_with_books

_NAMES = ["Book1_A", "Book1_B", "Gone_A", "Gone_B", "Book1_C@3", "Book1_D@3"]


def _table(ids: dict[int, tuple[str, str]]) -> ColumnIdTable:
    return ColumnIdTable(ids, {}, {}, frozenset(b for b, _ in ids.values()))


@pytest.fixture
def fake(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setattr(
        oi, "find_headers", lambda _b: [SimpleNamespace(name=n, is_column=True) for n in _NAMES]
    )
    monkeypatch.setattr(oi, "iter_opju_windows", lambda _b: [(0, "Book1")])
    monkeypatch.setattr(loose_mod, "iter_opju_windows", lambda _b: [(0, "Book1")])
    yield


def _token(cid: int) -> bytes:
    return b"\x00\x01\x01\x01\x80\x03" + cid.to_bytes(2, "little") + b"\x00" + b"\x00" * 40


_RECORDED = {1: ("Book1", "A"), 2: ("Book1", "B")}


def test_an_id_with_no_record_is_the_header_at_its_place(fake: None) -> None:
    got = oi.ordinal_columns(b"synthetic-1", _table(_RECORDED))
    assert got is not None
    assert got.ids[3] == oi.OrdinalId("Gone", "A", "Gone", True)  # no window owns it: loose
    assert got.ids[5] == oi.OrdinalId("Book1", "C", "Book1@3", False)  # a sheet of a window book
    assert 1 not in got.ids  # a recorded id is the table's


def test_a_recorded_id_at_another_place_proves_nothing(fake: None) -> None:
    """NEG: one recorded id off its place (a deleted dataset shifts the rest) fails the file."""
    shifted = {**_RECORDED, 3: ("Book1", "Z")}
    assert oi.ordinal_columns(b"synthetic-2", _table(shifted)) is None


def test_fewer_than_two_recorded_ids_prove_nothing(fake: None) -> None:
    assert oi.ordinal_columns(b"synthetic-3", _table({1: ("Book1", "A")})) is None


def test_a_recorded_id_past_the_last_header_proves_nothing(fake: None) -> None:
    assert oi.ordinal_columns(b"synthetic-4", _table({**_RECORDED, 99: ("Book1", "A")})) is None


def test_a_layer_binds_a_sheet_column_and_a_loose_dataset(fake: None) -> None:
    b = _token(5) + _token(3)
    omitted: list[tuple[int, dict[str, str]]] = []
    table = _table(_RECORDED)
    curves = extract_curves_noting_unresolved(b, 0, len(b), table, None, omitted, None, None)
    notes = [n for _i, n in omitted]
    # the loose dataset binds to its data-only book (F-914), drawn or left out under a reason
    loose = [c for c in curves if c["book"] == "Gone"] or [n for n in notes if n["book"] == "Gone"]
    assert loose
    assert LOOSE_DATASET not in {n["reason"] for n in notes}
    # the sheet column was bound at its place: drawn, or left out under a reason of its own
    bound = [c for c in curves if c["y"] == "C"] or [n for n in notes if n["y"] == "C"]
    assert bound
    assert COLUMN_ID_UNRESOLVED not in {n["reason"] for n in notes}


def test_an_id_past_the_headers_keeps_the_unresolved_note(fake: None) -> None:
    """NEG: an analysis fit curve's id is far past the headers (35850 beside 404): not placed."""
    b = _token(500)
    omitted: list[tuple[int, dict[str, str]]] = []
    extract_curves_noting_unresolved(b, 0, len(b), _table(_RECORDED), None, omitted, None, None)
    assert [n["reason"] for _i, n in omitted] == [COLUMN_ID_UNRESOLVED]


def test_a_page_that_draws_after_all_loses_a_loose_note_too() -> None:
    note = {"book": "G", "x": "", "y": "A", "recorded": "G", "reason": LOOSE_DATASET}
    out = settle_unresolved([{"name": "M", "map": {"book": "V"}, "curve_sheet_omitted": [note]}])
    assert out[0]["curve_sheet_omitted"] == []


# ---- realdata anchors: the dataset names Origin 2026b COM lists for these plots ----

_TECH = "origin/public/2296844646-tech_gabp/迭代次数.opju"
_MCM = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)
_RSOS = (
    "origin/public/Surfacegrowthgroup_Long-range-correlations-in-discrete-kinetic-roughening/"
    "figure_data_origin/RSOS_TC_all.opju"
)
_FIT = "origin/public/shawxgf_APFD-in-RAS-affect-tilapia-s-growth/生长指标非线性拟合.opju"
_HC2 = "origin/Hc2 data.opju"


def _names(corpus_dir: Path, rel: str, page: str) -> tuple[set[str], set[str]]:
    p = corpus_dir / rel
    if not p.is_file():
        pytest.skip(f"{rel} not present")
    payload, _books = _import_with_books(p)
    fig = [f for f in payload["figures"] if f["name"] == page]
    notes = [n for f in fig for n in f.get("curve_sheet_omitted", [])]
    names = {f"{(n['recorded'] or n['book']).partition('@')[0]}_{n['y']}" for n in notes}
    names |= {
        f"{n['recorded'].partition('@')[0]}_{n['y']}@{n['recorded'].partition('@')[2]}"
        for n in notes
        if "@" in n["recorded"]
    } - {f"{n['recorded'].partition('@')[0]}_{n['y']}" for n in notes if "@" in n["recorded"]}
    return names, {n["reason"] for n in notes}


def _curve_names(corpus_dir: Path, rel: str, page: str) -> set[str]:
    p = corpus_dir / rel
    if not p.is_file():
        pytest.skip(f"{rel} not present")
    payload, _books = _import_with_books(p)
    curves = [c for f in payload["figures"] if f["name"] == page for c in f["curves"]]
    return {f"{c['book']}_{c['y']}" for c in curves}


@pytest.mark.realdata
def test_realdata_loose_datasets_bind_to_the_dataset_origin_lists(corpus_dir: Path) -> None:
    """The plotted datasets are the names Origin 2026b reports; since F-914 they are drawn."""
    assert _curve_names(corpus_dir, _TECH, "Graph2") == {"Book1A_D"}
    names = _curve_names(corpus_dir, _RSOS, "RSOS_TC_dis")
    assert {"Book2CABAAC_B"} - names == {"Book2CABAAC_B"}  # a plot Origin hides stays left out
    assert {"Book2CABAAC_D", "Book2CABAAC_R", "MatlabAAAC_B"} <= names
    assert len(names) == 9


@pytest.mark.realdata
def test_realdata_a_result_sheet_column_is_named_on_its_sheet(corpus_dir: Path) -> None:
    names, reasons = _names(corpus_dir, _MCM, "Graph1B")
    assert {"Book1B_B@3", "Book1B_C@3"} <= names
    assert COLUMN_ID_UNRESOLVED not in reasons


@pytest.mark.realdata
def test_realdata_a_fit_curve_id_past_the_headers_stays_unresolved(corpus_dir: Path) -> None:
    """NEG: the fit sheets' ids (35850 to 37385) are past the file's 404 headers."""
    _names_, reasons = _names(corpus_dir, _FIT, "FitLine1")
    assert reasons == {COLUMN_ID_UNRESOLVED}


@pytest.mark.realdata
def test_realdata_a_file_whose_recorded_ids_disagree_reads_no_place(corpus_dir: Path) -> None:
    """NEG: Hc2 data has recorded ids off their header's place: no id is read from its place."""
    p = corpus_dir / _HC2
    if not p.is_file():
        pytest.skip(f"{_HC2} not present")
    b = p.read_bytes()
    assert oi.ordinal_columns(b, column_id_table(b, opju_pages(b))) is None
