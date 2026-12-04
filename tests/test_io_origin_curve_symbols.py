"""A line + symbol plot whose symbols Origin does not draw is a plain line (F-400 to F-409).

Origin's own read-back (``curve_style_oracle``: ``symbol.size`` / ``get %C -z``) is 0 for
275 of the corpus's 1,856 ``plot:=202`` plots: they are thin plain lines. The record's symbol size
(offset 25) says so; before, such a curve decoded ``line_symbol`` with a shape and no size, the app
drew its default marker on every point, and thousands of points merged into a band. The colour of a
plot without symbols is its LINE colour. The ``realdata`` tests replay the import against the
oracle and skip when it is absent.
"""

from __future__ import annotations

import json
import os
import struct
import sys
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.curve_style_color import (
    SYSTEM_COLOR_LIST,
    apply_increment_colors,
    style_fields,
    symbols_drawn,
    symbols_hidden,
)

TOOLS = Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"
sys.path.insert(0, str(TOOLS))

import curve_style_compare as ccmp  # noqa: E402

LINE, SCATTER, LINE_SYMBOL = 0xC8, 0xC9, 0xCA
AUTO = 0xFFFFFFF7


def record(
    *,
    style: int,
    kind: int,
    size500: int,
    symbol_color: int = AUTO,
    line_color: int = 0,
    width500: int = 750,
    role: int = 0,
    term: int = 0xFF,
) -> bytes:
    buf = bytearray(519)
    buf[6] = role
    struct.pack_into("<H", buf, 21, width500)
    buf[23] = kind
    struct.pack_into("<H", buf, 25, size500)
    buf[76] = style
    buf[17] = 0 if style == 0xC9 else 1  # line.connect: a joined line (0 = no line, F-542)
    struct.pack_into("<I", buf, 302, AUTO)
    struct.pack_into("<I", buf, 306, symbol_color)
    buf[310] = term
    struct.pack_into("<I", buf, 362, line_color)
    return bytes(buf)


# ---------------------------------------------------------------- the record


def test_size_zero_line_symbol_draws_no_symbols() -> None:
    assert symbols_hidden(record(style=LINE_SYMBOL, kind=1, size500=0))
    assert not symbols_hidden(record(style=LINE_SYMBOL, kind=1, size500=1500))
    assert not symbols_drawn(record(style=LINE_SYMBOL, kind=1, size500=0))
    assert symbols_drawn(record(style=LINE_SYMBOL, kind=1, size500=1500))


def test_shape_zero_is_not_shape_none() -> None:
    """A grouped plot takes its shape from the group's increment: the generated double-Y specimen
    (Origin's own picture draws circles) holds a record with shape 0 and a size. Only the size
    hides the symbols; a shape of 0 stays a symbol plot (colour = the line colour)."""
    rec = record(style=LINE_SYMBOL, kind=0, size500=3000, role=0x19)
    assert not symbols_hidden(rec) and not symbols_drawn(rec)
    out = style_fields(rec)
    assert out["style"] == "line_symbol" and out["symbolSize"] == 6.0


def test_other_plot_types_are_never_hidden() -> None:
    """Only the line + symbol byte is read by its size: a scatter or an unmapped type byte keeps
    the old rule, so nothing else changes."""
    assert not symbols_hidden(record(style=SCATTER, kind=2, size500=0))
    assert not symbols_hidden(record(style=0xE7, kind=2, size500=0))
    assert symbols_drawn(record(style=SCATTER, kind=2, size500=0))
    assert not symbols_hidden(bytes(10)) and not symbols_drawn(bytes(10))


def test_a_plain_line_symbol_is_decoded_as_a_line_without_shape_or_size() -> None:
    out = style_fields(record(style=LINE_SYMBOL, kind=1, size500=0, line_color=0x01000000))
    assert out["style"] == "line"
    assert "symbol" not in out and "symbolSize" not in out
    assert out["lineWidth"] == 1.5


def test_a_line_symbol_with_symbols_is_unchanged() -> None:
    out = style_fields(
        record(style=LINE_SYMBOL, kind=2, size500=3500, symbol_color=0x010000EF, line_color=0)
    )
    assert out["style"] == "line_symbol"
    assert out["symbol"] == "circle" and out["symbolSize"] == 7.0
    # the symbols are drawn in their own colour, the line in its (black) one
    assert out["color"] == "#000000" and out["markerEdge"] == "#EF0000"


def test_the_colour_of_a_plot_without_symbols_is_its_line_colour() -> None:
    """falcon ``fig_pipelinesimulation``: the symbol field holds 0 (palette black) and the line
    field the colour the plot draws."""
    rec = record(style=LINE_SYMBOL, kind=9, size500=0, symbol_color=0, line_color=0x01515151)
    assert style_fields(rec)["color"] == "#515151"
    with_symbols = record(
        style=LINE_SYMBOL, kind=9, size500=3500, symbol_color=0x010000EF, line_color=0x01515151
    )
    out = style_fields(with_symbols)
    assert out["color"] == "#515151" and out["markerEdge"] == "#EF0000"


