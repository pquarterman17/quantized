"""The style of a plot group's members (ledger F-540 to F-543; wave 47, ``group-members`` lane).

The synthetic tests build the record shapes. The ``realdata`` ones replay the import against
Origin's own read-back of every group member (``tools/plot_corpus/group_member_oracle.py``:
the layer is ungrouped in memory, and a page counts only when its picture is pixel identical
before and after) and against ``curve_style_oracle``; they skip when either is absent.
"""

from __future__ import annotations

import json
import os
import struct
import sys
from pathlib import Path

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.curve_style_color import (
    SYSTEM_COLOR_LIST,
    apply_increment_colors,
    style_fields,
)

TOOLS = Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"
sys.path.insert(0, str(TOOLS))

import curve_style_compare as ccmp  # noqa: E402

AUTO = 0xFFFFFFF7
PLACEHOLDER = 0x01515151  # the list's first colour, as a head and an old-form member store it
LINE, SCATTER, LINE_SYMBOL = 0xC8, 0xC9, 0xCA
HEAD, MEMBER = 0x20, 0x10


def record(
    *,
    style: int = LINE_SYMBOL,
    kind: int = 1,
    role: int = MEMBER,
    symbol_color: int = AUTO,
    line_color: int = PLACEHOLDER,
    term: int = 0xFF,
    connect: int = 1,
) -> bytes:
    buf = bytearray(519)
    buf[6] = role
    buf[17] = 0 if style == SCATTER else connect
    struct.pack_into("<H", buf, 21, 750)
    buf[23] = kind
    struct.pack_into("<H", buf, 25, 2500 if kind else 0)
    buf[76] = style
    struct.pack_into("<I", buf, 302, AUTO)
    struct.pack_into("<I", buf, 306, symbol_color)
    buf[310] = term
    struct.pack_into("<I", buf, 362, line_color)
    return bytes(buf)


def layer_colours(records: list[bytes]) -> list[str | None]:
    curves = [dict(style_fields(r)) for r in records]
    apply_increment_colors(curves, list(records))
    return [c.get("color") for c in curves]


# --------------------------- a symbol drawn in the line's list colour (F-541)


@pytest.mark.parametrize("symbol_color", [AUTO, 0])
def test_a_symbol_with_no_own_colour_takes_its_group_list_colour(symbol_color: int) -> None:
    """The group list's colour, by the plot's place in the group: the head the first."""
    recs = [
        record(role=HEAD, symbol_color=symbol_color),
        record(role=0x19, symbol_color=symbol_color),
        record(role=0x19, symbol_color=symbol_color),
    ]
    assert layer_colours(recs) == list(SYSTEM_COLOR_LIST[:3])


def test_a_zero_symbol_on_a_placeholder_line_has_a_black_edge() -> None:
    """``RPRA`` Graph1 ``E``: the line is the list's first colour and the symbol edge reads back
    ``#000000``; an ``auto`` symbol colour states no edge."""
    zero = style_fields(record(role=HEAD, symbol_color=0))
    assert zero["markerEdge"] == "#000000"
    assert "markerEdge" not in style_fields(record(role=HEAD, symbol_color=AUTO))


def test_a_scatter_with_an_automatic_symbol_colour_follows_its_stored_line_colour() -> None:
    """The line colour field stores the list's first colour as a plain grey, which an automatic
    symbol colour follows, in ``.opju`` as in ``.opj`` (whose record is stored plain and always
    read it so): ``#515151`` (F-580). It was lost for ``.opju`` only, to the packing's misread."""
    assert layer_colours([record(style=SCATTER, role=HEAD)]) == [SYSTEM_COLOR_LIST[0]]


def test_a_symbol_with_its_own_explicit_colour_keeps_it() -> None:
    explicit = record(role=HEAD, symbol_color=0x01DF6F1A)
    out = style_fields(explicit)
    # the line is the list's first colour as stored, the symbols are drawn in their own (F-434)
    assert out["color"] == SYSTEM_COLOR_LIST[0] and out["markerEdge"] == "#1A6FDF"


def test_a_black_zero_symbol_beside_an_explicit_line_stays_black_on_a_scatter() -> None:
    """Only a placeholder line makes the zero index mean "unset"."""
    out = style_fields(record(style=SCATTER, role=HEAD, symbol_color=0, line_color=0x01DF6F1A))
    assert out["color"] == "#000000"


