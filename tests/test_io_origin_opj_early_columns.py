"""``.opj`` column ids of the Origin 7 / 8 era (CPYA 4.2656 to 4.2946, F-906, F-907).

Their column-property blocks are 482 to 493 bytes; the id lookup of a curve's column
(``opj_curves.column_id_map``) only admitted blocks of 500+ bytes, so every curve of such a
file was left out as ``column_not_resolved``. Synthetic shapes run in CI; the anchors read the
public corpus (Origin 2026b COM read-back of the same files: ``[Book1]Sheet1!B`` against
``Book1_A``, rows 1 to 5).
"""

from __future__ import annotations

import struct

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.opj_curves import column_id_map, extract_curves
from quantized.io.origin_project.opj_row_numbered import X_NOT_RESOLVED, Y_IS_X_COLUMN


def _block(payload: bytes) -> tuple[int, bytes]:
    return (len(payload), payload)


def _window(name: str) -> tuple[int, bytes]:
    p = b"\x00\x00" + name.encode() + b"\x00"
    return _block(p + b"\x00" * (165 - len(p)))


def _column(cid: int, short: str, size: int, desig: int = 0) -> tuple[int, bytes]:
    p = bytearray(size)
    struct.pack_into("<H", p, 4, cid)
    p[0x06] = 0x0B
    p[0x11] = desig
    p[0x12 : 0x12 + len(short) + 1] = short.encode() + b"\x00"
    return _block(bytes(p))


@pytest.mark.parametrize("size", [482, 486, 489, 493, 515, 519])
def test_column_id_map_reads_every_era_size(size: int) -> None:
    blocks = [_window("Book1"), _column(1, "A", size, 3), _column(2, "B", size)]
    assert column_id_map(blocks) == {1: ("Book1", "A"), 2: ("Book1", "B")}


def test_column_id_map_still_ignores_a_non_column_size() -> None:
    blocks = [_window("Book1"), _column(1, "A", 300)]
    assert column_id_map(blocks) == {}


def test_a_curve_plotted_against_itself_is_left_out() -> None:
    # a sheet with no X column: the fallback X is its first column, which is the plotted one
    id_map = {1: ("Book1", "A")}
    anchor = bytearray(519)
    omitted: list[tuple[int, dict[str, str]]] = []
    from quantized.io.origin_project import opj_curves as oc

    anchor[:4] = oc._CURVE_PREFIX
    struct.pack_into("<H", anchor, 4, 1)
    anchor[oc._PLOT_TYPE_OFF] = 200  # a line plot
    blocks = [(519, bytes(anchor)), (len(oc._DATAPLOT_MAGIC) + 8, oc._DATAPLOT_MAGIC + b"\x00" * 8)]
    kept = extract_curves(blocks, 0, 2, id_map, {"Book1": "A"}, None, omitted)
    assert kept == []
    assert omitted[0][1]["reason"] == Y_IS_X_COLUMN


@pytest.mark.realdata
def test_labplot_origin8_projects_bind_their_curves() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("single_layer_two_axes.opj"))
    if not hits:
        pytest.skip("LabPlot specimen not in the corpus")
    payload, _ = _import_with_books(hits[0])
    (fig,) = payload["figures"]
    assert [(c["book"], c["x"], c["y"]) for c in fig["curves"]] == [("Book1", "A", "B")]
    assert not fig.get("curve_sheet_omitted")


@pytest.mark.realdata
def test_sheet_without_an_x_column_is_not_drawn_against_itself() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("DATA-metaG-Diversity-Index-Shannon-SF-DCM-OCT.opj"))
    if not hits:
        pytest.skip("specimen not in the corpus")
    payload, _ = _import_with_books(hits[0])
    for fig in payload["figures"]:
        assert not fig["curves"]  # Origin plots them against the row number: not decoded
        assert {n["reason"] for n in fig["curve_sheet_omitted"]} == {Y_IS_X_COLUMN, X_NOT_RESOLVED}
