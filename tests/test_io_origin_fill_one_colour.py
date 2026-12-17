"""A line filled between itself and a later plot in ONE colour: ``LineFillArea`` 8 (ledger F-1361).

Origin draws the band of a confidence interval and the cells of ``sm_prediction_transition`` this
way. The record signature (byte 28 bit 1, byte 30 bit 0x40, byte 85 bit 0x08, byte 84 bit 0x10
clear) was read off Origin's own ``LineFillArea`` of controlled specimens
(``fill_between_w35.py``) and judged on 118 mode-8 plots of 13 projects. Synthetic shapes run in CI,
the ``realdata`` anchors read the corpus in place.
"""

from __future__ import annotations

import struct

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, style_fields
from quantized.io.origin_project.curve_style_fill_between import (
    fill_between_fields,
    fill_between_mode,
    is_fill_between,
)
from quantized.io.origin_project.fidelity import assess_origin_figures
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

real = pytest.mark.realdata


def _record(
    *,
    kind: int = 200,
    b28: int = 2,
    b30: int = 0x50,
    b84: int = 0,
    b85: int = 137,
    colour: int = 0x01DDD1BF,
    own: bool = False,
    own_tr: int = 0,
    line_tr: int = 0,
) -> bytes:
    rec = bytearray(519)
    rec[76], rec[28], rec[30], rec[84], rec[85] = kind, b28, b30, b84, b85
    struct.pack_into("<I", rec, 194, colour)
    rec[157] = 14 if own else 12  # the own-transparency flag of this mode is bit 1 of byte 157
    rec[286], rec[156] = own_tr, line_tr
    return bytes(rec)


def test_the_signature_is_mode_8_and_not_mode_9() -> None:
    assert fill_between_mode(_record()) == 8
    assert fill_between_mode(_record(b30=0x48)) == 8  # the trans book's own base bits
    assert fill_between_mode(_record(b84=0x10)) == 9  # the two-colour mode keeps its signature
    assert not is_fill_between(_record())  # `is_fill_between` is still mode 9 (F-950's census)


@pytest.mark.parametrize(
    "rec",
    [
        _record(b28=0),  # no fill area
        _record(b85=129),  # lfa 7 shares byte 30 = 80 but not byte 85
        _record(b30=0x10),  # lfa 1, 10, 11, 12: the fill to the layer
        _record(kind=203),  # a column's bytes mean other things
        _record(b28=1),  # drop lines only
    ],
)
def test_other_records_are_not_mode_8(rec: bytes) -> None:
    assert fill_between_mode(rec) is None


def test_one_colour_both_sides_and_its_opacity() -> None:
    out = fill_between_fields(_record(), ORIGIN_PALETTE)
    assert out == {"fillBetween": {"above": "#BFD1DD", "below": "#BFD1DD", "alpha": 1.0}}
    own = fill_between_fields(_record(own=True, own_tr=128), ORIGIN_PALETTE)["fillBetween"]
    assert own["alpha"] == 0.5
    line = fill_between_fields(_record(line_tr=128), ORIGIN_PALETTE)["fillBetween"]
    assert line["alpha"] == 0.5  # a fill that follows the line takes the line's transparency


def test_an_automatic_colour_claims_nothing_and_the_notice_stays() -> None:
    rec = _record(colour=0xFFFFFFF7)
    assert fill_between_fields(rec, ORIGIN_PALETTE) == {}
    assert style_fields(rec).get("lineFillNotDrawn") is True


def test_a_drawn_fill_is_not_the_notice() -> None:
    out = style_fields(_record())
    assert "fillBetween" in out and "lineFillNotDrawn" not in out


_TRANS = "Linfeng12321_evidence-sufficiency-storage-decision-support/figures/sm"


