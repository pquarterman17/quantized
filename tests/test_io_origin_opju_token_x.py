"""``.opju`` curve binding: embedded report-graph page headers (plan item 69),
the X column a curve token stores for itself (item 70) and the record's
shown/hidden bit (offset 38, ``docs/origin_re/curve_visibility.md``).

Synthetic bytes only (invented names) for the shapes; the ``realdata`` anchors
check the decoded binding against what Origin 2026b COM reported plotted
(``%(i,@D)`` / ``%(iX,@D)``, 2026-11-15) and auto-skip without the corpus.
"""

from __future__ import annotations

import json
import os
import struct
from pathlib import Path
from typing import Any

import pytest

from opju_fixture import block, header
from origin_packing import TOKEN_TAG_POS, curve_token
from quantized.io.origin_project.fidelity import assess_origin_figures
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opju_curve_token_x import (
    HIDDEN_IN_ORIGIN,
    token_hidden,
    token_x,
    token_x_id,
)
from quantized.io.origin_project.opju_embedded_pages import is_embedded_page, span_pages
from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages
from test_io_origin_figures_opju import _column_id_record, _layer_bytes, _opju_page_header

_MAGIC = b"CPYUA 4.3811 222\n"


def _page(name: str, serial: bytes = b"\x7b") -> bytes:
    nm = name.encode("latin1")
    return b"\x0a\x80" + serial + bytes([len(nm) + 2]) + b"\x00\x00" + nm + b"\x8c"


def _embedded(name: str) -> bytes:
    """An embedded report-graph header: serial ``01`` right after an ``fb``."""
    return b"\x2b\x2d\x67\x30\x19\xfb" + _page(name, b"\x01")


# ── item 69: embedded report-graph headers ────────────────────────────────────


def test_embedded_header_needs_both_gates() -> None:
    real = _MAGIC + _page("Book1")
    emb = _MAGIC + b"\x00" * 4 + _embedded("Residual1")
    type1_only = _MAGIC + b"\x00" + _page("Book2", b"\x01")
    fb_only = _MAGIC + b"\xfb" + _page("Book3")
    assert not is_embedded_page(real, len(_MAGIC))
    assert is_embedded_page(emb, emb.index(b"\x0a\x80\x01"))
    assert not is_embedded_page(type1_only, type1_only.index(b"\x0a\x80"))
    assert not is_embedded_page(fb_only, fb_only.index(b"\x0a\x80"))
    assert span_pages(emb, [(emb.index(b"\x0a\x80\x01"), "Residual1")]) == []


def test_embedded_header_does_not_steal_the_host_books_columns() -> None:
    """Column records after an embedded header still belong to the host book
    (they used to be attributed to ``Residual1``, a book nothing imports)."""
    blob = (
        _MAGIC
        + _page("Book1")
        + _column_id_record(1, "A", "X")
        + _column_id_record(2, "B", "Y", partner=1)
        + _embedded("Residual1")
        + _column_id_record(7, "C", "Y", partner=1)
        + _page("Graph1")
    )
    assert [n for _, n in opju_pages(blob)] == ["Book1", "Graph1"]
    table = column_id_table(blob, opju_pages(blob))
    assert table.ids[7] == ("Book1", "C")
    assert "Residual1" not in table.book_pages


# ── item 70: the token's own X ─────────────────────────────────────────────────


def _token(y: int, x: int | None) -> bytes:
    """A curve token: the packed object of a 519-byte record with the Y id chunk (offsets 4-6) and,
    for an ``x``, the X column id and its ``21 61`` pair at offsets 35-38 (``origin_packing``)."""
    return curve_token(y, x)


def test_token_x_id_reads_offset_35_and_requires_the_marker() -> None:
    tok = _token(3, 0x0943)
    assert token_x_id(tok, TOKEN_TAG_POS) == 0x0943
    assert token_x_id(_token(3, 0), TOKEN_TAG_POS) == 0  # no X column (row numbers)
    assert token_x_id(_token(3, None), TOKEN_TAG_POS) is None  # record ends early
    assert token_x_id(tok.replace(b"\x21\x61", b"\x21\x21"), TOKEN_TAG_POS) == 0x0943  # EIS form
    for pair in (b"\x21\x41", b"\x21\x71", b"\x21\x51"):  # an X column plotted as a Y (F-1536)
        assert token_x_id(tok.replace(b"\x21\x61", pair), TOKEN_TAG_POS) == 0x0943
    assert token_x_id(tok.replace(b"\x21\x61", b"\x20\x61"), TOKEN_TAG_POS) is None  # a 3D plot
    bad = tok.replace(b"\x21\x61", b"\x30\x61")
    assert token_x_id(bad, TOKEN_TAG_POS) is None  # Y-error pair: not decoded


