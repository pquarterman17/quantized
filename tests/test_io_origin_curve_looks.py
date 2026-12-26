"""How a curve looks beyond colour, width and shape: dash, open symbols, symbol opacity and a symbol
colour that is not the line's (F-430 on; ``curve_style_look``). The synthetic tests build the record
shape; the ``realdata`` ones replay the import against Origin's read-back
(``tools/plot_corpus/curve_style_oracle.py``) and skip when it is absent.
"""

from __future__ import annotations

import json
import os
import struct
import sys
from pathlib import Path

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.curve_style_color import style_fields
from quantized.io.origin_project.curve_style_look import (
    line_style,
    marker_alpha,
    marker_fill,
)

TOOLS = Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"
sys.path.insert(0, str(TOOLS))

import curve_style_compare as ccmp  # noqa: E402

LINE, SCATTER, LINE_SYMBOL = 0xC8, 0xC9, 0xCA
AUTO = 0xFFFFFFF7
STANDALONE, HEAD, MEMBER = 0x09, 0x29, 0x19


def record(
    *,
    style: int = LINE_SYMBOL,
    kind: int = 2,
    size500: int = 3000,
    dash: int = 0,
    interior: int = 0,
    alpha_byte: int = 0,
    symbol_color: int = AUTO,
    line_color: int = 0,
    role: int = STANDALONE,
    term: int = 0xFF,
    fill_color: int = AUTO,
) -> bytes:
    buf = bytearray(519)
    buf[6] = role
    buf[18] = dash
    struct.pack_into("<H", buf, 21, 750)
    buf[23] = kind
    buf[24] = interior
    struct.pack_into("<H", buf, 25, size500)
    buf[76] = style
    buf[17] = 0 if style == 0xC9 else 1  # line.connect: a joined line (0 = no line, F-542)
    struct.pack_into("<I", buf, 302, fill_color)
    struct.pack_into("<I", buf, 306, symbol_color)
    buf[310] = term
    buf[313] = alpha_byte
    struct.pack_into("<I", buf, 362, line_color)
    return bytes(buf)


# ---------------------------------------------------------------------- dash


@pytest.mark.parametrize(
    ("byte", "want"),
    [(1, "dashed"), (2, "dotted"), (3, "dashdot"), (4, "dashdotdot"), (5, "shortdash"),
     (6, "shortdot"), (7, "shortdashdot")],
)  # fmt: skip
def test_dash_byte_maps_to_the_kind_origin_draws(byte: int, want: str) -> None:
    assert line_style(record(dash=byte)) == want
    assert style_fields(record(dash=byte, style=LINE))["lineStyle"] == want


def test_zero_dash_is_stated_solid_for_every_plot() -> None:
    """A group that steps its dash writes the stepped value into every member (Absorption-D3 `Cu`:
    0, 1, 3, 4, 7, 0 in the records and in the read-back), so a member's zero is solid as well. It
    must be stated: a curve without a line style takes part in the app's dash cycle."""
    for role in (STANDALONE, HEAD, MEMBER, 0x10, 0x11, 0x20, 0x21):
        assert line_style(record(dash=0, role=role)) == "solid"
    assert line_style(record(dash=3, role=MEMBER)) == "dashdot"  # an explicit member dash is read


def test_custom_dash_list_and_non_line_plots_are_not_read() -> None:
    assert line_style(record(dash=101)) is None  # a custom list: no pattern to draw
    assert "lineStyle" not in style_fields(record(style=SCATTER, dash=1))
    assert line_style(bytes(10)) is None


def test_a_plain_line_from_hidden_symbols_keeps_its_dash() -> None:
    out = style_fields(record(size500=0, dash=2))
    assert out["style"] == "line" and out["lineStyle"] == "dotted"
    assert "markerFill" not in out and "symbol" not in out


# ------------------------------------------------------------ symbol interior


