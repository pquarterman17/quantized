"""The fit pages kept in an LZ4 attachment are opened from the spliced file (F-990).

Synthetic shape (CI): an attachment holding a ``FitLine`` page, spans of the spliced file, the
``add_packed_fit_pages`` merge and its refusals, and the X span written as a length-headed block of
raw doubles (``opju_axis_x_block``). ``realdata`` anchors: the pages of the corpus whose x and y
ranges and plots equal Origin 2026b's read-back (``fitline_oracle.py``, 2026-12-12).
"""

from __future__ import annotations

import struct
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from opju_text_builder import text_object
from quantized.io.origin_project.opju_axis_real_form import _parse_real_record
from quantized.io.origin_project.opju_axis_x_block import x_block
from quantized.io.origin_project.opju_lz4_objects import (
    object_blocks,
    unpack_objects,
    unpacked_blocks,
)
from quantized.io.origin_project.opju_packed_fit_pages import add_packed_fit_pages, packed_fit_pages
from quantized.io.origin_project.opju_packed_page import layer_title_fields, packed_page_window
from quantized.routes.parsers import _import_with_books
from test_io_origin_packed_layer import _file, _page, _token

_ANCHOR = b"\x03\x00\x00\x1f" + b"\x00" * 8


def _fit(name: bytes, anchors: int = 1) -> list[bytes]:
    return [_page(name, 0x8E), *[_ANCHOR] * anchors, text_object("XB", "%(?X)"), _token(7)]


def _d(*values: float) -> bytes:
    return b"".join(struct.pack("<d", v) for v in values)


# ---- the spans of a spliced file ------------------------------------------------------------


def test_a_stored_file_has_its_attachments_and_a_spliced_file_has_their_places() -> None:
    b, _start = _file(_fit(b"FitLine1"))
    assert unpacked_blocks(b) == object_blocks(b)
    spliced = unpack_objects(b)
    ((lo, hi, raw),) = unpacked_blocks(spliced)
    assert spliced[lo:hi] == raw == object_blocks(b)[0][2]
    assert not object_blocks(spliced)  # no attachment is left to decode


def test_the_packed_readers_read_a_spliced_page_as_they_read_the_stored_one() -> None:
    b, start = _file(_fit(b"FitLine1"))
    spliced = unpack_objects(b)
    at = unpacked_blocks(spliced)[0][0] + 20
    stored = layer_title_fields(b, start, len(b), None, "FitLine1", False)
    assert layer_title_fields(spliced, at, len(spliced), None, "FitLine1", False) == stored
    assert packed_page_window(spliced, at, "FitLine1") is not None


# ---- which pages are candidates -------------------------------------------------------------


def test_a_fit_page_with_one_layer_anchor_is_a_candidate_and_others_are_not() -> None:
    b, _ = _file([*_fit(b"FitLine1"), *_fit(b"FitLine2", anchors=2), *_fit(b"Residual1")])
    assert packed_fit_pages(b) == {"FitLine1"}  # two anchors: which is the figure's is unknown
    assert packed_fit_pages(b"\x00" * 100) == frozenset()


# ---- the merge ------------------------------------------------------------------------------


def _book(name: str, columns: str) -> Any:
    return SimpleNamespace(
        metadata={
            "origin_book": name,
            "origin_column_names": list(columns),
            "x_column_name": "A",
            "column_designations": {c: ("X" if c == "A" else "Y") for c in columns},
        }
    )


def _fig(name: str, curves: list[tuple[str, str, str]], layer: int = 1) -> dict[str, Any]:
    return {
        "name": name,
        "layer": layer,
        "curves": [{"book": bk, "x": x, "y": y} for bk, x, y in curves],
    }


_GOOD = [("Book1", "A", "C"), ("Book1@3", "A", "B")]
_BOOKS = [_book("Book1", "ABCD"), _book("Book1@3", "AB")]


def _merge(
    stored: list[dict[str, Any]], rerun_out: list[dict[str, Any]], b: bytes | None = None
) -> list[dict[str, Any]]:
    raw = b if b is not None else _file(_fit(b"FitLine1"))[0]
    return add_packed_fit_pages(stored, raw, _BOOKS, lambda _spliced: rerun_out)


