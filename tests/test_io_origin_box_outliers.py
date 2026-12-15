"""A box plot's outlier symbol (F-925): shape, size, edge, fill and the AutoSymbol flag, read from
the plot's own packed run.

Synthetic: plot runs built byte by byte from the layout the specimens ``box_outliers/*`` proved.
The 62-byte records below are the ones Origin saved for those specimens (``auto_off``,
``all_set``, ``own_fill_0_fill_red``, ``own_symstyle_1``), copied from the unpacked run. Realdata
(skipped without the local corpus): the census of every box layer.
"""

from __future__ import annotations

import struct
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import opju_box_look as bl
from quantized.io.origin_project import opju_box_outliers as ob

AUTO, OWN = 0x303C, 0x3038


def _record(
    shape: int = 2,
    fill: int = 1,
    size: int = 0,
    edge: int = 0xFFFFFFF7,
    fill_colour: int = 0xFFFFFFF7,
    **poke: int,
) -> bytes:
    r = bytearray(ob._DEFAULT)
    r[2], r[3] = shape, fill
    struct.pack_into("<H", r, 4, size)
    struct.pack_into("<I", r, 6, edge)
    struct.pack_into("<I", r, 10, fill_colour)
    for at, v in poke.items():  # ``b42=33``: a byte outside the proven fields
        r[int(at[1:])] = v
    return bytes(r)


def _run(flags: int, record: bytes) -> bytes:
    """``0a <clen> <literal tokens>``: the expansion holds chunks 3D, 46, 51 and the 0x75 chunk
    with the flags at +44 and the record at +54."""
    e = bytearray(b"\x00" * 400)
    for at, kind in ((10, 0x3D), (60, 0x46), (110, 0x51), (180, 0x75)):
        e[at : at + 4] = bytes((kind, 0x11, 0x11, 0x11))
    struct.pack_into("<H", e, 180 + 44, flags)
    e[180 + 54 : 180 + 54 + len(record)] = record
    toks = b"".join(bytes((len(e[i : i + 100]),)) + e[i : i + 100] for i in range(0, len(e), 100))
    n = len(toks)
    return b"\x0a" + bytes(((n & 0x7F) | 0x80, n >> 7)) + toks


def test_the_automatic_default_is_no_symbol_and_the_default_record_reads_as_a_circle() -> None:
    assert ob.record_symbol(AUTO, _record()) is None  # AutoSymbol 1: Origin's own diamond
    assert ob.record_symbol(OWN, _record()) == {"shape": "circle", "solid": False}


def test_specimen_records_read_back_what_origin_was_asked() -> None:
    # all_set: triangle, 12 pt, edge red (220,30,30), fill blue (30,60,220)
    got = ob.record_symbol(OWN, _record(3, 1, 6000, 0x011E1EDC, 0x01DC3C1E))
    assert got == {
        "shape": "triangle",
        "solid": False,
        "size": 12.0,
        "edge": "#DC1E1E",
        "fill": "#1E3CDC",
    }
    assert ob.record_symbol(OWN, _record(18))["shape"] == "fivestar"  # tree 9 is stored 18
    assert ob.record_symbol(OWN, _record(1, size=4000))["size"] == 8.0
    # Fill 0 = solid in the edge colour, whatever the fill colour says (own_fill_0_fill_red)
    assert ob.record_symbol(OWN, _record(2, 0, 0, fill_colour=0x011E1EDC))["solid"] is True
    # a palette index (0-based), as the specimens edge_idx2 / fill_idx3
    assert ob.record_symbol(OWN, _record(edge=2, fill_colour=3)) == {
        "shape": "circle",
        "solid": False,
        "edge": "#00FF00",
        "fill": "#0000FF",
    }


def test_anything_not_proven_reads_nothing() -> None:
    assert ob.record_symbol(OWN, _record(b42=33)) is None  # a text symbol (own_symstyle_1)
    # byte 30 is the extreme node's transparency (F-1160): it no longer makes the record unread;
    # ``opju_box_alpha`` reads it (and blocks both marks where it cannot be proven)
    assert ob.record_symbol(OWN, _record(b30=1)) is not None
    assert ob.record_symbol(OWN, _record(b17=0, b59=3)) is not None  # an older build's bytes
    assert ob.record_symbol(OWN, _record(0)) is None  # no such shape
    assert ob.record_symbol(OWN, _record(fill=2)) is None
    assert ob.record_symbol(OWN, _record(size=40000)) is None  # 80 pt
    assert ob.record_symbol(OWN, _record(edge=0x7F000001)) is None  # neither colour form
    assert ob.record_symbol(0x1234, _record()) is None  # unknown flags
    assert ob.record_symbol(OWN, _record()[:40]) is None


def test_a_plots_run_gives_its_flags_and_record() -> None:
    region = b"junk" + _run(OWN, _record(3)) + b"mid" + _run(AUTO, _record())
    got = ob.plot_outlier_records(region)
    assert [g[0] for g in got if g] == [OWN, AUTO]
    assert ob.outlier_symbol(got) == {"shape": "triangle", "solid": False}


def test_the_group_head_states_the_symbol_and_a_member_that_differs_blocks_it() -> None:
    head = (OWN, _record(3, 0))
    member_default = (AUTO, _record())  # a member states the default: Origin draws the head's
    assert ob.outlier_symbol([head, member_default]) == {"shape": "triangle", "solid": True}
    other = (OWN, _record(5, 1))
    assert ob.outlier_symbol([head, other]) is None
    assert ob.outlier_symbol([head, None]) is None
    assert ob.outlier_symbol([]) is None
    assert ob.outlier_symbol([member_default, head]) is None  # the head is automatic


