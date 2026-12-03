"""A Z-designated column is the third box of an Origin box page (ledger F-420 to F-429).

``OverallError`` ``Graph6`` to ``Graph9`` plot columns A, B and C of their book as three boxes
(COM plot list: plot type 206, x dataset ``_A``), and C is designated Z: its id record carries the
offset-17 code 5 with the ``20 61`` marker, which the field walk did not admit, so the third curve
was never decoded. The id table now keeps a Z id APART from the other ids (``z_ids``) and only a
box-family token resolves one. Synthetic bytes use invented names; the realdata tests compute
their expectation at run time.
"""

from __future__ import annotations

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages
from test_io_origin_opju_x_error_ids import _book, _tn_record


def _table(code: int, marker: bytes, cid: int = 20):
    b = _book(_tn_record(cid, "Zc", code, 21, marker))
    return column_id_table(b, opju_pages(b))


def test_code_5_with_the_20_61_marker_is_a_z_column_kept_apart() -> None:
    t = _table(5, b"\x20\x61")
    assert t.z_ids == {20: ("Wbk", "Zc")}
    assert t.ids == {} and not t.x_ids and not t.yerr_ids  # no other reader sees it


@pytest.mark.parametrize(
    ("code", "marker"),
    [
        (5, b"\x21\x61"), (5, b"\x30\x61"), (5, b"\x21\x51"),  # code 5 behind another marker
        (4, b"\x20\x61"),  # a label column: the same marker, another code
        (0, b"\x20\x61"), (1, b"\x20\x61"),
    ],
)
def test_nothing_else_is_read_as_z(code: int, marker: bytes) -> None:
    t = _table(code, marker)
    assert t.z_ids == {}


def test_a_z_id_never_replaces_a_plain_column_of_the_same_id() -> None:
    plain = _tn_record(20, "Yc", 3, 21, b"\x21\x51")
    z = _tn_record(20, "Zc", 5, 21, b"\x20\x61")
    b = _book(plain + z)
    t = column_id_table(b, opju_pages(b))
    assert t.ids.get(20) == ("Wbk", "Yc") and 20 not in t.z_ids


_FILE = "public/he-xiaolin_Online-perceived-risk-study/Fig4_ExtFig9/OverallError.opju"


@pytest.mark.realdata
def test_realdata_overallerror_pages_draw_the_z_column_as_the_third_box() -> None:
    path = origin_corpus_dir() / _FILE
    if not has_project(path):
        pytest.skip("OverallError project not present")
    from quantized.routes.parsers import _import_with_books

    payload, _ = _import_with_books(path)
    pages = {f["name"]: f for f in payload["figures"]}
    assert {"Graph6", "Graph7", "Graph8", "Graph9"} <= set(pages)
    for name in ("Graph6", "Graph7", "Graph8", "Graph9"):
        ys = [c["y"] for c in pages[name]["curves"]]
        assert ys == ["A", "B", "C"], name  # X column, then Y B, then the Z column
        assert {c["plotType"] for c in pages[name]["curves"]} == {"box"}


_PENGUINS = "public/TJCSGAO_origin-publication-figures/assets/opju/fig04_box_raw_penguins.opju"


@pytest.mark.realdata
def test_realdata_penguins_plots_the_x_column_as_the_first_box() -> None:
    """Graph9 plots A (the book's X, no X field written), B and C (COM: 206, x dataset ``_A``)."""
    path = origin_corpus_dir() / _PENGUINS
    if not has_project(path):
        pytest.skip("penguins project not present")
    from quantized.routes.parsers import _import_with_books

    payload, _ = _import_with_books(path)
    page = next(f for f in payload["figures"] if f["name"] == "Graph9")
    assert [c["y"] for c in page["curves"]] == ["A", "B", "C"]
    assert not page.get("curve_sheet_omitted")  # nothing is left out any more