def test_a_member_form_0x10_reads_as_stored_not_by_its_place() -> None:
    """``RPRA`` Graph2 and ``WB_updated26October2023`` Graph2: a member of the newer form stores
    its own colour, and one that stores the first colour is drawn in it at any place (the group
    steps the colour inside a subgroup of two, or not at all). Only the ``0x19`` form of the
    specimens stores the head's colour and walks the list at draw time (F-580)."""
    recs = [record(role=HEAD), record(role=MEMBER), record(role=MEMBER)]
    assert layer_colours(recs) == [SYSTEM_COLOR_LIST[0]] * 3


def test_a_0x19_member_that_stores_its_own_colour_keeps_it() -> None:
    """``style_mixed``: members 3 and 4 of the group are set by hand and read as stored."""
    recs = [
        record(role=HEAD),
        record(role=0x19),
        record(role=0x19, line_color=0x01DF6F1A, symbol_color=0x01DF6F1A),
        record(role=0x19),
    ]
    assert layer_colours(recs) == [
        SYSTEM_COLOR_LIST[0], SYSTEM_COLOR_LIST[1], "#1A6FDF", SYSTEM_COLOR_LIST[3],
    ]  # fmt: skip


def test_a_0x19_member_past_the_verified_list_is_unresolved_and_without_a_head_too() -> None:
    members = [record(role=0x19)] * 3
    assert layer_colours(members) == [None, None, None]  # no head: its place is unknown
    big = [record(role=HEAD)] + [record(role=0x19)] * 13
    assert layer_colours(big)[:12] == list(SYSTEM_COLOR_LIST)
    assert layer_colours(big)[12:] == [None, None]


# ----------------- a restyled line + symbol record, a restyled line (F-542, F-543)


def test_a_line_symbol_plot_without_a_line_is_its_symbols_in_their_own_colour() -> None:
    """``cleaned_data`` Graph10 and Graph11: line connect 0 (no line), symbol colour the index 0
    (black), line colour #EF0000. Origin's picture shows a thick black curve, not a red one."""
    rec = record(role=0, symbol_color=0, line_color=0x010000EF, term=0x28, connect=0)
    out = style_fields(rec)
    assert out["style"] == "scatter" and out["color"] == "#000000"
    assert "markerEdge" not in out and "lineStyle" not in out
    joined = style_fields(record(role=0, symbol_color=0, line_color=0x010000EF, connect=1))
    assert joined["style"] == "line_symbol"


@pytest.mark.parametrize("connect", [1, 7, 8, 9, 10, 13])
def test_every_other_connect_keeps_the_line(connect: int) -> None:
    assert style_fields(record(symbol_color=2, connect=connect))["style"] == "line_symbol"


def test_symbols_alone_on_a_placeholder_line_are_black_when_the_record_says_black() -> None:
    rec = record(role=HEAD, symbol_color=0, connect=0)
    assert layer_colours([rec]) == ["#000000"]


def test_a_solid_symbol_is_filled_with_its_own_colour() -> None:
    """``RunTime_TEP`` Graph1 ``G``: a blue line with triangles that are green all over. An open
    symbol has no fill, and a fill colour of its own (offset 302) is not read as the symbol's."""
    rec = record(role=0, symbol_color=2, line_color=0x01DF6F1A)
    out = style_fields(rec)
    assert out["color"] == "#1A6FDF"
    assert out["markerEdge"] == out["markerFillColor"] == "#00FF00"
    own_fill = bytearray(rec)
    struct.pack_into("<I", own_fill, 302, 0x01E87D46)
    assert "markerFillColor" not in style_fields(bytes(own_fill))
    black = style_fields(record(role=HEAD, symbol_color=0))
    assert black["markerEdge"] == black["markerFillColor"] == "#000000"


@pytest.mark.parametrize("index", [0, 1, 7, 23])
def test_a_restyled_line_record_reads_its_palette_colour(index: int) -> None:
    """``2020_cupcts`` Graph3: 64 restyled line members whose line colour is the index and whose
    read-back is the index plus one."""
    rec = record(style=LINE, kind=0, role=MEMBER, symbol_color=AUTO, line_color=index, term=0x28)
    rgb = style_fields(rec)["color"]
    from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE

    assert rgb == ORIGIN_PALETTE[index]