def test_the_first_list_colour_of_a_plain_line_reads_the_line_field() -> None:
    """The line colour of a size-0 line + symbol plot is the plain grey ``0x01515151`` the file
    stores (never a placeholder: three equal bytes are one packed token, F-580); the symbol field
    (palette 0 = black) is not what it draws."""
    rec = record(
        style=LINE_SYMBOL,
        kind=1,
        size500=0,
        symbol_color=0,
        line_color=0x01515151,
        role=0x09,
        term=0x1E,
    )
    curves: list[dict[str, str | float]] = [dict(style_fields(rec))]
    assert curves[0]["color"] == SYSTEM_COLOR_LIST[0] == "#515151"
    apply_increment_colors(curves, [rec])
    assert curves[0]["color"] == "#515151"  # a plot in no group is read as stored


def test_a_scatter_with_shape_none_is_left_alone() -> None:
    out = style_fields(record(style=SCATTER, kind=0, size500=3500, line_color=0x01000000))
    assert out["style"] == "scatter" and out["symbolSize"] == 7.0


# ---------------------------------------------------------------- the comparison tool


def plot(
    ptype: int, *, size: float, kind: float, edge: str | None = None, color: float = 1.0
) -> dict[str, Any]:
    tree = {"/Global/SymbolEdgeColor": edge} if edge is not None else {}
    return {
        "plot_type": ptype,
        "get_size": size,
        "get_kind": kind,
        "get_color": color,
        "get_width": 750.0,
        "get_dash": 0.0,
        "tree": tree,
        "group": False,
    }


def test_the_tool_reads_a_size_zero_line_symbol_as_a_line() -> None:
    p = plot(202, size=0.0, kind=1.0, edge="-9")
    assert not ccmp.symbols_shown(p)
    want = ccmp.origin_values(p)
    assert want["plot_type"] == "line" and want["symbol"] is None and want["symbol_size"] is None


def test_the_tool_compares_the_edge_colour_and_an_auto_edge_is_no_colour() -> None:
    shown = plot(202, size=4.0, kind=2.0, edge="16777455", color=1.0)  # line black, edge 0x010000EF
    want = ccmp.origin_values(shown)
    assert want["color"] == "#000000" and want["marker_edge"] == "#EF0000"
    auto_scatter = plot(201, size=4.0, kind=2.0, edge="-9", color=18.0)
    assert ccmp.origin_values(auto_scatter)["color"] is None


@pytest.mark.parametrize(
    ("got", "want", "result"),
    [
        ("#000000", "#000000", "equal"),
        ("#000000", "#515151", "different"),
        (None, "#515151", "not decoded"),
        ("#000000", None, "origin n/a"),
    ],
)
def test_the_tool_verdicts(got: Any, want: Any, result: str) -> None:
    assert ccmp.verdict("color", got, want) == result


def test_the_tool_treats_a_junk_symbol_size_as_no_answer() -> None:
    assert ccmp.origin_values(plot(201, size=250.0, kind=2.0))["symbol_size"] is None


# ---------------------------------------------------------------- the real corpus


def oracle() -> dict[str, Any] | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    folder = root / "curve_style_oracle"
    path = folder / "curve_style.json"
    if not folder.is_dir() or not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]
    except (OSError, ValueError):
        return None


FALCON = "public/falcon-sqh_TSTE-dec_dispatch_EPN_DHN/figures.opju"


def test_realdata_falcon_pipeline_page_is_drawn_as_thin_plain_lines() -> None:
    row = (oracle() or {}).get(FALCON)
    path = origin_corpus_dir() / FALCON
    if not row or not path.is_file():
        pytest.skip("curve style oracle or falcon corpus file absent")
    figs = ccmp.decode_file(path)
    seen = 0
    for page in row["pages"]:
        if page["name"] != "fig_pipelinesimulation":
            continue
        for layer in page["layers"]:
            fig = figs[("fig_pipelinesimulation", layer["index"] + 1)][0]
            for pl in layer["plots"]:
                ref = pl["ref"].split("!")[1].split('"')[0]
                if pl["plot_type"] != 202 or pl["get_size"] != 0:
                    continue
                curve = next(c for c in fig["curves"] if c["y"] == ref)
                seen += 1
                assert curve["style"] == "line"
                assert "symbol" not in curve and "symbolSize" not in curve
                assert curve["color"] == ccmp.origin_values(pl)["color"]
    assert seen == 4  # two inlet / outlet curves in each of the two layers


def test_realdata_every_compared_style_equals_origins_readback() -> None:
    data = oracle()
    corpus = origin_corpus_dir()
    if not data or not corpus.is_dir():
        pytest.skip("curve style oracle or corpus absent")
    wrong: list[str] = []
    compared = 0
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok" or not (corpus / rel).is_file():
            continue
        if not any(m in rel for m in ("falcon", "likelihood_profile", "JV-Study", "Catchment A")):
            continue  # the files the fixes reach; the lane's full table covers the corpus
        _counts, cases, _skips = ccmp.compare_file(row, ccmp.decode_file(corpus / rel))
        compared += len(cases)
        wrong += [
            f"{rel}:{c['page']}:{c['y']}:{f}"
            for c in cases
            for f in ccmp.FIELDS
            if c[f] == "different"
        ]
    assert compared > 0
    assert wrong == []
