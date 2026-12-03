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
    opju_style_record,
    style_fields,
)

TOOLS = Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"
sys.path.insert(0, str(TOOLS))

import curve_style_compare as ccmp  # noqa: E402

AUTO = 0xFFFFFFF7
PLACEHOLDER = 0x81010151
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
) -> bytes:
    buf = bytearray(519)
    buf[6] = role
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


# ------------------------------------------------- the 515-byte record (F-540)


def _stream(reached: int, tail: bytes) -> bytes:
    """A sparse stream that reaches offset ``reached`` (a literal at 23 sets a symbol kind) and is
    followed by ``tail``."""
    head = bytes([0x80, 0x03, 0x07, 0x00, 0x21])  # id u16 at 4, role byte at 6
    kind = bytes([0x8D, 0x01, 0x02])  # skip 16, kind 2 at 23
    pos = 24  # after the kind byte (the id chunk ends at 7, the kind skips 16 and writes one)
    body = head + kind
    pad = reached - pos
    while pad > 0:
        step = min(pad, 0x3F + 3)
        assert step >= 3
        body += bytes([0x80 + step - 3, 0x00])
        pad -= step
    return body + tail


BODY = bytes([0x01, 0x58, 0x80, 0x09])


def test_a_515_byte_record_is_read_like_the_519_byte_one() -> None:
    rec = opju_style_record(_stream(515, bytes([0xED, 0x02]) + BODY), 0)
    assert rec is not None and len(rec) == 519
    assert rec[23] == 2 and rec[6] == 0x21
    assert rec[515:] == bytes(4)  # the four bytes the older build does not write stay zero
    full = opju_style_record(_stream(519, bytes([0xAD, 0x07]) + BODY), 0)
    assert full is not None and full[:515] == rec[:515]


@pytest.mark.parametrize("tail", [bytes([0xED, 0x02, 0x00, 0x58]), bytes([0xED]), b""])
def test_a_stream_that_stops_at_515_without_the_body_tail_is_refused(tail: bytes) -> None:
    assert opju_style_record(_stream(515, tail), 0) is None


def test_a_stream_that_stops_elsewhere_is_refused() -> None:
    for reached in (400, 514, 516):
        assert opju_style_record(_stream(reached, bytes([0xED, 0x02]) + BODY), 0) is None


# --------------------------- a symbol drawn in the line's list colour (F-541)


@pytest.mark.parametrize("symbol_color", [AUTO, 0])
def test_a_symbol_with_no_own_colour_takes_its_placeholder_line_colour(symbol_color: int) -> None:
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


def test_a_scatter_with_an_automatic_symbol_colour_is_not_given_the_list_colour() -> None:
    """Origin draws a scatter's automatic symbols dark and reads back "auto"; no read-back says
    the list's colour, so the rule is for line + symbol plots only."""
    assert layer_colours([record(style=SCATTER, role=HEAD)]) == [None]


def test_a_symbol_with_its_own_explicit_colour_keeps_it() -> None:
    explicit = record(role=HEAD, symbol_color=0x01DF6F1A)
    assert layer_colours([explicit]) == ["#1A6FDF"]


def test_a_black_zero_symbol_beside_an_explicit_line_stays_black_on_a_scatter() -> None:
    """Only a placeholder line makes the zero index mean "unset"."""
    out = style_fields(record(style=SCATTER, role=HEAD, symbol_color=0, line_color=0x01DF6F1A))
    assert out["color"] == "#000000"


def test_a_head_with_the_0x83_placeholder_takes_the_first_list_colour() -> None:
    """``F-544``: 7 of 7 heads and standalone plots with ``0x83010151`` read back the list's first
    colour; no member of that form was read back, so a member stays unresolved."""
    head = record(style=LINE, kind=0, role=HEAD, line_color=0x83010151)
    standalone = record(style=LINE, kind=0, role=0x00, line_color=0x83010151)
    member = record(style=LINE, kind=0, role=0x19, line_color=0x83010151)
    assert layer_colours([head, member]) == [SYSTEM_COLOR_LIST[0], None]
    assert layer_colours([standalone]) == [SYSTEM_COLOR_LIST[0]]


def test_a_member_form_0x10_is_not_resolved_by_its_place() -> None:
    """``RPRA`` Graph2: the member in third place reads back the FIRST colour (its group steps the
    colour inside a subgroup of two): the group record, not the count, says it, so it is left."""
    recs = [record(role=HEAD), record(role=MEMBER), record(role=MEMBER)]
    assert layer_colours(recs) == [SYSTEM_COLOR_LIST[0], None, None]


# ----------------- a restyled line + symbol record, a restyled line (F-542, F-543)


def test_a_restyled_line_symbol_record_with_an_unset_symbol_colour_draws_its_line_colour() -> None:
    """``cleaned_data`` Graph10 and Graph11: byte 310 is 0x28, the symbol colour the zero index and
    the line colour #EF0000; Origin reads back the line colour."""
    rec = record(role=HEAD, symbol_color=0, line_color=0x010000EF, term=0x28)
    assert style_fields(rec)["color"] == "#EF0000"


def test_a_restyled_line_symbol_record_with_no_explicit_line_colour_says_nothing() -> None:
    for line in (AUTO, PLACEHOLDER):
        rec = record(role=HEAD, symbol_color=0, line_color=line, term=0x28)
        assert "color" not in style_fields(rec)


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


def test_a_restyled_scatter_with_a_zero_symbol_beside_a_zero_line_is_black() -> None:
    """Hc2 data Graph27 to Graph40: a restyled scatter whose colours are both the zero index is
    black by the saved previews; only a zero beside an EXPLICIT other line colour is withheld."""
    rec = record(style=SCATTER, kind=1, role=0, symbol_color=0, line_color=0, term=0x1E)
    assert style_fields(rec)["color"] == "#000000"


def test_a_restyled_scatter_with_an_unset_symbol_colour_is_not_read() -> None:
    """``cleaned_data`` Graph9 ``B``: Origin's read-back has another shape, size 0 and another
    colour than its record; only the plot type is stated."""
    rec = record(style=SCATTER, kind=2, role=0, symbol_color=0, line_color=0x010000EF, term=0x28)
    assert style_fields(rec) == {"style": "scatter"}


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