def test_a_proven_page_is_added_after_the_stored_figures() -> None:
    stored = [_fig("Graph1", _GOOD)]
    out = _merge(stored, [_fig("FitLine1", _GOOD)])
    assert [f["name"] for f in out] == ["Graph1", "FitLine1"]
    assert stored[0] is out[0]  # what opened before is the same object, untouched


def test_the_page_the_stored_run_has_is_never_replaced() -> None:
    """NEG: a figure of that name is the stored run's, however empty: unless the only thing the
    stored run withheld is a data curve for ``x_token_differs`` (below)."""
    stored = [_fig("FitLine1", [])]
    assert _merge(stored, [_fig("FitLine1", _GOOD)]) is stored
    other = {**_fig("FitLine1", []), "curve_sheet_omitted": [{"reason": "book_not_imported"}]}
    assert _merge([other], [_fig("FitLine1", _GOOD)]) == [other]
    mixed = {
        **_fig("FitLine1", []),
        "curve_sheet_omitted": [{"reason": "x_token_differs"}, {"reason": "book_not_imported"}],
    }
    assert _merge([mixed], [_fig("FitLine1", _GOOD)]) == [mixed]
    drawn = {**_fig("FitLine1", _GOOD), "curve_sheet_omitted": [{"reason": "x_token_differs"}]}
    assert _merge([drawn], [_fig("FitLine1", _GOOD)]) == [drawn]  # it has a curve: kept as it was


@pytest.mark.parametrize(
    "bad",
    [
        [("Book1", "F", "C"), ("Book1@3", "A", "B")],  # X column the book does not hold
        [("Book1", "A", "Z")],  # Y column it does not hold
        [("Book9", "A", "B")],  # a book the import did not make
        [("Book1@4", "A", "B")],  # a sheet the import did not make
        [],  # nothing to draw
    ],
)
def test_a_page_with_a_curve_the_books_cannot_draw_is_refused_whole(
    bad: list[tuple[str, str, str]],
) -> None:
    """NEG: a page is not drawn without a curve the books cannot draw."""
    stored = [_fig("Graph1", _GOOD)]
    assert _merge(stored, [_fig("FitLine1", bad)]) is stored


def test_a_page_found_twice_or_off_layer_one_is_refused() -> None:
    stored: list[dict[str, Any]] = []
    twice = [_fig("FitLine1", _GOOD), _fig("FitLine1", _GOOD, layer=2)]
    assert _merge(stored, twice) is stored
    assert _merge(stored, [_fig("FitLine1", _GOOD, layer=2)]) is stored


def test_a_name_the_attachments_do_not_hold_is_never_taken_from_the_rerun() -> None:
    """NEG: the second run sees the whole file; only the attachments' own candidates count."""
    stored: list[dict[str, Any]] = []
    assert _merge(stored, [_fig("FitLine9", _GOOD), _fig("Graph7", _GOOD)]) is stored


def test_a_file_with_no_attachment_is_not_run_a_second_time() -> None:
    def boom(_b: bytes) -> list[dict[str, Any]]:
        raise AssertionError("no second run")

    stored = [_fig("Graph1", _GOOD)]
    assert add_packed_fit_pages(stored, b"\x00" * 200, _BOOKS, boom) is stored


# ---- the X span as a block of raw doubles ----------------------------------------------------


def _one(q: int) -> list[tuple[float, ...]]:  # the span fill: a step token of 5.0
    return [(5.0,)]


def test_the_block_of_two_doubles_leaves_the_step_to_the_span_fill() -> None:
    b = b"\x00\x00\x89\x10" + _d(-0.52, 21.52) + b"\x83\x02\x14\x40"
    assert x_block(b, 2, len(b), _one) == (-0.52, 21.52, 5.0, len(b) - 2)


def test_a_double_whose_low_byte_is_a_tag_byte_is_read_whole() -> None:
    """21.52 is ``85 eb 51 b8 1e 85 35 40``: the span fill refuses a literal that opens like a
    tag, which is why these records read as no record at all before."""
    assert _d(21.52)[0] == 0x85
    b = b"\x89\x10" + _d(-0.52, 21.52)
    assert x_block(b, 0, len(b), _one) is not None


