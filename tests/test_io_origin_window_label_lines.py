"""A window label of several lines: its first is the long name, the rest its comments (F-1533)."""

from __future__ import annotations

import pytest

from quantized.io.origin_project.opj_books import _comment_meta
from quantized.io.origin_project.windows import BookMeta, _book_label, label_lines


def _header(label: bytes) -> bytes:
    raw = bytearray(195)
    raw[0x6F] = 195
    return bytes(raw) + label + b"\x00"


@pytest.mark.parametrize(
    ("label", "want"),
    [
        (b"Run 7", ("Run 7", "")),
        (b"Scan  of 2.00K.txt\r\nScan  of 2.00K", ("Scan of 2.00K.txt", "Scan  of 2.00K")),
        (b"all.csv\npart 1\r\npart 2", ("all.csv", "part 1\npart 2")),
        (b"a\tb", ("a b", "")),
        (b"\r\nonly a comment", ("Book1", "only a comment")),
        (b"", ("Book1", "")),
        (b"bad\x01byte", ("Book1", "")),
    ],
)
def test_opj_label_splits_as_origin_splits_it(label: bytes, want: tuple[str, str]) -> None:
    assert _book_label(_header(label), "Book1") == want


def test_a_label_of_one_line_has_no_comment() -> None:
    assert label_lines("Film") == ("Film", "")


def test_every_sheet_of_the_book_states_the_comment() -> None:
    film = BookMeta("Book1", "Film", comment=r"\\PC\C$\b(1).txt")
    meta = {"Book1": film, "Book2": BookMeta("B", "B")}
    assert _comment_meta("Book1@3", meta) == {"origin_book_comment": r"\\PC\C$\b(1).txt"}
    assert _comment_meta("Book2", meta) == _comment_meta("Gone", meta) == {}