def test_token_x_outcomes() -> None:
    ids = {1: ("B1", "A"), 2: ("B1", "B"), 3: ("B1", "C"), 9: ("B2", "A")}
    assert token_x(_token(3, 2), TOKEN_TAG_POS, "B1", 1, ids) == (2, "")
    assert token_x(_token(3, 1), TOKEN_TAG_POS, "B1", 1, ids) == (1, "")
    got = token_x(_token(3, None), TOKEN_TAG_POS, "B1", 1, ids)
    assert got == (1, "")  # undecodable: unchanged
    assert token_x(_token(3, 0), TOKEN_TAG_POS, "B1", 1, ids)[1] == "x_not_a_column"
    assert token_x(_token(3, 44), TOKEN_TAG_POS, "B1", 1, ids)[1] == "x_column_unknown"
    assert token_x(_token(3, 9), TOKEN_TAG_POS, "B1", 1, ids)[1] == "x_other_book"


def _blob(*tokens: bytes) -> bytes:
    recs = (
        _column_id_record(1, "A", "X")
        + _column_id_record(2, "B", "X")
        + _column_id_record(3, "C", "Y", partner=1)
    )
    layer = _layer_bytes(0.0, 9.0, 0.0, 1000.0, 200.0, 0x03, r"\l(1) %(1)")
    return (
        _MAGIC
        + _opju_page_header("WBook")
        + recs
        + _opju_page_header("Graph1")
        + layer
        + b"".join(tokens)
    )


def test_curve_binds_the_tokens_x_not_the_designated_partner() -> None:
    figs = extract_figures_opju(_blob(_token(3, 2)))
    assert [(c["book"], c["x"], c["y"]) for c in figs[0]["curves"]] == [("WBook", "B", "C")]


def test_an_x_column_plotted_as_a_y_takes_the_records_x_and_never_itself() -> None:
    """F-1536: likelihood_profile Graph2 drew ``Book2_B`` against ``B``; Origin's X is ``A``."""
    named = _token(1, 2).replace(b"\x21\x61", b"\x21\x41")
    (fig,) = extract_figures_opju(_blob(named))
    assert [(c["x"], c["y"]) for c in fig["curves"]] == [("B", "A")]
    (fig,) = extract_figures_opju(_blob(_token(1, None)))  # no X written: A would be drawn on A
    assert fig["curves"] == []
    assert [n["reason"] for n in fig["curve_sheet_omitted"]] == ["x_unproven"]


def _z_blob(*tokens: bytes) -> bytes:
    rec = _column_id_record(3, "C", "Y").replace(b"\x82\x01C", b"\x82\x02\x05C")
    z = rec.replace(b"\x83\x02\x21\x61", b"\x83\x02\x20\x61")
    return _blob(*tokens).replace(_column_id_record(3, "C", "Y", partner=1), z)


@pytest.mark.parametrize(
    ("plot", "x", "drawn", "reasons"),
    [
        (201, 1, [("A", "C")], []),  # an XY scatter: a Z column is drawn like any other
        (201, None, [], []),  # no X of its own: as before, not read
        (240, None, [], ["plot_3d_not_drawn"]),  # a 3D scatter: named, never C against A
        (243, 1, [], []),  # a contour: not decoded here
    ],
)
def test_a_z_column_is_drawn_on_an_xy_plot_only(
    plot: int, x: int | None, drawn: list[tuple[str, str]], reasons: list[str]
) -> None:
    table_blob = _z_blob()
    assert column_id_table(table_blob, opju_pages(table_blob)).z_ids == {3: ("WBook", "C")}
    figs = extract_figures_opju(_z_blob(curve_token(3, x, plot=plot)))
    assert [(c["x"], c["y"]) for f in figs for c in f["curves"]] == drawn
    assert [n["reason"] for f in figs for n in f.get("curve_sheet_omitted") or []] == reasons


