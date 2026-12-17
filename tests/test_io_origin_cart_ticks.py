"""The typed tick table of a layer's ``_cart_object`` leaf (F-1470, ``opju_cart_ticks``)."""

from __future__ import annotations

import struct

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_cart_ticks import leaf_tick_table

FLAGS = bytes.fromhex("800110840108800c010060000504000100001c028005d800210002")


def _leaf(entries: list[tuple[float, str]], tag: int = 0x0A, flags: bytes = FLAGS) -> bytes:
    body = bytes((tag, len(entries)))
    for pos, text in entries:
        raw = text.encode()
        body += b"\x23" + struct.pack("<d", pos) + bytes((len(raw),)) + raw
    return bytes((0x0B, 4, len(flags))) + flags + body + b"\x00\x00\x01"


def test_a_table_leaf_reads_its_positions_and_texts() -> None:
    got = leaf_tick_table(_leaf([(1.0, "000"), (2.0, "1ff"), (3.0, "other")]))
    assert got == [(1.0, "000"), (2.0, "1ff"), (3.0, "other")]
    assert leaf_tick_table(_leaf([(1.0, "a")], tag=0x08)) == [(1.0, "a")]


def test_anything_else_reads_nothing() -> None:
    assert leaf_tick_table(_leaf([])) is None  # an ordinary axis: 0a 00
    assert leaf_tick_table(_leaf([(1.0, "a")], flags=b"\x88\x01\x08" + FLAGS[3:])) is None
    assert leaf_tick_table(_leaf([(1.0, "a"), (2.0, "b")])[:-6]) is None  # cut short
    assert leaf_tick_table(_leaf([(1.0, "a")], tag=0x0C)) is None


_STUN = "stunnerx_CTDHNN-data-code/code/fig2/plot/Fig2.a&b_20250604.opju"


@pytest.mark.realdata
def test_realdata_stun_graph1_and_graph2_name_their_ticks() -> None:
    path = origin_corpus_dir() / "public" / _STUN
    if not has_project(path):
        pytest.skip("corpus absent")
    raw = path.read_bytes()
    prim, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=prim
    )
    names = {f["name"]: f.get("tick_names") for f in figs if f["name"] in ("Graph1", "Graph2")}
    assert names["Graph1"] == {"x": ["000", "1ff", "other"]}
    assert names["Graph2"] == {"x": ["0aa", "155", "other"]}
