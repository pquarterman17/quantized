"""A plot that draws neither line nor symbol is left out (F-1032); drop lines are drawn.

F-1040 (``.opj``) and F-1068 (``.opju``).

Synthetic records show the shape (line + symbol, connect byte 17 = 0, symbols hidden; byte 28 = 1
for vertical drop lines). The ``realdata`` anchors are Tsui ``XRD1`` layers 5 and 6, whose plots
Origin draws as drop-line sticks only (COM: ``get %C -lv`` = 1, ``-l`` = 0, shape 0), and
``XRD3`` Graph4 layer 1, a scatter with drop lines that stays drawn.
"""

from __future__ import annotations

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.curve_style_drawless import (
    NO_LINE_NO_SYMBOL,
    ONLY_TEXT_LABELS,
    drawless_reason,
    drop_line_mode,
    has_drop_lines,
    with_drop_lines,
)


def _record(*, style: int = 0xCA, connect: int = 0, size500: int = 0, drop: int = 0) -> bytes:
    rec = bytearray(519)
    rec[76] = style
    rec[17] = connect
    rec[25:27] = size500.to_bytes(2, "little")
    rec[23] = 1  # a real symbol shape
    rec[28] = drop
    # Plot Details > Drop Lines of a plot that sets nothing: 0.5 pt, the plot's own colour
    for width_off, color_off in ((164, 166), (148, 150)):
        rec[width_off : width_off + 2] = (250).to_bytes(2, "little")
        rec[color_off : color_off + 4] = (0xFFFFFFF7).to_bytes(4, "little")
    return bytes(rec)


def _drop(
    rec: bytes,
    *,
    vw: int | None = None,
    hw: int | None = None,
    vc: int | None = None,
    hc: int | None = None,
) -> bytes:
    """``rec`` with the drop-line width (u16 @164 vertical, @148 horizontal, 1/500 pt) and colour
    (u32 @166 / @150) fields set (F-1120)."""
    b = bytearray(rec)
    for value, off, size in ((vw, 164, 2), (hw, 148, 2), (vc, 166, 4), (hc, 150, 4)):
        if value is not None:
            b[off : off + size] = value.to_bytes(size, "little")
    return bytes(b)


def test_a_scatter_too_small_to_see_with_labels_on_is_only_its_text() -> None:
    """F-1675: 0.01 pt symbols carry a page's text; drawn as symbols they were stray dots."""

    def labelled(size500: int, bits: int = 0x10, **kw: int) -> bytes:
        rec = bytearray(_record(style=0xC9, size500=size500, **kw))
        rec[372] = bits
        return bytes(rec)

    assert drawless_reason(labelled(5)) == ONLY_TEXT_LABELS
    assert drawless_reason(labelled(5, bits=0)) == ""  # NEG: no labels, a plot as before
    assert drawless_reason(labelled(250)) == ""  # NEG: 0.5 pt, which Origin draws
    assert drawless_reason(labelled(5, drop=1)) == ""  # NEG: its sticks are drawn


def test_a_plot_with_only_drop_lines_is_kept_in_both_containers() -> None:
    """Its sticks are the picture (an ``.opju`` record is the same 519 bytes): no omission."""
    assert drawless_reason(_record(drop=1)) == ""
    assert drawless_reason(_record()) == NO_LINE_NO_SYMBOL  # nothing: out


def test_the_drop_line_flag_is_bit_zero_of_byte_28() -> None:
    """Origin 2026b specimens saved as ``.opju`` (``-lv`` / ``-lh``): vertical 1, horizontal 4,
    both 5; the corpus ``.opju`` also holds 2 and 3 with ``-lv`` 0 and 1."""
    assert [has_drop_lines(_record(drop=d)) for d in (0, 1, 2, 3, 4, 5)] == [
        False,
        True,
        False,
        True,
        False,
        True,
    ]
    assert [drop_line_mode(_record(drop=d)) for d in (0, 1, 2, 3, 4, 5, 6, 7)] == [
        "",
        "vertical",
        "",
        "vertical",
        "horizontal",
        "both",
        "horizontal",
        "both",
    ]  # bit 0 = -lv, bit 2 = -lh (F-1120)
    assert drop_line_mode(None) == "" and drop_line_mode(b"\x00" * 20) == ""
    assert not has_drop_lines(None)
    assert not has_drop_lines(b"\x00" * 20)