def test_a_3d_plot_of_a_y_column_is_left_out_by_name() -> None:
    """F-1537: likelihood_profile Graph4 (type 240) was drawn flat, C against B."""
    (fig,) = extract_figures_opju(_blob(curve_token(3, 1, pair=b"\x20\x61", plot=240)))
    assert fig["curves"] == []
    assert [n["reason"] for n in fig["curve_sheet_omitted"]] == ["plot_3d_not_drawn"]


def test_curve_flags_an_x_its_record_names_and_only_then() -> None:
    """``xRecorded`` (A2, owner decision 2026-11-20): the frontend lets a
    curve's X beat its nearest-preceding-X rule only when the record itself
    names that X -- also when it equals the designated partner. The partner
    fallback used when the record writes no X field is NOT a recorded X."""
    recorded = extract_figures_opju(_blob(_token(3, 2)))[0]["curves"][0]
    assert recorded["x"] == "B" and recorded["xRecorded"] is True
    same = extract_figures_opju(_blob(_token(3, 1)))[0]["curves"][0]
    assert same["x"] == "A" and same["xRecorded"] is True
    fallback = extract_figures_opju(_blob(_token(3, None)))[0]["curves"][0]
    assert fallback["x"] == "A" and "xRecorded" not in fallback


def _with_column(x0: float, dx: float) -> bytes:
    """``_blob`` plus the storage header of column ``WBook_C`` carrying the interval (x0, dx)."""
    h = bytearray(header("WBook_C", kind=0x10, total=3, used=3, size=8))
    struct.pack_into("<d", h, 37, x0)
    struct.pack_into("<d", h, 45, dx)
    return bytes(1) + block(bytes(h))


_LINE = bytes.fromhex("8f01c883")  # the plot-type tag: 200 = line


def test_curve_with_no_x_column_is_drawn_against_row_numbers_not_a_column() -> None:
    """Record X id 0 = Origin's "Row Numbers" X (1..n, COM-read, F-483) for a column with the
    default interval (1, 1): the plain XY curve (plot type 200 line) is bound with an empty `x` and
    `xRows`, never against the designated partner column."""
    blob = _blob(_token(3, 0) + _LINE) + _with_column(1.0, 1.0)
    (curve,) = extract_figures_opju(blob)[0]["curves"]
    assert (curve["book"], curve["x"], curve["y"], curve["xRows"]) == ("WBook", "", "C", True)
    assert "xRecorded" not in curve and "xStart" not in curve and "xStep" not in curve


def test_curve_of_a_column_with_a_sampling_interval_carries_x0_and_dx() -> None:
    """F-484: the same plot of a column with an interval is drawn against x0 + i * dx (COM)."""
    blob = _blob(_token(3, 0) + _LINE) + _with_column(0.5, 0.25)
    (curve,) = extract_figures_opju(blob)[0]["curves"]
    assert (curve["xRows"], curve["xStart"], curve["xStep"]) == (True, 0.5, 0.25)


def test_curve_whose_interval_cannot_be_read_is_never_drawn_on_row_numbers() -> None:
    """No storage header for the column (or an unusable pair): left out with its own reason."""
    fig = extract_figures_opju(_blob(_token(3, 0) + _LINE))[0]
    assert fig["curves"] == []
    assert [n["reason"] for n in fig["curve_sheet_omitted"]] == ["x_interval_unread"]
    zero = extract_figures_opju(_blob(_token(3, 0) + _LINE) + _with_column(1.0, 0.0))[0]
    assert zero["curves"] == []
    assert [n["reason"] for n in zero["curve_sheet_omitted"]] == ["x_interval_unread"]


def test_row_number_curve_of_no_proven_line_type_stays_left_out() -> None:
    """A plot type this does not read as line / scatter / line + symbol (here: no style tag at all,
    as Graph32 layer 2's plot type 219) is not drawn as a line on row numbers."""
    fig = extract_figures_opju(_blob(_token(3, 0)) + _with_column(1.0, 1.0))[0]
    assert fig["curves"] == []
    assert fig["curve_sheet_omitted"][0]["reason"] == "x_not_a_column"


