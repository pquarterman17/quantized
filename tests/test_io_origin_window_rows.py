"""A ``.opju`` column's rows come from its window record, not its header (ledger F-1524).

An operation on a row range leaves that range in the column's storage header;
the record in the worksheet window keeps the true display range. The bytes
here are built from the general shape (a sheet header, a packed 519-byte
property block), so these need no corpus.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.io.origin_project import opju_window_rows
from quantized.io.origin_project.opju_blocks import DatasetHeader, find_headers
from quantized.io.origin_project.opju_display_range import decode_rows
from quantized.io.origin_project.opju_records import DatasetRecord, decode_record


def _literals(data: bytes) -> bytes:
    return b"".join(
        bytes([len(data[i : i + 127])]) + data[i : i + 127] for i in range(0, len(data), 127)
    )


def _sheet(n: int) -> bytes:
    body = bytearray(199)
    body[91:95] = (n - 1).to_bytes(4, "little")
    body += b"Data\n\x00\x10\x01\x09_SEPD\x04\x00\x00"
    return b"\x82\x02\x50\x64" + _literals(bytes(body))


def _record(name: str, begin: int, end: int) -> bytes:
    """One column property block: 519 bytes, zero runs packed."""
    raw = bytearray(519)
    raw[0], raw[6] = 0x10, 0x0B
    raw[7:11] = begin.to_bytes(4, "little")
    raw[11:15] = end.to_bytes(4, "little")
    raw[0x12 : 0x12 + len(name[:11])] = name[:11].encode()
    zeros = len(raw) - 0x20
    tokens = bytes([0x20]) + bytes(raw[:0x20])
    while zeros:
        n = min(zeros, 66) if zeros - min(zeros, 66) not in (1, 2) else 60
        tokens += bytes([0x80 | (n - 3)])
        zeros -= n
    return b"\x80" + bytes([len(tokens)]) + tokens


def _header(name: str, first: int, used: int, total: int = 32) -> DatasetHeader:
    return DatasetHeader(name, 0, 0, 0, total, used, 8, 0, first_row=first)


def _rows(
    monkeypatch: pytest.MonkeyPatch, raw: bytes, *headers: DatasetHeader
) -> list[tuple[int, int, bool]]:
    monkeypatch.setattr(opju_window_rows, "span_pages", lambda b, pages: [(0, "Bk")])
    got = opju_window_rows.with_window_rows(raw, list(headers))
    return [(h.first_row, h.used_rows, h.range_unproven) for h in got]


def test_a_leftover_operation_range_gives_way_to_the_window_record(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    raw = _sheet(1) + _record("B", 0, 10) + _record("C", 2, 9)
    assert _rows(monkeypatch, raw, _header("Bk_B", 2, 8), _header("Bk_C", 4, 6)) == [
        (0, 10, False),  # no display range: all ten rows
        (2, 9, False),  # a real one under a later operation's range
    ]


def test_the_record_is_the_one_on_the_same_sheet(monkeypatch: pytest.MonkeyPatch) -> None:
    raw = _sheet(1) + _record("B", 0, 10) + _sheet(4) + _record("B", 3, 7)
    assert _rows(monkeypatch, raw, _header("Bk_B@4", 0, 10), _header("Bk_B", 3, 7)) == [
        (3, 7, False),
        (0, 10, False),
    ]


def test_a_long_name_is_matched_on_the_eleven_characters_the_record_keeps(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    raw = _sheet(1) + _record("Wavelengthnm.", 0, 10)
    assert _rows(monkeypatch, raw, _header("Bk_Wavelengthnm.", 0, 6)) == [(0, 10, False)]
    # two columns share the cut name: neither is bound, both are kept
    pair = (_header("Bk_Wavelengthnm.", 0, 6), _header("Bk_Wavelengthng", 0, 6))
    assert _rows(monkeypatch, raw, *pair) == [(0, 6, True), (0, 6, True)]


def test_no_record_leaves_a_full_header_alone_and_doubts_a_narrow_one(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    raw = _sheet(1) + _record("A", 0, 0)
    headers = (_header("Bk_A", 0, 3), _header("Bk_B", 2, 32), _header("Bk_C", 0, 32))
    assert _rows(monkeypatch, raw, *headers) == [
        (0, 3, False),  # an end of 0 says nothing: the header stands
        (2, 32, True),
        (0, 32, False),
    ]


def test_a_stream_with_no_window_pages_is_unchanged() -> None:
    headers = [_header("Bk_B", 2, 8)]
    assert opju_window_rows.with_window_rows(_record("B", 0, 10), headers) == headers


def _decode(stored: list[float]):  # type: ignore[no-untyped-def]
    def decode(b: bytes, h: DatasetHeader, budget: object) -> DatasetRecord:
        return DatasetRecord(h, "double", 0, values=np.array(stored[: h.used_rows]))

    return decode


def test_an_unproven_range_keeps_every_stored_value_and_counts_them() -> None:
    h = _header("Bk_B", 2, 4, total=8)
    h = DatasetHeader(**{**h.__dict__, "range_unproven": True})
    got = decode_rows(b"", h, None, _decode([1.0, 2.0, 3.0, 4.0, 5.0, np.nan, np.nan, np.nan]))
    assert got.values is not None
    assert list(got.values) == [1.0, 2.0, 3.0, 4.0, 5.0]
    assert got.extra["outside_saved_range"] == 3


def test_an_unproven_range_with_nothing_outside_it_reads_as_before() -> None:
    h = DatasetHeader("Bk_B", 0, 0, 0, 8, 4, 8, 0, range_unproven=True)
    got = decode_rows(b"", h, None, _decode([1.0, 2.0, 3.0, 4.0] + [np.nan] * 4))
    assert got.values is not None
    assert len(got.values) == 4 and "outside_saved_range" not in got.extra


# ── realdata anchor (Origin 2026b COM) ────────────────────────────────────────


@pytest.mark.realdata
def test_realdata_an_end_row_both_places_agree_on_still_cuts(corpus_dir: Path) -> None:
    """Origin: ``get Book1_B -e`` = 3, the 29 stored cells past it read missing."""
    paths = sorted(corpus_dir.rglob("RepresentationOfNaN.opju"))
    if not paths:
        pytest.skip("RepresentationOfNaN.opju not present")
    b = paths[0].read_bytes()
    h = next(h for h in find_headers(b) if h.name == "Book1_B")
    assert (h.first_row, h.used_rows, h.range_unproven) == (0, 3, False)
    values = decode_record(b, h).values
    assert values is not None and len(values) == 3