def test_a_restyled_line_record_with_an_explicit_fill_stays_unread() -> None:
    rec = bytearray(record(style=LINE, kind=0, line_color=3, term=0x28))
    struct.pack_into("<I", rec, 302, 0x01E87D46)
    assert "color" not in style_fields(bytes(rec))


@pytest.mark.parametrize("line", [0, 0x010000EF])
def test_a_restyled_scatter_with_the_zero_symbol_colour_is_black(line: int) -> None:
    """Hc2 data Graph27 to Graph40 (line colour 0) and ``cleaned_data`` Graph6 and Graph9 ``B``
    (another line colour): black by their saved pictures and by the format tree (edge 0)."""
    rec = record(style=SCATTER, kind=2, role=0, symbol_color=0, line_color=line, term=0x28)
    out = style_fields(rec)
    assert out["color"] == "#000000" and out["symbol"] == "circle" and out["symbolSize"] == 5.0


# ------------------------------------------------------------------ realdata


def _members_file() -> Path | None:
    base = os.environ.get("QZ_ORIGIN_SPECIMENS_W47")
    root = Path(base) if base else Path.home() / "origin_specimens_w47"
    path = root / "group_member_oracle" / "group_members.json"
    return path if root.is_dir() and path.is_file() else None


def _style_file() -> Path | None:
    base = os.environ.get("QZ_ORIGIN_SPECIMENS_W35")
    root = Path(base) if base else Path.home() / "origin_specimens_w35"
    path = root / "curve_style_oracle" / "curve_style.json"
    return path if root.is_dir() and path.is_file() else None


@pytest.mark.realdata
def test_realdata_no_group_member_colour_dash_or_size_differs_from_its_read_back() -> None:
    """Every member on a page whose picture ungrouping did not change: the decoded colour, dash,
    line width and symbol size equal the member's own read-back, none differs. The symbol SHAPE of
    the generated ``symbol_kinds`` specimen (every member drawn square although its record says
    otherwise: the group's shape increment is off) is the known difference, not asserted."""
    members, styles, corpus = _members_file(), _style_file(), origin_corpus_dir()
    if members is None or styles is None or corpus is None:
        pytest.skip("member oracle, curve_style oracle or Origin corpus absent")
    mdata = json.loads(members.read_text(encoding="utf-8"))
    data = json.loads(styles.read_text(encoding="utf-8"))
    ccmp.overlay_members(data, mdata)
    different: list[str] = []
    judged = 0
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok" or rel not in mdata:
            continue
        if not (corpus / rel).is_file() or not mdata[rel].get("pages"):
            continue
        counts, _cases, _ = ccmp.compare_file(row, ccmp.decode_file(corpus / rel))
        judged += counts[("color", "equal")]
        for field in ("color", "dash", "line_width", "symbol_size"):
            if counts[(field, "different")]:
                different.append(f"{rel}: {field} x{counts[(field, 'different')]}")
    assert judged, "no member colour was judged"
    assert not different, different


@pytest.mark.realdata
def test_realdata_the_515_byte_records_give_every_member_a_style() -> None:
    """``reaction kinetics 500mM`` Graph2: seven curves whose records are the 515-byte form (all
    dashed in Origin's picture); each decodes a colour and a dash that equal its read-back."""
    members, styles, corpus = _members_file(), _style_file(), origin_corpus_dir()
    if members is None or styles is None or corpus is None:
        pytest.skip("member oracle, curve_style oracle or Origin corpus absent")
    data = json.loads(styles.read_text(encoding="utf-8"))
    rel = next((k for k in data if k.endswith("reaction kinetics 500mM.opju")), None)
    if rel is None or not (corpus / rel).is_file():
        pytest.skip("reaction kinetics 500mM absent")
    ccmp.overlay_members(data, json.loads(members.read_text(encoding="utf-8")))
    row = {**data[rel], "pages": [p for p in data[rel]["pages"] if p["name"] == "Graph2"]}
    counts, cases, _ = ccmp.compare_file(row, ccmp.decode_file(corpus / rel))
    assert len(cases) == 7
    assert counts[("dash", "equal")] == 7 and counts[("color", "equal")] == 7