def test_curve_whose_x_column_is_unknown_is_omitted() -> None:
    figs = extract_figures_opju(_blob(_token(3, 77)))
    assert figs[0]["curves"] == []
    assert figs[0]["curve_sheet_omitted"][0]["reason"] == "x_column_unknown"


# ── offset 38 bit 0x40: the plot is shown ─────────────────────────────────────


def _hide(tok: bytes, pair: bytes = b"\x21\x21") -> bytes:
    """The same record with Origin's "hidden" form of the offset-37/38 pair."""
    return tok.replace(b"\x21\x61", pair)


def test_token_hidden_reads_offset_38() -> None:
    tok = _token(3, 2)
    assert not token_hidden(tok, TOKEN_TAG_POS)  # 21 61: shown
    assert token_hidden(_hide(tok), TOKEN_TAG_POS)  # 21 21: hidden
    assert token_hidden(_hide(tok, b"\x30\x21"), TOKEN_TAG_POS)  # a hidden Y-error plot
    assert token_x_id(_hide(tok), TOKEN_TAG_POS) == 2  # the X still decodes
    # fail closed: no X field, or any other byte, is not "hidden"
    assert not token_hidden(_token(3, None), TOKEN_TAG_POS)
    assert not token_hidden(_hide(tok, b"\x21\x60"), TOKEN_TAG_POS)
    assert not token_hidden(_hide(tok, b"\x21\x01"), TOKEN_TAG_POS)
    # offset 38 = 21 without its corpus partner byte at 37 is not "hidden"
    assert not token_hidden(_hide(tok, b"\x00\x21"), TOKEN_TAG_POS)
    assert not token_hidden(_hide(tok, b"\x61\x21"), TOKEN_TAG_POS)


def _omitted_all(fig: dict[str, Any]) -> list[tuple[str, str, str, str]]:
    return [(n["book"], n["x"], n["y"], n["reason"]) for n in fig.get("curve_sheet_omitted") or []]


def test_hidden_plot_is_left_out_and_diagnosed_not_dropped() -> None:
    """Graph3 shape: a shown and a hidden plot of one book in one layer."""
    recs = (
        _column_id_record(1, "A", "X")
        + _column_id_record(2, "B", "X")
        + _column_id_record(3, "C", "Y", partner=1)
        + _column_id_record(4, "D", "Y", partner=1)
    )
    layer = _layer_bytes(0.0, 9.0, 0.0, 1000.0, 200.0, 0x03, r"\l(1) %(1)")
    blob = (
        _MAGIC
        + _opju_page_header("WBook")
        + recs
        + _opju_page_header("Graph1")
        + layer
        + _hide(_token(3, 2))
        + _token(4, 2)
    )
    fig = extract_figures_opju(blob)[0]
    assert [(c["book"], c["x"], c["y"]) for c in fig["curves"]] == [("WBook", "B", "D")]
    # the hidden one keeps its full binding, so it can still be shown on request
    assert _omitted_all(fig) == [("WBook", "B", "C", HIDDEN_IN_ORIGIN)]


def test_hidden_wins_over_another_omission_reason() -> None:
    fig = extract_figures_opju(_blob(_hide(_token(3, 77))))[0]
    assert fig["curves"] == []
    assert _omitted_all(fig)[0][3] == HIDDEN_IN_ORIGIN  # not x_column_unknown


def test_an_id_another_token_shows_stays_drawn() -> None:
    """Fail closed: when the layer also holds a shown token of the same column
    (Origin plots a column twice, one copy hidden), the curve is still drawn."""
    fig = extract_figures_opju(_blob(_hide(_token(3, 2)), _token(3, 2)))[0]
    assert [(c["book"], c["x"], c["y"]) for c in fig["curves"]] == [("WBook", "B", "C")]
    assert _omitted_all(fig) == []