@real
def test_realdata_trans_figure_fills_each_cell_between_its_two_lines() -> None:
    path = origin_corpus_dir() / "public" / _TRANS / "sm_prediction_transition_changed.opju"
    if not has_project(path):
        pytest.skip("corpus absent")
    raw = path.read_bytes()
    prim, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=prim
    )
    curves = next(f for f in figs if f["name"] == "Figure")["curves"]
    banded = [c for c in curves if "fillBetween" in c]
    assert len(curves) == 32 and len(banded) == 16  # the 16 upper lines of the 4 x 4 cells
    assert all(c["fillBetween"]["above"] == c["fillBetween"]["below"] for c in banded)
    assert banded[0]["fillBetween"]["above"] == "#BFD1DD"  # Origin's saved picture: cell 1 1
    assert all(not c.get("lineFillNotDrawn") for c in curves)


@real
def test_realdata_the_signature_is_118_plots_of_thirteen_projects() -> None:
    """The census behind F-1361: every ``.opju`` of the corpus (generated specimens are not read);
    Origin's own ``LineFillArea`` read back 118 plots as 8 in exactly these projects and 0
    elsewhere."""
    from collections import Counter

    from quantized.io.origin_project.opju_figure_curves import CURVE_TOKEN
    from quantized.io.origin_project.opju_style_record import opju_style_record

    path = origin_corpus_dir() / "public" / _TRANS / "sm_prediction_transition_changed.opju"
    if not has_project(path):
        pytest.skip("corpus absent")
    hits: Counter[str] = Counter()
    for p in sorted(origin_corpus_dir().rglob("*.opju")):
        if {"generated", "_baselines", "specimens"} & set(p.parts):
            continue
        b = p.read_bytes()
        for m in CURVE_TOKEN.finditer(b):
            rec = opju_style_record(b, m.start() + 3)
            if rec is not None and fill_between_mode(rec) == 8:
                hits[p.name] += 1
    assert hits == {
        "cleaned_data.opju": 2,
        "sm_pair_changed.opju": 6,
        "sm_pair_unchanged.opju": 6,
        "sm_prediction_transition_changed.opju": 16,
        "sm_prediction_transition_unchanged.opju": 16,
        "sm_rule_explanation_coverage.opju": 3,
        "sm_target_reference_phi.opju": 9,
        "sm_target_reference_qwen.opju": 9,
        "sm_target_reference_smol.opju": 9,
        "sm_temporal_pairs.opju": 6,
        "sm_X6_extraction.opju": 2,
        "SOP_meas.opju": 16,
        "XPS_in_situ.opju": 18,
    }


def _curve(book: str = "Book1", y: str = "B", **extra: object) -> dict[str, object]:
    return {"book": book, "y": y, "style": "line", **extra}


def test_a_band_the_canvas_cannot_draw_says_so() -> None:
    from quantized.io.origin_project.curve_style_fill_between import fill_between_undrawn

    band = {"above": "#BFD1DD", "below": "#BFD1DD", "alpha": 1.0, "offset": 0}
    same = {"curves": [_curve(fillBetween=band), _curve()]}
    assert not fill_between_undrawn(same)
    # sm_*: one book per plot, the band's partner is in another book (F-1380: drawn)
    assert not fill_between_undrawn({"curves": [_curve(fillBetween=band), _curve("Book2")]})
    # XPS_in_situ: several books, the band's partner is in its own book (F-1430: drawn)
    xps = [_curve(fillBetween=band), _curve(), _curve("Book2")]
    assert not fill_between_undrawn({"curves": xps})
    # a band naming its partner is drawn when that plot is there, wherever it sits in the list
    named = {**band, "partner": {"book": "Book1", "y": "E"}}
    before = [_curve(), _curve(y="E"), _curve(fillBetween=named)]
    assert not fill_between_undrawn({"curves": before})
    assert fill_between_undrawn({"curves": [_curve(fillBetween=named), _curve(y="F")]})
    assert fill_between_undrawn({**same, "curve_sheet_omitted": [{"reason": "x"}]})
    assert fill_between_undrawn({"curves": [_curve(fillBetween=band)]})  # no plot after it
    assert fill_between_undrawn({"curves": [_curve(fillBetween={**band, "offset": 2}), _curve()]})
    assert fill_between_undrawn({"curves": [_curve(fillBetween=band, rowFilter="x"), _curve("B2")]})
    assert not fill_between_undrawn({"curves": [_curve(), _curve("Book2")]})  # no band at all


