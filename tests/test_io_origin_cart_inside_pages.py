"""``_cart_object`` bytes read from inside a page's own LZ4 block are not an object (F-1015).

A fit page's ``_cart_object`` sits inside the page's LZ4 attachment. Read from the STORED bytes,
the inner frame is interleaved with the outer stream's tokens and offsets: the inner block still
expands to its stated size, but its last bytes are the outer stream's, so the tree does not end
where the bytes end (the "179 objects ending in four unread bytes" of F-970). Read from the file
with its attachments spliced in (``unpack_objects``) every object parses.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.origin_project.opju_lz4_objects import object_blocks, unpack_objects
from quantized.io.origin_project.opju_right_axis_range import cart_objects, parse_cart
from quantized.routes.parsers import _import_with_books
from test_io_origin_right_axis_range import _range_leaf, _tree

_MINIS = "origin/public/MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju"
_HC2 = "origin/Hc2 data.opju"


def test_an_object_whose_last_bytes_are_another_streams_is_refused_not_misread() -> None:
    """NEG: the corrupted tail of the corpus (``... 9e 02 f0 0e 0a``) never reads as a tree."""
    d = _tree(_range_leaf(0.2, 0.7, 0.2))
    assert parse_cart(d) is not None
    for tail in (b"\xf0\x0e\x0a", b"\x00\xf4\x2d", b"\x02\xf0\x0e"):
        assert parse_cart(d[: -len(tail)] + tail) is None


@pytest.mark.realdata
def test_realdata_the_unread_tails_are_the_outer_stream_not_a_field(corpus_dir: Path) -> None:
    raw = (corpus_dir / _MINIS).read_bytes()
    if not list(object_blocks(raw)):
        pytest.skip("no attachment in this file")
    stored = cart_objects(raw)
    spliced = cart_objects(unpack_objects(raw))
    assert sum(1 for d in stored if parse_cart(d) is None) > 0  # the shape F-970 counted
    assert len(spliced) > len(stored)
    assert all(parse_cart(d) is not None for d in spliced)  # 0 refused once unpacked


@pytest.mark.realdata
def test_realdata_every_hc2_fit_page_opens_with_its_two_curves(corpus_dir: Path) -> None:
    """The booked "14 Hc2 FitLine pages that do not open" are open since F-994: 49 of 49 pages,
    each with the data curve and the fit curve and no omission."""
    p = corpus_dir / _HC2
    if not p.is_file():
        pytest.skip("Hc2 data not present")
    payload, _books = _import_with_books(p)
    fits = [f for f in payload["figures"] if f["name"].startswith("FitLine")]
    assert len(fits) == 49
    assert all(len(f["curves"]) == 2 and not f.get("curve_sheet_omitted") for f in fits)