def test_a_shown_duplicate_under_another_id_unhides_the_kept_curve() -> None:
    """Fail closed across ids: two ids that bind the same (book, Y, sheet)
    collapse to one curve (Absorption-D3 Graph1 layer 2: six ``CuSCH3vac B``
    plots, three hidden). When the first is hidden and a later one is shown,
    the curve keeps its own reason, not ``hidden_in_origin`` -- so a shown
    plot is never reported hidden and its loss stays ``curve_sheet_unresolved``."""
    recs = (
        _column_id_record(1, "A", "X")
        + _column_id_record(2, "B", "X")
        + _column_id_record(3, "C", "Y", partner=1)
        + _column_id_record(5, "C", "Y", partner=1)
    )
    layer = _layer_bytes(0.0, 9.0, 0.0, 1000.0, 200.0, 0x03, r"\l(1) %(1)")
    head = _MAGIC + _opju_page_header("WBook") + recs + _opju_page_header("Graph1") + layer
    for toks in (_hide(_token(3, 2)) + _token(5, 2), _token(5, 2) + _hide(_token(3, 2))):
        fig = extract_figures_opju(head + toks)[0]
        assert [n[3] for n in _omitted_all(fig)] == ["sheet_unknown"]
        figs, _ = assess_origin_figures([fig], container="opju")
        assert "curve_sheet_unresolved" in figs[0]["fidelity"]["omissions"]
    both = extract_figures_opju(head + _hide(_token(3, 2)) + _hide(_token(5, 2)))[0]
    assert [n[3] for n in _omitted_all(both)] == [HIDDEN_IN_ORIGIN]


def test_fidelity_reports_hidden_plots_as_recovered_not_unresolved() -> None:
    hidden = {"book": "B1", "x": "A", "y": "C", "recorded": "B1", "reason": HIDDEN_IN_ORIGIN}
    other = {**hidden, "y": "D", "reason": "sheet_unknown"}
    curves = [{"book": "B1", "x": "A", "y": "E"}]
    figs, _ = assess_origin_figures(
        [{"name": "G1", "curves": curves, "curve_sheet_omitted": [hidden]}], container="opju"
    )
    assert "curve_visibility" in figs[0]["fidelity"]["recovered"]
    assert "curve_sheet_unresolved" not in figs[0]["fidelity"]["omissions"]
    figs, _ = assess_origin_figures(
        [{"name": "G1", "curves": curves, "curve_sheet_omitted": [hidden, other]}],
        container="opju",
    )
    assert "curve_sheet_unresolved" in figs[0]["fidelity"]["omissions"]


# ── realdata anchors (Origin 2026b COM, 2026-11-15) ───────────────────────────

_RISE = "origin/public/MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju"
_SOP = "origin/public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
_RES = "origin/public/MoeidJZ_OriginPro-Py-codes/Sample_OriginPro_ResonatorData.opju"
_FIG4 = "origin/public/cropsinsilico_GRN_Model/Figure4.opju"


def _layer(corpus_dir: Path, rel: str, page: str, layer: int) -> dict[str, Any]:
    path = corpus_dir / rel
    if not path.is_file():
        pytest.skip(f"{rel} not present")
    got = [
        f
        for f in extract_figures_opju(path.read_bytes())
        if (f["name"], f["layer"]) == (page, layer)
    ]
    assert len(got) == 1
    return got[0]


def _omitted(fig: dict[str, Any]) -> list[tuple[str, str, str]]:
    return [(n["book"], n["y"], n["reason"]) for n in fig.get("curve_sheet_omitted") or []]


@pytest.mark.realdata
def test_realdata_rise_time_report_pages_are_not_books(corpus_dir: Path) -> None:
    """Origin plots ``Book56_*`` / ``Book31_B@15`` here, never a ``Residual*``."""
    path = corpus_dir / _RISE
    if not path.is_file():
        pytest.skip(f"{_RISE} not present")
    figs = extract_figures_opju(path.read_bytes())
    books = {c["book"] for f in figs for c in f["curves"]}
    books |= {n["book"] for f in figs for n in f.get("curve_sheet_omitted") or []}
    assert not any(str(b).startswith("Residual") for b in books)
    g66 = _layer(corpus_dir, _RISE, "Graph66", 1)
    # Origin plots Book56_B@3, C, D, E and B@5 here. B@5 is placed by the
    # second sheet signal (opju_sheet_signals); D and B@3 are written with
    # 2-byte id chunks (opju_curve_token), all three COM-identical. E is a
    # Y-error-bar plot (COM GetPlotType 231) and C the 233 X-error bar, not
    # curves (opju_plot_gates); C's X-error record (code 06 in its name
    # field) is in the id table since F-121, so both decorate D.
    got = [(c["book"], c["y"]) for c in g66["curves"]]
    assert got == [("Book56", "D"), ("Book56@3", "B"), ("Book56@5", "B")]
    assert _omitted(g66) == [("Book56", "C", "error_bar_plot"), ("Book56", "E", "error_bar_plot")]
    axes = {n["y"]: (n["axis"], n["decorates"]) for n in g66["curve_sheet_omitted"]}
    assert axes == {"C": ("x", "D"), "E": ("y", "D")}


