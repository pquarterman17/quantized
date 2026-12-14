"""A layer Origin hides draws nothing in the import (F-1031).

Bit 0x20 of byte 175 of an ``.opj`` layer block is ``layer.show`` = 0 (Origin 2026b COM: 4 of 4
flagged layers hidden, 189 of 189 others shown). The ``realdata`` anchor is Tsui ``XRD1``
Graph1, whose layers 1 to 3 are hidden (layer 3 holds no plot) and whose full-page layer 4 drew
colliding tick numbers over the three visible panels.
"""

from __future__ import annotations

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.opj_layer_hidden import layer_hidden


@pytest.mark.parametrize(
    ("byte", "hidden"), [(0x00, False), (0x02, False), (0x82, False), (0xA2, True), (0x20, True)]
)
def test_the_flag_is_bit_0x20_of_byte_175(byte: int, hidden: bool) -> None:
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
