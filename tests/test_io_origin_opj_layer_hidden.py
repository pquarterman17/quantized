"""A layer Origin hides draws nothing in the import (F-1031).

Bits 0x20 and 0x02 of byte 175 of an ``.opj`` layer block together are ``layer.show`` = 0 (Origin
2026b COM: 4 of 4 flagged layers hidden, 189 of 189 others shown); 0x20 alone is a shown layer.
The ``realdata`` anchor is Tsui ``XRD1`` Graph1, whose layers 1 to 3 are hidden (layer 3 holds no
plot) and whose full-page layer 4 drew colliding tick numbers over the three visible panels.

An ``.opju`` layer record is the same record packed, with the flag at the same place (F-1526).
"""

from __future__ import annotations

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opj_layer_hidden import layer_hidden, opju_layer_hidden
from test_io_origin_opju_layer_record import _encode, _layer


@pytest.mark.parametrize(
    ("byte", "hidden"), [(0x00, False), (0x02, False), (0x82, False), (0xA2, True), (0x20, False)]
)
def test_the_flag_is_two_bits_of_byte_175(byte: int, hidden: bool) -> None:
    block = bytearray(385)
    block[175] = byte
    assert layer_hidden(bytes(block)) is hidden


def test_a_short_block_is_not_hidden() -> None:
    assert layer_hidden(b"\x00" * 100) is False


@pytest.mark.realdata
def test_xrd1_draws_only_its_shown_layers() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD1.opj"))
    if not hits:
        pytest.skip("XRD1 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    assert [(f["name"], f["layer"], len(f["curves"])) for f in payload["figures"]] == [
        ("Graph1", 4, 1),
        ("Graph1", 5, 1),  # a vertical drop-line (stick) plot, drawn as sticks (F-1040)
        ("Graph1", 6, 1),
    ]


def _packed(byte: int, length: int = 200) -> bytes:
    record = bytearray(_layer()).ljust(length, b"\x00")
    record[175] = byte
    return _encode(bytes(record))


@pytest.mark.parametrize(
    ("byte", "hidden"),
    [(0x00, False), (0x02, False), (0x82, False), (0x20, False), (0x22, True), (0xA2, True)],
)
def test_an_opju_record_holds_the_same_flag(byte: int, hidden: bool) -> None:
    assert opju_layer_hidden(_packed(byte), 0) is hidden


def test_an_opju_record_that_does_not_authenticate_hides_nothing() -> None:
    bad = bytearray(_layer()).ljust(200, b"\x00")
    bad[0:4] = b"\x09\x09\x09\x09"
    bad[175] = 0xA2
    assert opju_layer_hidden(_encode(bytes(bad)), 0) is False
    assert opju_layer_hidden(_encode(bytes(_layer())), 0) is False  # too short to hold the byte


@pytest.mark.realdata
def test_a_hidden_layer_of_an_opju_page_is_left_out() -> None:
    """Absorption-D3 Cu4 / Cu5: layer 2 (the experimental curve on a right axis) has ``layer.show``
    = 0 in Origin, whose own picture shows neither its curve nor its axis nor its legend row."""
    hits = sorted(origin_corpus_dir().rglob("Absorption-D3.opju"))
    if not hits:
        pytest.skip("Absorption-D3 not in the corpus")
    layers: dict[str, list[int]] = {}
    for f in extract_figures_opju(hits[0].read_bytes()):
        layers.setdefault(f["name"], []).append(f["layer"])
    assert layers["Cu4"] == [1] and layers["Cu5"] == [1]


@pytest.mark.realdata
def test_a_shown_layer_with_half_of_the_flag_stays() -> None:
    """likelihood_profile Graph4 holds 0x20 without 0x02, and Origin shows it (``layer.show`` 1).
    A hidden layer is not listed at all; this one is, though its 3D scatter is
    left out (F-1537)."""
    hits = sorted(origin_corpus_dir().rglob("likelihood_profile.opju"))
    if not hits:
        pytest.skip("likelihood_profile not in the corpus")
    figs = extract_figures_opju(hits[0].read_bytes())
    assert [f["layer"] for f in figs if f["name"] == "Graph4"] == [1]