def test_the_block_of_three_doubles_holds_its_step_and_fills_the_span() -> None:
    b = b"\x89\x18" + _d(-0.00226, 0.03776, 0.02)
    assert x_block(b, 0, len(b), _one) == (-0.00226, 0.03776, 0.02, 26)
    assert x_block(b + b"\x00", 0, len(b) + 1, _one) is None  # a byte past the block


@pytest.mark.parametrize("n", [17, 25])
def test_a_small_trailing_int_is_the_trailer_of_the_longer_forms(n: int) -> None:
    body = _d(1.0, 2.0) if n == 17 else _d(1.0, 2.0, 0.5)
    ok = b"\x89" + bytes([n]) + body + b"\x02"
    assert x_block(ok, 0, len(ok), _one) is not None
    bad = b"\x89" + bytes([n]) + body + b"\x40"
    assert x_block(bad, 0, len(bad), _one) is None


@pytest.mark.parametrize(
    "b",
    [
        b"\x89\x0f" + _d(1.0, 2.0)[:15],  # a length the form has no reading for
        b"\x89\x10" + _d(2.0, 2.0),  # from == to
        b"\x89\x10" + _d(float("nan"), 2.0),
        b"\x89\x10" + _d(1.0, float("inf")),
        b"\x89\x10" + _d(1.0, 2.0)[:12],  # the block runs past its span
        b"\x88\x10" + _d(1.0, 2.0),  # not the lead
    ],
)
def test_anything_else_is_refused(b: bytes) -> None:
    assert x_block(b, 0, len(b) + 4, lambda q: [(5.0,)]) is None


def test_a_step_the_fill_cannot_settle_is_not_guessed() -> None:
    b = b"\x89\x10" + _d(1.0, 2.0) + b"\x00\x00\x00"
    assert x_block(b, 0, len(b), lambda q: []) is None
    assert x_block(b, 0, len(b), lambda q: [(1.0,), (2.0,)]) is None


_TAIL = bytes.fromhex(  # the record of test_io_origin_opju_sep_last after its X span
    "810d08000001c3f5285c8f425d40018502d03f83020a408302e03f81350800000114ae47e17a9457c00100001010"
)


def test_a_record_with_a_raw_double_x_span_reads_to_its_axes() -> None:
    """The record of ``test_io_origin_opju_sep_last`` with its X span written as a block: the same
    X range, the same Y, and the step of the span."""
    head = b"\x03\x00\x00\x1f"
    rec = head + b"\x89\x10" + _d(-0.3, 10.3) + b"\x83\x02\x14\x40" + _TAIL
    got = _parse_real_record(rec, 4, len(rec))
    assert got is not None
    assert got[:2] == (-0.3, 10.3) and got[6] == 5.0
    assert (got[2], got[3]) == (0.25, 3.25)
    cut = head + b"\x89\x0f" + _d(-0.3, 10.3)[:15] + b"\x83\x02\x14\x40" + _TAIL
    assert _parse_real_record(cut, 4, len(cut)) is None  # a length the form does not know


# ---- realdata anchors (Origin 2026b, fitline_oracle.py 2026-12-12) ----------------------------

_BIALEK = (
    "origin/public/otyliab_acedemic-projects/Analiza-Spektroskopowa/"
    "Analiza-Spektroskopowa-Bialek.opju"
)
_TILAPIA = "origin/public/shawxgf_APFD-in-RAS-affect-tilapia-s-growth/生长指标非线性拟合.opju"
_MINIS = "origin/public/MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju"
_HC2 = "origin/Hc2 data.opju"


def _figs(corpus_dir: Path, rel: str) -> dict[str, dict[str, Any]]:
    p = corpus_dir / rel
    if not p.is_file():
        pytest.skip(f"{rel} not present")
    payload, _books = _import_with_books(p)
    return {f["name"]: f for f in payload["figures"] if f["name"].startswith("FitLine")}


