"""A layer whose curve tokens sit in an LZ4 ``_SEPD`` attachment binds from the unpacked page.

F-916. Synthetic shape: an LZ4 attachment (its tokens written as matches) holding a ``FitLine``
page and its ``Residual`` page, each with curve tokens, in a file whose raw bytes hold no token.
``realdata`` anchors: the five fit pages (Minis ``FitLine63``, tilapia ``FitLine1`` / ``3`` /
``4`` / ``5``), whose x AND y equal Origin 2026b's plotted points to rtol 1e-12 (2026-12-11,
``ordinal_ids_oracle.py``, 9 of 9 plots).
"""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN
from quantized.io.origin_project.opju_figure_curves import ColumnIdTable
from quantized.io.origin_project.opju_lz4_objects import object_blocks
from quantized.io.origin_project.opju_packed_layer import packed_layer_curves
from quantized.io.origin_project.opju_unresolved_columns import (
    COLUMN_ID_UNRESOLVED,
    extract_curves_noting_unresolved,
)
from quantized.routes.parsers import _import_with_books

_TABLE = ColumnIdTable(
    {7: ("Book1", "C"), 54: ("Book1", "B"), 56: ("Book1", "D")},
    {},
    {"Book1": "A"},
    frozenset({"Book1"}),
)


_RUN = b"\x01\x01\x01\x01"  # four 01 bytes: the token's lead, written by LZ4 as a match
_BODY = b"\x80\x03%b\x00" + b"\x00" * 40


def _token(cid: int) -> bytes:
    return b"\x00" + _RUN + _BODY % cid.to_bytes(2, "little")


def _page(name: bytes, trail: int) -> bytes:
    return bytes([len(name) + 2]) + b"\x00\x00" + name + bytes([trail, 0x0C]) + b"\x00" * 8