@pytest.mark.realdata
def test_realdata_resonator_rawandfit_plots_against_k_and_l(corpus_dir: Path) -> None:
    fig = _layer(corpus_dir, _RES, "RawAndFit", 2)
    got = {(c["y"], c["x"]) for c in fig["curves"]}
    assert {("N", "K"), ("P", "L")} <= got  # Origin: S2136_K / S2136_L


@pytest.mark.realdata
def test_realdata_row_number_plot_is_drawn_against_row_numbers(corpus_dir: Path) -> None:
    fig = _layer(corpus_dir, _SOP, "Graph72", 1)  # Origin: X = Row Numbers (F-483)
    assert [(c["x"], c["xRows"]) for c in fig["curves"]] == [("", True)] * len(fig["curves"]) != []
    assert not _omitted(fig)
    g73 = _layer(corpus_dir, _SOP, "Graph73", 1)  # token X = A@5, as Origin
    assert {c["x"] for c in g73["curves"]} == {"A"}


@pytest.mark.realdata
def test_realdata_numeric_x_column_now_binds(corpus_dir: Path) -> None:
    """Origin: Graph1 plots Book1_C/E/F/H against Book1_B. ``B`` is a Numeric-
    format column, so its id record had no field-walk form and the curves were
    omitted (``x_column_unknown``); ``opju_column_fixed`` reads it (2026-11-15),
    and every curve binds Origin's own X."""
    fig = _layer(corpus_dir, _FIG4, "Graph1", 1)
    assert {(c["y"], c["x"]) for c in fig["curves"]} == {
        ("C", "B"),
        ("E", "B"),
        ("F", "B"),
        ("H", "B"),
    }
    assert _omitted(fig) == []


_HC2 = "origin/Hc2 data.opju"


@pytest.mark.realdata
def test_realdata_hc2_hidden_raw_lockin_plots_are_left_out(corpus_dir: Path) -> None:
    """Origin's own page preview of Graph3 draws the normalized ``AR/AT/AV``
    only; the raw ``E/G/I`` plots are hidden there (offset 38 ``21``) and were
    shown, byte-identical but for that byte, in the earlier ``hc2convert``
    save (``docs/origin_re/curve_visibility.md``)."""
    g3 = _layer(corpus_dir, _HC2, "Graph3", 1)
    assert [(c["x"], c["y"]) for c in g3["curves"]] == [("AQ", "AR"), ("AS", "AT"), ("AU", "AV")]
    assert [(b, y, r) for b, _x, y, r in _omitted_all(g3)] == [
        ("A6221LockinD2", y, HIDDEN_IN_ORIGIN) for y in ("E", "G", "I")
    ]
    assert g3["legend_labels"] == ["Nb", "Nb/Al", "Nb/Au"]  # Origin's legend
    g1 = _layer(corpus_dir, _HC2, "Graph1", 1)  # COM-identical: every plot shown
    assert [c["y"] for c in g1["curves"]] == ["E", "G", "I"]
    assert _omitted_all(g1) == []


_XVALS = (
    Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W46", str(Path.home() / "origin_specimens_w46")))
    / "plot_xvals"
    / "plot_xvals.json"
)


@pytest.mark.realdata
def test_realdata_row_number_x_is_one_to_n_as_origin_reads_it(corpus_dir: Path) -> None:
    """COM (`DataPlot::GetDataPoints`, tools/plot_corpus/plot_xvals_oracle.py): the plot of 6C_CC
    draws x = 1, 2, ..., n for the n rows of its column -- the number the apply gives it
    (`lib/originRowNumbers`), not the 0-based index the importer keeps as the book's X."""
    if not _XVALS.is_file():
        pytest.skip("plot_xvals read-back not present")
    got = json.loads(_XVALS.read_text(encoding="utf-8"))["SOP_meas.opju:6C_CC"]
    fig = _layer(corpus_dir, _SOP, "6C_CC", 1)
    (curve,) = fig["curves"]
    assert curve["x"] == "" and curve["xRows"] is True
    (plot,) = got
    assert (plot["x0"], plot["x1"]) == ("1", "2")
    assert int(plot["xn"]) == int(plot["n"])
    assert plot["dataset"] == f"{curve['book']}_{curve['y']}"


