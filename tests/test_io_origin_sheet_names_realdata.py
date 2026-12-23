"""Sheet names of a public project, as Origin reads them (``wks.name$``)."""

from __future__ import annotations

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import read_origin_books

pytestmark = pytest.mark.realdata

_CUPCTS = (
    next((origin_corpus_dir() / "public").rglob("2020_cupcts.opju"), None)
    if (origin_corpus_dir() / "public").is_dir()
    else None
)


@pytest.mark.skipif(_CUPCTS is None or not has_project(_CUPCTS), reason="public file not available")
def test_a_second_sheet_is_titled_with_origins_name() -> None:
    books = {d.metadata["origin_book"]: d.metadata for d in read_origin_books(_CUPCTS)}  # type: ignore[arg-type]
    assert books["IV"]["origin_sheet_name"] == "sweeps"
    assert books["IV@2"]["origin_sheet_name"] == "max and min"
    assert books["IV@2"]["origin_book_long"].endswith("(max and min)")