def test_a_stick_only_plot_becomes_a_drops_series() -> None:
    curve = {"style": "line", "lineWidth": 3.0, "symbol": "circle", "color": "#008000"}
    out = with_drop_lines(curve, _drop(_record(drop=1), vw=1500))
    assert out == {"style": "drops", "color": "#008000", "dropLines": "vertical", "dropWidth": 3}


def test_a_scatter_with_drop_lines_keeps_its_symbols_and_gains_sticks() -> None:
    curve = {"style": "scatter", "symbol": "circle", "symbolSize": 9.0}
    out = with_drop_lines(curve, _drop(_record(style=0xC9, drop=1, size500=4500), vw=1000))
    assert out == {**curve, "dropLines": "vertical", "dropWidth": 2}


def test_the_stick_width_is_the_vertical_field_not_the_one_at_282() -> None:
    """``-lvw`` 1, 2, 4, 5 write u16@164 = 500 / pt (Origin 2026b specimens; 3 plots of the corpus
    COM-read 1 and 3); the 3000 / 4000 at byte 282 never moved with it (F-1120 corrects F-1040)."""
    rec = bytearray(_drop(_record(style=0xC9, drop=1), vw=500))
    rec[282:284] = (3000).to_bytes(2, "little")
    assert with_drop_lines({"style": "scatter"}, bytes(rec))["dropWidth"] == 1


def test_an_unset_width_is_half_a_point_and_an_odd_one_is_not_read() -> None:
    plain = with_drop_lines({"style": "scatter"}, _record(style=0xC9, drop=1))
    assert plain == {"style": "scatter", "dropLines": "vertical", "dropWidth": 0.5}
    for width in (0, 456, 1250, 5000):  # fractional (COM reads 0), or beyond the app's 8 pt
        out = with_drop_lines({"style": "scatter"}, _drop(_record(style=0xC9, drop=1), vw=width))
        assert "dropWidth" not in out


def test_an_explicit_stick_colour_is_read_and_auto_is_the_plots_own() -> None:
    """Classic palette 0-based (``-lvc`` 4 = stored 3 = blue) and direct ``0x01BBGGRR`` (XRD.opju:
    ``0x016DEDBA`` = ``#BAED6D``, the pixel Origin draws); ``0xFFFFFFF7`` writes no colour."""
    base = _record(style=0xC9, drop=1)
    assert with_drop_lines({"style": "scatter"}, _drop(base, vc=3))["dropColor"] == "#0000FF"
    assert (
        with_drop_lines({"style": "scatter"}, _drop(base, vc=0x016DEDBA))["dropColor"] == "#BAED6D"
    )
    assert "dropColor" not in with_drop_lines({"style": "scatter"}, base)


def test_a_both_plot_claims_a_width_and_colour_only_where_the_directions_agree() -> None:
    both = _record(style=0xC9, drop=5)
    same = with_drop_lines({"style": "scatter"}, _drop(both, vw=1000, hw=1000, vc=2, hc=2))
    assert (same["dropWidth"], same["dropColor"]) == (2, "#00FF00")
    differ = with_drop_lines({"style": "scatter"}, _drop(both, vw=1000, hw=500, vc=2, hc=3))
    assert "dropWidth" not in differ and "dropColor" not in differ
    h_only = with_drop_lines(
        {"style": "scatter"}, _drop(_record(style=0xC9, drop=4), hw=1500, hc=1)
    )
    assert (h_only["dropWidth"], h_only["dropColor"]) == (3, "#FF0000")


@pytest.mark.parametrize("rec", [None, _record(style=0xC9), _record(style=0xC9, drop=2)])
def test_no_drop_lines_leaves_the_curve_alone(rec: bytes | None) -> None:
    curve = {"style": "scatter"}
    assert with_drop_lines(curve, rec) == curve


def test_horizontal_and_both_drop_lines_are_named_by_their_bits() -> None:
    """Byte 28 bit 2 = ``-lh`` (F-1120): a horizontal-only plot, and a both plot (5)."""
    scatter = _record(style=0xC9, drop=4)
    assert with_drop_lines({"style": "scatter"}, scatter) == {
        "style": "scatter",
        "dropLines": "horizontal",
        "dropWidth": 0.5,
    }
    assert with_drop_lines({"style": "scatter"}, _record(style=0xC9, drop=5))["dropLines"] == "both"


