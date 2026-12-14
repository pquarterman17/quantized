"""An ``.opj`` axis whose tick numbers Origin hides is said hidden (F-1066)."""

from __future__ import annotations

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.opj_tick_labels import opj_hidden_label_axes

SIDES = {"x": (2, 4), "y": (8, 10)}


def _records(x: tuple[int, int], y: tuple[int, int], *, side_id: bytes = b"\xf7\xff") -> list:
    """Twelve 519-byte axis records; the side flags of X (records 2, 4) and Y (8, 10) are given."""
    out = [bytearray(519) for _ in range(12)]
    for rec in out:
        rec[6] = 0x0B
    for pair, flags in ((SIDES["x"], x), (SIDES["y"], y)):
        for i, flag in zip(pair, flags, strict=True):
            out[i][15:17] = side_id
            out[i][38] = flag
    return [(519, bytes(r)) for r in out]


def _layer(recs: list) -> list:
    """A layer's blocks: the layer block, an object header, then the records and a curve anchor."""
    anchor = bytearray(519)
    anchor[6] = 0x07
    return [(385, b"\0" * 385), (137, b"\0" * 137), *recs, (519, bytes(anchor))]


def _hidden(recs: list) -> dict:
    blocks = _layer(recs)
    return opj_hidden_label_axes(blocks, 0, len(blocks))


def test_both_sides_zero_hides_the_axis() -> None:
    assert _hidden(_records((0, 0), (0, 0))) == {"tick_labels_hidden": ["x", "y"]}
    assert _hidden(_records((0x40, 0x80), (0, 0))) == {"tick_labels_hidden": ["y"]}
    assert _hidden(_records((0, 0), (0xC0, 0))) == {"tick_labels_hidden": ["x"]}


def test_an_axis_showing_numbers_on_either_side_is_not_claimed() -> None:
    assert _hidden(_records((0x40, 0x40), (0x80, 0))) == {}
    assert _hidden(_records((0, 0x40), (0, 0x40))) == {}


def test_low_label_type_bits_alone_do_not_show_numbers() -> None:
    assert _hidden(_records((0x01, 0x3F), (0x05, 0x00))) == {"tick_labels_hidden": ["x", "y"]}


def test_wrong_record_count_or_side_id_claims_nothing() -> None:
    recs = _records((0, 0), (0, 0))
    assert _hidden(recs[:11]) == {}
    assert _hidden([*recs, recs[0]]) == {}
    assert _hidden(_records((0, 0), (0, 0), side_id=b"\x00\x00")) == {}


@pytest.mark.realdata
def test_xrd1_tick_labels_match_origins_show_labels_read_back() -> None:
    """COM read-back of XRD1 Graph1 (Origin 2026b): ``layer.y.showLabels`` is 0 on every layer;
    ``layer.x.showLabels`` is 0 on layers 1 to 5 and 1 on layer 6 (the export draws 10..80 under
    the last panel only)."""
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD1.opj"))
    if not hits:
        pytest.skip("XRD1 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = {f["layer"]: f.get("tick_labels_hidden") for f in payload["figures"]}
    assert seen[4] == ["x", "y"]
    assert seen[5] == ["x", "y"]
    assert seen[6] == ["y"]