@pytest.mark.realdata
@pytest.mark.parametrize("page", ["FitLine1", "FitLine2", "FitLine3", "FitLine4"])
def test_realdata_the_bialek_fit_pages_open_on_origins_x_range(corpus_dir: Path, page: str) -> None:
    fig = _figs(corpus_dir, _BIALEK)[page]
    assert (fig["x_from"], fig["x_to"]) == (-0.52, 21.52)  # layer.x.from / to
    assert fig["curves"]  # the fit curve of the page


@pytest.mark.realdata
def test_realdata_a_tilapia_page_the_splice_opens_has_origins_plots(corpus_dir: Path) -> None:
    fig = _figs(corpus_dir, _TILAPIA)["FitLine7"]
    assert (fig["x_from"], fig["x_to"]) == (3.08, 59.92)
    assert [(c["book"], c["x"], c["y"]) for c in fig["curves"]] == [
        ("Book1@3", "A", "B"),
        ("Book1@18", "A", "B"),
    ]


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("page", "x", "y"),
    [
        ("FitLine3", (2.4503664, 35.7759136), (0.09619, 2.6234737628498648)),  # Y opens ``80 0f``
        ("FitLine10", (2.9247308, 47.6670792), (0.09093, 1.47725)),  # a raw Y literal ``89 41 ...``
    ],
)
def test_realdata_minis_pages_whose_records_were_unread_open_on_origins_ranges(
    corpus_dir: Path, page: str, x: tuple[float, float], y: tuple[float, float]
) -> None:
    """F-993: the layer record reads, and the axis ranges equal Origin 2026b's ``layer.x/y``."""
    fig = _figs(corpus_dir, _MINIS)[page]
    assert (fig["x_from"], fig["x_to"], fig["y_from"], fig["y_to"]) == (*x, *y)
    assert fig["curves"]


@pytest.mark.realdata
def test_realdata_hc2_book3_pages_open_on_the_x_origin_plots_them_against(
    corpus_dir: Path,
) -> None:
    """Origin 2026b lists all 49 ``FitLine`` pages of Hc2 data (the earlier read-back stopped at a
    string limit, F-994) and plots the 22 of ``Book3`` as ``C`` / ``D`` / ``E`` against ``F``."""
    figs = _figs(corpus_dir, _HC2)
    for name, y in {"FitLine5": "C", "FitLine6": "D", "FitLine10": "E", "FitLine21": "C"}.items():
        assert [(c["book"], c["x"], c["y"]) for c in figs[name]["curves"]][0] == ("Book3", "F", y)


def test_a_page_whose_data_curve_the_stored_run_withheld_is_opened_from_the_splice() -> None:
    """Hc2 data (F-993): the stored run left the data curve of 14 ``Book3`` pages out as
    ``x_token_differs`` (the packed record names X column ``F``, not the ``A`` it binds); the
    spliced run reads that X, and Origin's plots are the same, so the page is the spliced one,
    in the stored page's place, and its siblings on that book are opened as well."""
    note = {"book": "Book1", "x": "A", "y": "C", "recorded": "Book1", "reason": "x_token_differs"}
    stored = [{**_fig("FitLine7", []), "curve_sheet_omitted": [note]}, _fig("Graph1", _GOOD)]
    spliced = [("Book1", "D", "C"), ("Book1@3", "A", "B")]
    raw, _ = _file([*_fit(b"FitLine7"), *_fit(b"FitLine8")])
    out = _merge(stored, [_fig("FitLine7", spliced), _fig("FitLine8", spliced)], raw)
    assert [f["name"] for f in out] == ["FitLine7", "Graph1", "FitLine8"]  # in place, then added
    assert out[0]["curves"] and out[1] is stored[1]  # the stored page with a curve is untouched


def test_a_withheld_page_the_splice_cannot_draw_stays_as_it_was() -> None:
    """NEG: the stored page is replaced only by a spliced page that draws."""
    note = {"book": "Book1", "x": "A", "y": "C", "recorded": "Book1", "reason": "x_token_differs"}
    stored = [{**_fig("FitLine1", []), "curve_sheet_omitted": [note]}]
    assert _merge(stored, [_fig("FitLine1", [("Book1", "Z", "C")])]) is stored
    assert _merge(stored, [_fig("FitLine1", [])]) is stored
