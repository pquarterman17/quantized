"""The factor Origin draws a layer's symbols and lines at (``layer.factor``, F-1540)."""

from __future__ import annotations

import struct
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.element_scale import (
    SCALE_RECORD,
    apply_element_scale,
    element_scale,
    opj_element_scale,
)


def _layer(factor: float, fixed: bool = False) -> bytes:
    b = bytearray(SCALE_RECORD)
    struct.pack_into("<d", b, 139, factor)
    b[2] = 0x40 if fixed else 0xBF
    return bytes(b)


def test_a_fixed_factor_and_an_automatic_one_below_1_are_read() -> None:
    assert element_scale(_layer(0.5)) == {"element_scale": 0.5}
    assert element_scale(_layer(0.5, fixed=True)) == {"element_scale": 0.5}
    assert element_scale(_layer(1.5, fixed=True)) == {"element_scale": 1.5}


def test_a_factor_origin_computes_anew_or_no_factor_says_nothing() -> None:
    assert element_scale(_layer(1.1)) == {}  # automatic: reads back 1.0 when the file is opened
    assert element_scale(_layer(1.0, fixed=True)) == {}
    for bad in (0.0, -1.0, 1e9, float("nan"), float("inf")):
        assert element_scale(_layer(bad, fixed=True)) == {}
    assert element_scale(None) == {} and element_scale(b"\0" * 120) == {}


def test_an_opj_layer_of_a_quarter_of_the_page_claims_a_fixed_factor_only() -> None:
    page, small, wide = (100, 100), (0, 0, 40, 40), (0, 0, 60, 60)
    assert opj_element_scale(_layer(0.5), small, page) == {"element_scale": 0.5}
    assert opj_element_scale(_layer(0.5), wide, page) == {}
    assert opj_element_scale(_layer(0.5), None, page) == {}
    assert opj_element_scale(_layer(0.5, fixed=True), wide, page) == {"element_scale": 0.5}


def test_the_sizes_of_the_curves_are_the_drawn_ones() -> None:
    curve: dict[str, Any] = {"x": "A", "y": "B", "symbolSize": 8, "lineWidth": 2.0, "barAlpha": 1}
    plain = {"curves": [curve]}
    got = apply_element_scale([{"curves": [curve], "element_scale": 0.5}, plain])
    assert got[0]["curves"] == [{**curve, "symbolSize": 4.0, "lineWidth": 1.0}]
    assert got[1] is plain
    assert curve["symbolSize"] == 8  # the input is not changed


@pytest.mark.realdata
def test_realdata_the_panels_of_a_page_are_drawn_at_their_factor() -> None:
    """COM ``layer.factor``: 0.37 on all eight panels of PNR Graph11 (0.39
    in the file, saved by an older Origin): a symbol of 8 pt is drawn about 3 pt wide."""
    from quantized.routes.parsers import _import_with_books

    path = origin_corpus_dir() / "PNR.opj"
    if not path.is_file():
        pytest.skip("PNR.opj not in the corpus")
    figs = [f for f in _import_with_books(path)[0]["figures"] if f["name"] == "Graph11"]
    assert len(figs) == 8
    for f in figs:
        assert f["element_scale"] == pytest.approx(0.37, abs=0.03)
        size = [c["symbolSize"] for c in f["curves"] if c["style"] == "scatter"]
        assert size == [pytest.approx(8 * f["element_scale"], abs=1e-3)]