def test_a_plot_with_only_horizontal_drop_lines_draws_them_alone() -> None:
    """No line, no symbol, byte 28 = 4: the horizontal sticks are the picture (kept)."""
    assert drawless_reason(_record(drop=4)) == ""
    out = with_drop_lines({"style": "line_symbol", "color": "#112233"}, _record(drop=4))
    assert out == {
        "style": "drops",
        "color": "#112233",
        "dropLines": "horizontal",
        "dropWidth": 0.5,
    }


def test_a_column_plot_keeps_no_drop_lines_in_either_direction() -> None:
    for drop in (1, 4, 5):
        curve = {"style": "line", "plotType": "column"}
        assert with_drop_lines(curve, _record(style=0xCB, drop=drop)) == curve


def test_a_plain_line_plot_without_a_connect_is_sticks_only_when_it_has_drop_lines() -> None:
    """``reference_opju/XRD.opju`` layer 2: a Line plot (0xC8), connect 0, drop lines on (COM
    ``-l`` 0, ``-lv`` 1): sticks alone. The same record without drop lines is not claimed."""
    curve = {"style": "line", "color": "#80c000", "lineWidth": 1.0}
    out = with_drop_lines(dict(curve), _record(style=0xC8, drop=1))
    assert out == {
        "style": "drops",
        "color": "#80c000",
        "dropLines": "vertical",
        "dropWidth": 0.5,
    }
    assert with_drop_lines(dict(curve), _record(style=0xC8, connect=1, drop=1))["style"] == "line"
    assert with_drop_lines(dict(curve), _record(style=0xC8)) == curve


def test_a_column_plot_carries_no_drop_lines() -> None:
    curve = {"plotType": "column"}
    assert with_drop_lines(curve, _record(drop=1)) == curve


def test_no_line_and_no_symbol_without_drop_lines() -> None:
    assert drawless_reason(_record()) == NO_LINE_NO_SYMBOL
    # byte 28 = 2 is neither drop-line bit (F-1068): the plot still draws nothing
    assert drawless_reason(_record(drop=2)) == NO_LINE_NO_SYMBOL


@pytest.mark.parametrize(
    "rec",
    [
        _record(connect=1),  # a line joins the points
        _record(size500=4500),  # a symbol is drawn
        _record(style=0xC9, drop=1),  # a scatter keeps its symbols
        _record(style=0xC8, drop=1),
    ],
)
def test_a_plot_that_draws_something_is_kept(rec: bytes) -> None:
    assert drawless_reason(rec) == ""


def test_no_record_or_a_short_one_is_kept() -> None:
    assert drawless_reason(None) == ""
    assert drawless_reason(b"\x00" * 20) == ""


@pytest.mark.realdata
def test_xrd1_stick_panels_import_as_drop_line_series() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD1.opj"))
    if not hits:
        pytest.skip("XRD1 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = {
        f["layer"]: (
            [(c["y"], c["style"], c.get("dropLines")) for c in f["curves"]],
            [o["reason"] for o in f.get("curve_sheet_omitted", [])],
        )
        for f in payload["figures"]
    }
    assert seen == {
        4: ([("N", "line", None)], []),
        5: ([("J", "drops", "vertical")], []),
        6: ([("L", "drops", "vertical")], []),
    }


@pytest.mark.realdata
def test_a_scatter_with_drop_lines_draws_symbols_and_sticks() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD3.opj"))
    if not hits:
        pytest.skip("XRD3 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = [
        (f["layer"], [(c["y"], c["style"], c.get("dropLines")) for c in f["curves"]])
        for f in payload["figures"]
    ]
    assert seen == [
        (1, [("B", "scatter", "vertical")]),
        (2, [("F", "line", None)]),
    ]


def _opju_figures(name: str, parent: str) -> list[dict]:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob(f"{parent}/{name}")) or sorted(
        p for p in origin_corpus_dir().rglob(name) if parent in str(p)
    )
    if not hits:
        pytest.skip(f"{name} not in the corpus")
    payload, _ = _import_with_books(hits[0])
    figures: list[dict] = payload["figures"]
    return figures