def _lengths(n: int) -> bytes:
    return bytes([255] * ((n - 15) // 255) + [(n - 15) % 255]) if n >= 15 else b""


def _sepd(parts: list[bytes]) -> bytes:
    """``_SEPD 05 01 <n> 00 <size u32> <LZ4 block>``. Each ``_token`` part writes its four 01
    bytes as a match on the 01 bytes the block opens with, so the raw file never holds the token
    (as in a real attachment, F-583) while the decoded block does."""
    decoded = bytearray()
    out = bytearray()
    lit = bytearray(_RUN)
    for part in parts:
        if part.startswith(b"\x00" + _RUN):
            lit += b"\x00"
            out += bytes([min(len(lit), 15) << 4]) + _lengths(len(lit)) + lit
            decoded += lit
            out += len(decoded).to_bytes(2, "little")  # offset back to the opening run
            decoded += _RUN
            lit = bytearray(part[1 + len(_RUN) :])
        else:
            lit += part
    decoded += lit
    out += bytes([min(len(lit), 15) << 4]) + _lengths(len(lit)) + lit
    body = 4 + len(out)
    varint = bytes([body & 0x7F | 0x80, body >> 7]) if body >= 0x80 else bytes([body])
    return b"_SEPD\x05\x01" + varint + b"\x00" + len(decoded).to_bytes(4, "little") + bytes(out)


def _file(parts: list[bytes]) -> tuple[bytes, int]:
    b = b"\x00" * 64 + _sepd(parts) + b"\x00" * 64
    return b, 80  # an offset inside the attachment's LZ4 data: the layer's anchor


_PAGES = [
    _page(b"FitLine1", 0x8E),
    _token(7),
    _token(54),
    _page(b"Residual1", 0x8D),
    _token(56),
]


def test_the_synthetic_attachment_hides_its_tokens_from_a_raw_search() -> None:
    b, _start = _file(_PAGES)
    assert CURVE_TOKEN.search(b) is None
    assert CURVE_TOKEN.search(object_blocks(b)[0][2]) is not None


def test_a_packed_layer_binds_its_own_page_not_the_residual_page() -> None:
    b, start = _file(_PAGES)
    omitted: list[tuple[int, dict[str, str]]] = []
    curves = packed_layer_curves(b, start, "FitLine1", _TABLE, None, omitted, None)
    assert [(c["book"], c["y"]) for c in curves] == [("Book1", "C"), ("Book1", "B")]
    assert not omitted


def test_the_layer_retry_reaches_the_packed_page_before_the_unresolved_note() -> None:
    b, start = _file(_PAGES)
    omitted: list[tuple[int, dict[str, str]]] = []
    curves = extract_curves_noting_unresolved(
        b, start, len(b), _TABLE, None, omitted, None, None, page="FitLine1"
    )
    assert [c["y"] for c in curves] == ["C", "B"]
    assert COLUMN_ID_UNRESOLVED not in {n["reason"] for _i, n in omitted}


def test_an_anchor_outside_every_attachment_binds_nothing() -> None:
    """NEG: the raw bytes outside an attachment are the usual search's, not this one's."""
    b, _start = _file(_PAGES)
    assert packed_layer_curves(b, 3, "FitLine1", _TABLE, None, [], None) == []


def test_a_page_the_attachment_does_not_name_binds_nothing() -> None:
    """NEG: the anchor's page must be the one the figure is named for (the Residual page's plots
    are not the FitLine page's, and an unnamed anchor binds nothing)."""
    b, start = _file(_PAGES)
    assert packed_layer_curves(b, start, "Other", _TABLE, None, [], None) == []
    assert packed_layer_curves(b, start, "", _TABLE, None, [], None) == []
    got = packed_layer_curves(b, start, "Residual1", _TABLE, None, [], None)
    assert [c["y"] for c in got] == ["D"]  # the page's own plots, by name


def test_an_attachment_with_no_page_header_binds_nothing() -> None:
    """NEG: fail closed where the first page is not found (tokens alone prove no page)."""
    b, start = _file([_token(7), _token(54)])
    assert packed_layer_curves(b, start, "FitLine1", _TABLE, None, [], None) == []


def test_an_id_the_table_does_not_hold_binds_nothing() -> None:
    """NEG: a packed page whose ids are no column's draws nothing (never a guessed column)."""
    b, start = _file([_page(b"FitLine1", 0x8E), _token(900)])
    omitted: list[tuple[int, dict[str, str]]] = []
    assert packed_layer_curves(b, start, "FitLine1", _TABLE, None, omitted, None) == []
    assert omitted == []


# ---- realdata anchors (values equal Origin 2026b's, 2026-12-11) ----

_FIT = "origin/public/shawxgf_APFD-in-RAS-affect-tilapia-s-growth/生长指标非线性拟合.opju"
_MINIS = "origin/public/MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju"
# page -> the (book, x, y) of every plot Origin lists on it
_ORIGIN = {
    (_FIT, "FitLine1"): [("Book1", "A", "C"), ("Book1@7", "A", "B")],
    (_FIT, "FitLine3"): [("Book1@2", "A", "B"), ("Book1@11", "A", "B")],
    (_FIT, "FitLine4"): [("Book1@2", "A", "C"), ("Book1@13", "A", "B")],
    (_FIT, "FitLine5"): [("Book1@2", "A", "D")],
    (_MINIS, "FitLine63"): [("Book3", "H", "B"), ("Book3@17", "A", "B")],
}


@pytest.mark.realdata
@pytest.mark.parametrize(("rel", "page"), list(_ORIGIN))
def test_realdata_a_fit_page_draws_the_plots_origin_lists(
    corpus_dir: Path, rel: str, page: str
) -> None:
    p = corpus_dir / rel
    if not p.is_file():
        pytest.skip(f"{rel} not present")
    payload, _books = _import_with_books(p)
    fig = next(f for f in payload["figures"] if f["name"] == page)
    assert [(c["book"], c["x"], c["y"]) for c in fig["curves"]] == _ORIGIN[(rel, page)]
    assert not fig.get("curve_sheet_omitted")