def test_interior_byte_is_solid_or_hollow() -> None:
    """0 is solid and 3 hollow by the byte alone; what 1 (open) and 2 (dot centre) show depends on
    the fill colour (F-1800, ``test_io_origin_symbol_fill.py``). The old reading, 1 = no fill, was
    Origin's picture only for a fill colour of None."""
    assert marker_fill(record(interior=0)) == "solid"
    assert marker_fill(record(interior=3)) == "hollow"
    assert marker_fill(record(interior=1)) is None and marker_fill(record(interior=2)) is None
    assert marker_fill(record(interior=8)) is None and marker_fill(record(interior=11)) is None
    assert style_fields(record(interior=3))["markerFill"] == "hollow"
    assert style_fields(record(style=SCATTER, interior=0))["markerFill"] == "solid"


def test_no_symbols_no_interior() -> None:
    assert "markerFill" not in style_fields(record(size500=0, interior=1))
    assert "markerFill" not in style_fields(record(style=LINE, interior=1))


def test_unmapped_shape_still_gets_its_interior() -> None:
    """A shape the app has no name for draws its default marker with the record's interior. The
    shaded sphere (kind 20) ignores the interior (F-715): it is never open."""
    out = style_fields(record(kind=14, interior=3))
    assert out["markerFill"] == "hollow" and "symbol" not in out
    assert style_fields(record(kind=20, interior=1))["markerFill"] == "solid"


# ------------------------------------------------------------ symbol opacity


def test_alpha_byte_is_a_percent_of_255() -> None:
    for byte, pct in ((51, 20), (128, 50), (179, 70), (242, 95)):
        assert marker_alpha(record(alpha_byte=byte)) == pytest.approx(1 - pct / 100, abs=0.005)
    assert marker_alpha(record(alpha_byte=0)) is None
    assert marker_alpha(record(alpha_byte=255)) is None


def test_alpha_is_read_only_in_the_default_layout() -> None:
    """A restyled record (byte 310 is not 0xff) keeps other data at 313: 0xff and 0x8c there read
    back as 0 % in Origin."""
    assert marker_alpha(record(alpha_byte=140, term=176)) is None
    rec = bytearray(record(alpha_byte=128))
    rec[314] = 5
    assert marker_alpha(bytes(rec)) is None


def test_an_open_symbol_carries_no_opacity() -> None:
    assert "markerAlpha" not in style_fields(record(interior=1, alpha_byte=128))
    assert style_fields(record(interior=0, alpha_byte=128))["markerAlpha"] == pytest.approx(
        0.498, abs=0.001
    )


# --------------------------------------------------------- line vs symbol colour


def test_line_colour_differing_from_symbol_colour_is_split() -> None:
    # ocolor 0x01BBGGRR: the symbol is #FF0000, the line #0000FF
    out = style_fields(record(symbol_color=0x010000FF, line_color=0x01FF0000))
    assert out["color"] == "#0000FF" and out["markerEdge"] == "#FF0000"


def test_equal_or_auto_colours_are_not_split() -> None:
    same = style_fields(record(symbol_color=0x01FF0000, line_color=0x01FF0000))
    assert "markerEdge" not in same and same["color"] == "#0000FF"
    auto_line = style_fields(record(symbol_color=0x01FF0000, line_color=AUTO))
    assert "markerEdge" not in auto_line
    assert "markerEdge" not in style_fields(
        record(style=SCATTER, symbol_color=0x01FF0000, line_color=0x010000FF)
    )


def test_a_group_member_is_split_like_any_plot() -> None:
    """Its line colour is its own in the read-back (49 of 49); the edge is the old reading."""
    for role in (0x10, 0x11, MEMBER, HEAD):
        out = style_fields(record(symbol_color=0x010000FF, line_color=0x01FF0000, role=role))
        assert out["color"] == "#0000FF" and out["markerEdge"] == "#FF0000"