@pytest.mark.realdata
def test_an_opju_stick_pattern_draws_its_sticks_alone() -> None:
    """``reference_opju/XRD.opju`` Graph2 / Graph4 layer 2 (COM: ``-lv`` 1, ``-l`` 0, ``-lvw`` 3):
    a plain Line plot with no connect, whose only picture is its drop lines. Layer 1's three
    line plots (COM ``-lv`` 0, ``-l`` 1) keep their line and gain no sticks."""
    figs = _opju_figures("XRD.opju", "reference_opju")
    seen = {
        (f["name"], f["layer"]): [(c["y"], c["style"], c.get("dropLines")) for c in f["curves"]]
        for f in figs
        if f["name"] in ("Graph2", "Graph4")
    }
    assert seen[("Graph2", 2)] == [("I", "drops", "vertical")]
    assert seen[("Graph4", 2)] == [("H", "drops", "vertical")]
    assert all(s == "line" and d is None for _y, s, d in seen[("Graph2", 1)])


@pytest.mark.realdata
def test_an_opju_spline_with_drop_lines_keeps_its_line_and_gains_sticks() -> None:
    """``hyperspectral.opju`` Graph2 layer 1 (COM ``-lv`` 1, ``-l`` 9 spline): line plus sticks;
    Graph4 plots the same columns with ``-lv`` 0 and gets none."""
    figs = _opju_figures("hyperspectral.opju", "Raw and Analyzed")
    by = {f["name"]: f for f in figs if f["layer"] == 1 and f["name"] in ("Graph2", "Graph4")}
    assert [c.get("dropLines") for c in by["Graph2"]["curves"]] == ["vertical"] * 2
    assert all(c["style"] != "drops" for c in by["Graph2"]["curves"])
    assert all("dropLines" not in c for c in by["Graph4"]["curves"])


@pytest.mark.realdata
def test_horizontal_and_coloured_drop_lines_of_the_labplot_projects() -> None:
    """``2graphs.opj``: Graph2 Book2 B has horizontal drop lines (byte 28 = 4; COM ``-lh`` 1,
    ``-lv`` 0), Graph1 Book1 B vertical ones in classic palette colour 4 (COM ``-lvc`` 4 = blue,
    ``-lvw`` 0 = the 0.5 pt default): F-1120."""
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("2graphs.opj"))
    if not hits:
        pytest.skip("2graphs.opj not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = {
        f["name"]: [
            (c["y"], c.get("dropLines"), c.get("dropWidth"), c.get("dropColor"))
            for c in f["curves"]
        ]
        for f in payload["figures"]
    }
    assert seen["Graph2"] == [("B", "horizontal", 0.5, None)]
    assert seen["Graph1"] == [("B", "vertical", 0.5, "#0000FF")]


@pytest.mark.realdata
def test_an_opju_stick_pattern_draws_its_explicit_colour_and_width() -> None:
    """``reference_opju/XRD.opju`` Graph2 / Graph4 layer 2: COM ``-lvw`` 3 (u16@164 = 1500) and a
    direct-RGB ``-lvc``; Origin's own PNG draws the sticks ``#BAED6D`` / ``#AF550C``."""
    figs = _opju_figures("XRD.opju", "reference_opju")
    seen = {
        (f["name"], f["layer"]): [(c.get("dropWidth"), c.get("dropColor")) for c in f["curves"]]
        for f in figs
        if f["name"] in ("Graph2", "Graph4") and f["layer"] == 2
    }
    assert seen == {("Graph2", 2): [(3.0, "#BAED6D")], ("Graph4", 2): [(3.0, "#AF550C")]}


@pytest.mark.realdata
def test_column_and_bar_plots_with_drop_line_bits_keep_none() -> None:
    """``bar-column.opj`` Graph1 (column) / Graph2 (bar) carry byte 28 = 1 (COM ``-lv`` 1), and
    Origin draws NOTHING for it on a column or bar plot (F-1121: a specimen with ``-lv`` / ``-lh`` /
    both is pixel-identical to the plot without)."""
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("bar-column.opj"))
    if not hits:
        pytest.skip("bar-column.opj not in the corpus")
    payload, _ = _import_with_books(hits[0])
    kinds = {c["plotType"] for f in payload["figures"] for c in f["curves"]}
    assert kinds == {"column", "bar"}
    assert all("dropLines" not in c for f in payload["figures"] for c in f["curves"])