@pytest.mark.realdata
def test_realdata_every_row_number_curve_matches_origins_read_back(corpus_dir: Path) -> None:
    """All 59 curves bound against row numbers (SOP_meas, BET), each read back from Origin with
    ``GetDataPoints`` (n, first two, last X): x = 1..n, or the layer's range, and no interval."""
    from quantized.io.origin_project import read_origin_books
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
    from quantized.io.origin_project.opju_blocks import find_headers
    from quantized.io.origin_project.opju_column_interval import column_interval

    if not _XVALS.is_file():
        pytest.skip("plot_xvals read-back not present")
    readback = json.loads(_XVALS.read_text(encoding="utf-8"))
    files = {
        "SOP_meas.opju": corpus_dir / _SOP,
        "BET.opju": next(
            (corpus_dir / "origin" / "public").glob("**/reference_opju/BET.opju"), None
        ),
    }
    checked = 0
    for key, project in files.items():
        if project is None or not project.is_file():
            continue
        raw = project.read_bytes()
        figs, _ = origin_figures_and_fidelity(raw, ".opju", read_origin_books(project))
        headers = {h.name: h for h in find_headers(raw)}
        pages = [v for k, v in readback.items() if k.startswith(key + ":") and isinstance(v, list)]
        for fig in figs:
            for c in fig["curves"]:
                if not c.get("xRows"):
                    continue
                base, _, sheet = c["book"].partition("@")
                name = f"{base}_{c['y']}" + (f"@{sheet}" if sheet else "")
                h = headers[name]
                assert column_interval(raw, h) == (1.0, 1.0) and "xStart" not in c
                win = fig.get("row_range")
                first = win["from"] + 1 if win else 1
                last = win["to"] + 1 if win else h.used_rows
                plots = [
                    p
                    for page in pages
                    for p in page
                    if p["layer"] == (fig.get("layer") or 1) - 1
                    and p["dataset"] == name
                    and p.get("xof", "").startswith("_")
                    and "n" in p
                ]
                if not plots:
                    continue  # a page this read-back did not cover
                assert any(
                    (float(p["x0"]), float(p["x1"]), float(p["xn"]), int(p["n"]))
                    == (first, first + 1, last, last - first + 1)
                    for p in plots
                ), (fig["name"], c["book"], c["y"])
                checked += 1
    if not checked:
        pytest.skip("no row-number curve covered by the read-back")
    assert checked == 59


def _unknown_x_blob(with_dotted_column: bool) -> bytes:
    """A curve whose record X id (77) and designated partner (77) name NO column of the id table."""
    recs = _column_id_record(1, "A", "Y") + _column_id_record(3, "C", "Y", partner=77)
    layer = _layer_bytes(0.0, 9.0, 0.0, 1000.0, 200.0, 0x03, r"\l(1) %(1)")
    dotted = bytes(1) + block(header("WBook_Wavelengthnm.", kind=0x10, total=3, used=3, size=8))
    return (
        _MAGIC
        + _opju_page_header("WBook")
        + recs
        + (dotted if with_dotted_column else b"")
        + _opju_page_header("Graph1")
        + layer
        + _token(3, 77)
    )


def test_curve_whose_x_is_a_column_the_reader_cannot_import_is_left_out() -> None:
    """F-485: ``reaction kinetics 500mM.opju`` Graph2: the X (``Wavelength nm.``, a name the header
    grammar rejects) is not imported, and the fallback X (the book's first column) is a wrong X."""
    fig = extract_figures_opju(_unknown_x_blob(True))[0]
    assert fig["curves"] == []
    assert [n["reason"] for n in fig["curve_sheet_omitted"]] == ["x_column_not_imported"]


def test_an_unknown_x_id_without_a_skipped_dotted_column_keeps_its_old_binding() -> None:
    """The rule needs the evidence (a skipped dotted column of the book): nothing else moves."""
    (curve,) = extract_figures_opju(_unknown_x_blob(False))[0]["curves"]
    assert (curve["book"], curve["y"]) == ("WBook", "C")