def test_an_edge_thickness_or_an_open_symbol_does_not_stop_the_split() -> None:
    """Byte 310 is the symbol's edge thickness, not a "restyled layout" (F-1800): the line colour
    (362) and the edge colour (306) equal Origin's read-back for the 63 line + symbol plots that
    state a thickness and for the open ones alike, so both are split as any plot is."""
    rec = record(symbol_color=0x01FF0000, line_color=0x010000FF, term=40, interior=0)
    assert style_fields(rec)["markerEdge"] == "#0000FF"
    out = style_fields(record(symbol_color=0x01FF0000, line_color=0x010000FF, interior=1))
    assert out["color"] == "#FF0000" and out["markerEdge"] == "#0000FF"


def test_a_group_member_with_an_edge_thickness_keeps_its_own_line_colour() -> None:
    """F-1674: 129 bars of three graphs, wide pink lines with black end marks, were drawn black."""
    for role in (0x10, 0x11, MEMBER):
        out = style_fields(record(symbol_color=0, line_color=0x01C1C1FD, term=30, role=role))
        assert out["color"] == "#FDC1C1" and out["markerEdge"] == "#000000"


# ------------------------------------------------------------------ the tool


def test_the_compare_tool_maps_dash_like_the_decoder() -> None:
    for byte in range(8):
        want = ccmp.DASH_NAMES[byte]
        got = line_style(record(dash=byte, role=HEAD))
        assert (got or "solid") == want


# ------------------------------------------------------------------ real data


def _oracle_dir() -> Path | None:
    folder = os.environ.get("QZ_ORIGIN_SPECIMENS_W35")
    base = Path(folder) if folder else Path.home() / "origin_specimens_w35"
    path = base / "curve_style_oracle" / "curve_style.json"
    return path if base.is_dir() and path.is_file() else None


@pytest.mark.realdata
def test_realdata_every_look_field_equals_the_read_back() -> None:
    """The whole corpus: no decoded dash, interior, opacity or edge colour differs from Origin's
    read-back. Runs the full import over every oracle file, so it is slow."""
    oracle = _oracle_dir()
    corpus = origin_corpus_dir()
    if oracle is None or corpus is None:
        pytest.skip("curve_style oracle or Origin corpus absent")
    data = json.loads(oracle.read_text(encoding="utf-8"))
    different: list[str] = []
    seen = 0
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok" or not rel.endswith(".opju"):
            continue
        if not (corpus / rel).is_file():
            continue
        if not any(
            (p.get("get_dash") or 0)
            for pg in row["pages"]
            for ly in pg["layers"]
            for p in ly["plots"]
        ):
            continue  # dashes are the point: only the files that have one
        counts, cases, _ = ccmp.compare_file(row, ccmp.decode_file(corpus / rel))
        seen += len(cases)
        for field in ("dash", "symbol_transparency", "marker_fill", "marker_edge", "color"):
            if counts[(field, "different")]:
                different.append(f"{rel}: {field} x{counts[(field, 'different')]}")
    assert seen, "no compared plots"
    assert not different, different


# ------------------------------------------------------------ shape 0 (F-431)


def test_an_ungrouped_line_symbol_with_shape_none_is_a_plain_line() -> None:
    """falcon ``resaccommodation`` plot 1: shape 0 with a size, role 0x21; Origin draws a line."""
    for role in (0x00, STANDALONE, HEAD, 0x20, 0x21):
        out = style_fields(record(kind=0, size500=3000, role=role, line_color=0x01515151))
        assert out["style"] == "line", hex(role)
        assert "symbol" not in out and "symbolSize" not in out and "markerFill" not in out
        assert out["color"] == "#515151"  # the line colour, as for every plain line


def test_a_group_members_shape_none_is_the_groups_shape() -> None:
    """The generated double-Y specimen (members, byte 6 = 0x19) draws circles for shape 0."""
    for role in (0x10, 0x11, MEMBER):
        out = style_fields(record(kind=0, size500=3000, role=role))
        assert out["style"] == "line_symbol" and out["symbolSize"] == 6.0


def test_shape_none_on_a_scatter_is_left_alone() -> None:
    assert style_fields(record(style=SCATTER, kind=0, size500=3000))["style"] == "scatter"