def test_the_fidelity_names_the_undrawn_band() -> None:
    band = {"above": "#BFD1DD", "below": "#BFD1DD", "alpha": 1.0, "offset": 0}
    xps = [_curve(fillBetween=band), _curve(y="C"), _curve("Book2")]
    fig = {"name": "Figure", "layer": 1, "curves": [_curve(fillBetween=band)]}  # no plot after it
    (page,), _ = assess_origin_figures([fig], container="opju")
    assert "line_fill_not_drawn" in page["fidelity"]["omissions"]
    one_book = [_curve(fillBetween=band), _curve()]
    for curves in (one_book, [_curve(fillBetween=band), _curve("Book2")], xps):
        ok = {"name": "G", "layer": 1, "curves": curves}
        (page2,), _ = assess_origin_figures([ok], container="opju")
        assert "line_fill_not_drawn" not in page2["fidelity"]["omissions"]


def test_a_band_names_the_plot_even_where_the_layer_plots_a_column_twice() -> None:
    """XPS_in_situ per book: measured B, peak C, background E, peak D, E again, E again, envelope F
    (Origin's own plot list, COM-read). The curve list holds E once, so D's "next plot" counted in
    it is F; the band names E (F-1430)."""
    from quantized.io.origin_project.opju_fill_offset import link_fill_partners

    plots = [("Book8", y, "") for y in "BCEDEEF"]
    keys = list(dict.fromkeys(plots))  # one curve per first occurrence
    curves: list[dict[str, object]] = [
        {"book": b, "y": y, **({"fillBetween": {"offset": 0}} if y in "CD" else {})}
        for b, y, _ in keys
    ]
    link_fill_partners(curves, plots)
    named = {c["y"]: c["fillBetween"]["partner"] for c in curves if "fillBetween" in c}  # type: ignore[index]
    assert named == {"C": {"book": "Book8", "y": "E"}, "D": {"book": "Book8", "y": "E"}}
    # an explicit offset counts plots, repeats included: D with offset 3 counts the two repeats and
    # fills to the envelope
    curves[3]["fillBetween"] = {"offset": 3}
    link_fill_partners(curves, plots)
    assert curves[3]["fillBetween"]["partner"] == {"book": "Book8", "y": "F"}  # type: ignore[index]
    # a target past the last plot names none; a sheet-bound plot names its sheet's pseudo-book
    last = [("B1", "B", ""), ("B1", "C", "B1@2")]
    cs: list[dict[str, object]] = [{"book": "B1", "y": "B", "fillBetween": {"offset": 1}}, {}]
    link_fill_partners(cs, last)
    assert cs[0]["fillBetween"]["partner"] == {"book": "B1@2", "y": "C"}  # type: ignore[index]
    cs2: list[dict[str, object]] = [{"book": "B1", "y": "B"}, {"fillBetween": {"offset": 0}}]
    link_fill_partners(cs2, last)
    assert "partner" not in cs2[1]["fillBetween"]  # type: ignore[operator]


@real
def test_realdata_xps_in_situ_bands_fill_to_the_background_and_are_drawn() -> None:
    """Br_3d / Bi_4f / Cl_2p: three books per page, 2 bands each (C and D) naming the background E,
    as Origin's own plot list (7 plots per book, COM) and its exported picture show (F-1430)."""
    path = (
        origin_corpus_dir() / "public" / "zhichaojin357-ctrl_ResearchDataOriginPipeline"
        / "templates" / "origin_styles" / "reference_opju" / "XPS_in_situ.opju"
    )
    if not has_project(path):
        pytest.skip("corpus absent")
    raw = path.read_bytes()
    prim, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=prim
    )
    assert {f["name"] for f in figs} == {"Br_3d", "Bi_4f", "Cl_2p"}
    for fig in figs:
        banded = [c for c in fig["curves"] if "fillBetween" in c]
        assert [c["y"] for c in banded] == ["C", "D"] * 3
        assert all(c["fillBetween"]["partner"] == {"book": c["book"], "y": "E"} for c in banded)
        assert "line_fill_not_drawn" not in fig["fidelity"]["omissions"]