def _mark(sym: dict[str, Any] | None, monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: [(OWN, b"x")] * 2)
    monkeypatch.setattr(bl, "outlier_symbol", lambda _r: sym)
    monkeypatch.setattr(bl, "extreme_symbol", lambda _r, _s: (True, None))
    monkeypatch.setattr(bl, "box_alphas", lambda _r: (None, None, True))  # opaque (F-1160)
    monkeypatch.setattr(bl, "default_alpha", lambda _r: True)
    return bl._outlier_mark(b"", (0, 0), "#336699", 2)


def test_the_looks_mark_follows_the_border_and_draws_open_as_white(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert _mark(None, monkeypatch) == {}  # automatic: the app's dot stands
    open_ = {"shape": "circle", "solid": False}
    assert _mark(open_, monkeypatch) == {"shape": "circle", "edge": "#336699", "fill": "#FFFFFF"}
    solid = {"shape": "square", "solid": True, "size": 8.0, "edge": "#DC1E1E"}
    assert _mark(solid, monkeypatch) == {
        "shape": "square",
        "edge": "#DC1E1E",
        "fill": "#DC1E1E",
        "size": 8.0,
    }
    filled = {"shape": "circle", "solid": False, "fill": "#1E3CDC"}
    assert _mark(filled, monkeypatch)["fill"] == "#1E3CDC"


def test_a_record_count_other_than_the_plot_count_reads_nothing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: [(OWN, b"x")])
    monkeypatch.setattr(bl, "outlier_symbol", lambda _r: {"shape": "circle", "solid": False})
    assert bl._outlier_mark(b"", (0, 0), "#000000", 2) == {}


@pytest.mark.realdata
def test_every_box_layer_of_the_corpus_is_automatic_or_reads_what_its_record_states() -> None:
    root = origin_corpus_dir()
    if not root.is_dir():
        pytest.skip("no Origin corpus")
    seen = 0
    for path in sorted(root.rglob("*.opju"))[:40]:
        b = path.read_bytes()
        for pair in ob.plot_outlier_records(b):
            if pair is None:
                continue
            seen += 1
            sym = ob.record_symbol(*pair)
            assert sym is None or sym["shape"]  # never a half-read symbol
    assert seen


# ---- Origin's AUTOMATIC outlier symbol: a filled diamond in the border's colour (F-935) ----


def test_the_automatic_symbol_is_a_five_point_diamond_in_the_borders_colour() -> None:
    got = ob.automatic_symbol([(AUTO, _record())] * 3)
    assert got == {"shape": "diamond", "solid": True, "size": 5.0}  # 30 px against 72 px for 12 pt
    # the shape and fill fields are ignored by Origin here (auto_on_shape_3, auto_on_fill_red)
    assert ob.automatic_symbol([(AUTO, _record(3, 0, 0, fill_colour=0x011E1EDC))]) == got


def test_an_explicit_size_or_edge_applies_under_the_automatic_flag() -> None:
    assert ob.automatic_symbol([(AUTO, _record(size=6000))])["size"] == 12.0  # auto_on_size_12
    got = ob.automatic_symbol([(AUTO, _record(edge=0x011E1EDC))])  # auto_on_edge_red
    assert got is not None and got["edge"] == "#DC1E1E"


def test_the_automatic_symbol_fails_closed() -> None:
    assert ob.automatic_symbol([]) is None
    assert ob.automatic_symbol([(OWN, _record())]) is None  # an own symbol: record_symbol's
    assert ob.automatic_symbol([(AUTO, _record()), None]) is None
    assert ob.automatic_symbol([(AUTO, _record(b42=33))]) is None  # a text symbol: unproven
    assert ob.automatic_symbol([(AUTO, _record(size=40000))]) is None  # 80 pt
    assert ob.automatic_symbol([(AUTO, _record(edge=0x7F000001))]) is None
    assert ob.automatic_symbol([(AUTO, _record()), (OWN, _record())]) is None  # one not automatic
    # a member that states a size of its own which is not the head's
    assert ob.automatic_symbol([(AUTO, _record(size=6000)), (AUTO, _record(size=4000))]) is None
    # a member stating the default is drawn as the head (all_set)
    assert ob.automatic_symbol([(AUTO, _record(size=6000)), (AUTO, _record())])["size"] == 12.0
    # the extreme-outlier bytes do not matter to the ordinary outlier (FedPB differs in 9)
    assert ob.automatic_symbol([(AUTO, _record(b39=2, b47=18, b30=1))]) is not None


def test_the_looks_mark_of_an_automatic_symbol_is_a_filled_diamond_in_the_border(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: [(AUTO, _record())] * 2)
    assert bl._outlier_mark(b"", (0, 0), "#DC1E1E", 2) == {
        "shape": "diamond",
        "edge": "#DC1E1E",
        "fill": "#DC1E1E",
        "size": 5.0,
    }
    # an own symbol still wins over the automatic reading
    monkeypatch.setattr(bl, "plot_outlier_records", lambda _b: [(OWN, _record(3))] * 2)
    assert bl._outlier_mark(b"", (0, 0), "#DC1E1E", 2)["shape"] == "triangle"
