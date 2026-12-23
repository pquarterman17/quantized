"""A ``.opju`` sheet header names its own ``Book@N`` and tab (``sheet_names``, ledger F-1523).

The headers here are built from the general shape (run-length literal tokens,
``Pd`` at 5, ``N - 1`` at 98, the name before the first storage block), so they
need no corpus.
"""

from __future__ import annotations

import pytest

from quantized.io.origin_project import sheet_names
from quantized.io.origin_project.opj_books import _book_long_name
from quantized.io.origin_project.windows import BookMeta

_MARK = b"\x82\x02\x50\x64"  # five zeros, "Pd"


def _literals(data: bytes) -> bytes:
    return b"".join(
        bytes([len(data[i : i + 127])]) + data[i : i + 127] for i in range(0, len(data), 127)
    )


def _header(
    n: int,
    name: str,
    *,
    name_at: int = 206,
    end: bytes = b"\n\x00",
    block: bytes = b"\x10\x01\x09_SEPD",
) -> bytes:
    """A sheet header's token stream: the mark, then the rest as literals."""
    body = bytearray(name_at - 7)  # expanded offsets 7 .. name_at
    body[98 - 7 : 102 - 7] = (n - 1).to_bytes(4, "little")
    body += name.encode() + end + block + b"\x04\x00\x00"
    return _MARK + _literals(bytes(body))


@pytest.mark.parametrize("name_at", [182, 206, 289])  # the offset differs between versions
def test_a_header_gives_its_number_and_name(name_at: int) -> None:
    assert sheet_names.sheet_header(_header(3, "Cooling run", name_at=name_at), 0) == (
        3,
        "Cooling run",
    )


@pytest.mark.parametrize(
    "end,block",
    [
        (b"\x00", b"\x10\x01\x09_SEPD"),  # no newline
        (b"\n\x00", b"\x92\x4c\x01\x09_SEPD"),  # a long block: two-byte length
        (b"\x00", b"\x38\x01\x15__IMPCNGS1"),  # an imported sheet
        (b"\x00", b"\x40\x01\x0fXFTHEE_PLOTVM"),
    ],
)
def test_the_name_ends_at_the_first_storage_block(end: bytes, block: bytes) -> None:
    assert sheet_names.sheet_header(_header(1, "Alpha", end=end, block=block), 0) == (1, "Alpha")


def test_bytes_that_are_not_a_header_give_nothing() -> None:
    assert sheet_names.sheet_header(_header(1, "Alpha", block=b""), 0) is None
    assert sheet_names.sheet_header(_MARK + _literals(bytes(60)), 0) is None


def test_names_are_keyed_by_the_headers_own_number_not_their_order(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # a reordered book: the sheet created second stands first
    raw = _header(2, "Beta") + _header(1, "Alpha") + _header(7, "Seventh")
    monkeypatch.setattr(sheet_names, "opju_pages", lambda b: [(0, "Book1")])
    meta = {"Book1": BookMeta("Book1", "Film")}
    sheet_names.add_opju_sheet_names(meta, raw)
    assert meta["Book1"].sheet_names == {"Book1": "Alpha", "Book1@2": "Beta", "Book1@7": "Seventh"}
    assert _book_long_name("Book1@7", meta) == "Film (Seventh)"
    assert _book_long_name("Book1@3", meta) == "Film (sheet 3)"  # unproven stays numbered
    assert _book_long_name("Book1", meta) == "Film"


def test_two_headers_claiming_one_number_name_neither(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sheet_names, "opju_pages", lambda b: [(0, "Book1")])
    meta = {"Book1": BookMeta("Book1", "Film")}
    sheet_names.add_opju_sheet_names(meta, _header(2, "Beta") + _header(2, "Other"))
    assert meta["Book1"].sheet_names == {}
