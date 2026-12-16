"""A workbook long name for the `@WL` title (F-1308, ``opju_book_long``); the X column row.

Synthetic headers pin the reader; the ``realdata`` anchors are the Degree-of-impact project, where
Origin's ``page.longname$`` of Book124 and Book306 is ``Eyesight`` and Graph124 / Graph125 print it
as their Y title.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.origin_project.opju_book_long import book_long_name
from quantized.io.origin_project.opju_stat_label_apply import _row_text


def _header(short: str, long: str, *, n: int | None = None, tail: bytes = b"Script") -> bytes:
    n = len(long) + 1 if n is None else n
    return (
        b"\x09\x00\x00" + short.encode() + b"\x8f\x0c\x19\x00\x22\x00\x39\x9f"
        + bytes([n]) + long.encode() + b"\x00\x0a\x81\x02\x01\x0b" + tail
    )  # fmt: skip


def test_the_long_name_follows_the_short_one() -> None:
    assert book_long_name(b"xx" + _header("Book124", "Eyesight"), "Book124") == "Eyesight"
    assert book_long_name(_header("Book1", "Raw Data", tail=b"TREE"), "Book1") == "Raw Data"


def test_a_header_that_does_not_read_gives_nothing() -> None:
    assert book_long_name(_header("Book124", "Eyesight", n=3), "Book124") is None  # wrong length
    assert book_long_name(_header("Book124", "Eyesight"), "Book12") is None  # another book
    assert book_long_name(_header("Book124", "Book124"), "Book124") is None  # equals the short name
    two = _header("B1", "One") + _header("B1", "Two")
    assert book_long_name(two, "B1") is None  # a conflict is never guessed
    assert book_long_name(b"", "Book124") is None and book_long_name(b"x", "") is None


def test_the_x_column_has_its_own_long_name_row() -> None:
    meta = {"x_column_name": "A", "x_column_long": "Before", "origin_column_names": ["B"],
            "origin_column_labels": ["After"]}  # fmt: skip
    assert _row_text(meta, "A", "long_name") == "Before"
    assert _row_text({**meta, "x_column_long": "A"}, "A", "long_name") == ""  # no long name
    assert _row_text(meta, "B", "long_name") == "After"


_DEGREE = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


@pytest.mark.realdata
def test_realdata_book_long_names_and_titles(corpus_dir: Path) -> None:
    path = corpus_dir / _DEGREE
    if not path.is_file():
        pytest.skip("Degree of impact not present")
    b = path.read_bytes()
    assert book_long_name(b, "Book124") == "Eyesight"  # COM page.longname$
    assert book_long_name(b, "Book306") == "Eyesight"
    assert book_long_name(b, "Book2") is None
