"""Positioned Origin annotation marks (``annotation_marks``): the fraction→data
formula, both containers' position decode, and the live-COM oracle.

The coordinate model (see ``io/origin_project/annotation_marks.py``): a text
object stores its box top-left corner as two LE float64 layer-fractions,
``x1 = x_from + frac_a * (x_to - x_from)`` and ``y1 = y_to - frac_b *
(y_to - y_from)`` (y measured from the TOP). The realdata suite checks every
instance the COM capturer recorded (``ground_truth/<stem>/annotations.json``,
fields ``x1``/``y1`` — the box corner, NOT the ``x``/``y`` anchor) across
both containers: hc2convert.opj Graph1/2/3 and Hc2 data.opju Graph1/2.
"""

from __future__ import annotations

import json
import math
import struct
from typing import Any

import pytest

from opju_text_builder import text_object
from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.annotation_marks import (
    build_mark,
    frac_to_data,
    opj_text_fractions,
    record_fractions,
)
from quantized.io.origin_project.figures import extract_figures
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opju_figure_text import routed_figure_text
from quantized.io.origin_project.opju_text_records import text_records

_TD = origin_corpus_dir()

# ── the confirmed fraction→data formula (values from the COM oracle) ─────────


def test_frac_to_data_matches_oracle_graph1() -> None:
    x, y = frac_to_data(0.0574162679425837, -0.0829323521086894, -6.0, 6.0, -0.05, 0.45)
    assert x == pytest.approx(-5.3110, abs=1e-4)
    assert y == pytest.approx(0.4915, abs=1e-4)


def test_frac_to_data_matches_oracle_graph2() -> None:
    x, y = frac_to_data(0.0407837776258829, -0.0611378431927540, -6.0, 6.0, -7.5, 7.5)
    assert x == pytest.approx(-5.5106, abs=1e-4)
    assert y == pytest.approx(8.4171, abs=1e-4)


def test_frac_to_data_y_measured_from_top() -> None:
    # frac_b = 0 pins the box top at y_to; frac_b = 1 at y_from.
    assert frac_to_data(0.0, 0.0, 0.0, 10.0, 0.0, 100.0) == (0.0, 100.0)
    assert frac_to_data(1.0, 1.0, 0.0, 10.0, 0.0, 100.0) == (10.0, 0.0)


# ── .opj: fraction doubles at header payload offsets 19/27 ───────────────────


def _opj_text_header_payload(frac_a: float, frac_b: float) -> bytes:
    payload = bytearray(133)
    struct.pack_into("<d", payload, 19, frac_a)
    struct.pack_into("<d", payload, 27, frac_b)
    payload[70:75] = b"Text\x00"
    return bytes(payload)


def test_opj_text_fractions_reads_offsets_19_27() -> None:
    assert opj_text_fractions(_opj_text_header_payload(0.25, -0.08)) == (0.25, -0.08)


def test_opj_text_fractions_rejects_implausible_doubles() -> None:
    assert opj_text_fractions(_opj_text_header_payload(math.nan, 0.1)) is None
    assert opj_text_fractions(_opj_text_header_payload(0.1, 1e300)) is None
    assert opj_text_fractions(b"\x00" * 20) is None  # too short


# ── .opju: the position in the unpacked header (record_fractions) ───────────


def _record(**kw: Any) -> Any:
    raw = text_object("Text", "Peak", kw.pop("a", 0.1), kw.pop("b", 0.2), **kw)
    return text_records(raw, 0, len(raw))[0]


def test_record_fractions_reads_a_visible_unrotated_layer_corner() -> None:
    assert record_fractions(_record(a=0.0574, b=-0.0829)) == (0.0574, -0.0829)
    assert record_fractions(_record(anchor=0, halign=0)) == (0.1, 0.2)


@pytest.mark.parametrize(
    "kw",
    [
        {"attach": 1},  # page fractions (F-359)
        {"attach": 2},  # data units
        {"rot": 900},  # a rotated object's pair is the corner of a box that runs up
        {"hidden": True},
        {"anchor": 4},  # the field is the top-centre, not the corner
        {"anchor": 0, "halign": 1},
    ],
)
def test_record_fractions_is_none_unless_the_pair_is_a_layer_fraction_corner(
    kw: dict[str, Any],
) -> None:
    assert record_fractions(_record(**kw)) is None


def test_record_fractions_rejects_implausible_doubles() -> None:
    assert record_fractions(_record(a=1e300)) is None


# ── build_mark: one mark per OBJECT, multi-line preserved, cleaned ───────────


def test_build_mark_joins_multiline_and_converts() -> None:
    mark = build_mark(
        (0.5, 0.25), ["Field applied in-plane", "T = 1.3 K"], 0.0, 10.0, 0.0, 100.0
    )
    assert mark == {"text": "Field applied in-plane\nT = 1.3 K", "x": 5.0, "y": 75.0}


def test_build_mark_drops_noise_and_empty() -> None:
    assert build_mark((0.5, 0.5), [], 0.0, 1.0, 0.0, 1.0) is None
    assert build_mark(None, ["Real text"], 0.0, 1.0, 0.0, 1.0) is None  # no position: omit
    # internal storage noise and legend/auto-template lines never make a mark
    assert build_mark((0.5, 0.5), ["OriginStorage", "%(?Y)"], 0.0, 1.0, 0.0, 1.0) is None
    mark = build_mark((0.5, 0.5), ["SYSTEM", "Peak label"], 0.0, 1.0, 0.0, 1.0)
    assert mark is not None and mark["text"] == "Peak label"


def test_build_mark_decodes_richtext() -> None:
    mark = build_mark((0.0, 0.0), [r"\g(q) scan"], 0.0, 1.0, 0.0, 1.0)
    assert mark is not None and mark["text"] == "θ scan"


# ── synthetic .opj end-to-end (extract_figures) ──────────────────────────────


def _block(payload: bytes) -> bytes:
    return struct.pack("<I", len(payload)) + b"\n" + payload + b"\n"


def _zero() -> bytes:
    return struct.pack("<I", 0) + b"\n"


def _fig_window_header(name: str) -> bytes:
    payload = b"\x00\x00" + name.encode("latin1") + b"\x00"
    return _block(payload + b"\x00" * (160 - len(payload)))


def _fig_layer_block(x_from: float, x_to: float, y_from: float, y_to: float) -> bytes:
    payload = bytearray(240)
    payload[0:4] = bytes([0, 0, 0x1F, 0])
    struct.pack_into("<d", payload, 15, x_from)
    struct.pack_into("<d", payload, 23, x_to)
    struct.pack_into("<d", payload, 58, y_from)
    struct.pack_into("<d", payload, 66, y_to)
    return _block(bytes(payload))


def _fig_named_header(name: str, frac_a: float | None = None, frac_b: float | None = None) -> bytes:
    payload = bytearray(133)
    if frac_a is not None and frac_b is not None:
        struct.pack_into("<d", payload, 19, frac_a)
        struct.pack_into("<d", payload, 27, frac_b)
    nb = name.encode("latin1")
    payload[70 : 70 + len(nb)] = nb
    payload[70 + len(nb)] = 0
    return _block(bytes(payload))


def _fig_text_block(text: str) -> bytes:
    return _block(text.encode("latin1"))


def test_synthetic_opj_text_object_emits_positioned_mark() -> None:
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(-6.0, 6.0, -0.05, 0.45)
        + _fig_named_header("Text", 0.5, 0.25)
        + _fig_text_block("Field applied in-plane")
        + _fig_text_block("T = 1.3 K")
    )
    figs = extract_figures(blob)
    assert len(figs) == 1
    # both content lines group into ONE mark (one per text OBJECT), \n-joined
    assert figs[0]["annotation_marks"] == [
        {"text": "Field applied in-plane\nT = 1.3 K", "x": 0.0, "y": 0.325}
    ]
    # the flat annotations field is unchanged by the position decode
    assert figs[0]["annotations"] == ["Field applied in-plane", "T = 1.3 K"]


def test_synthetic_opj_undecodable_position_omits_mark_keeps_text() -> None:
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(0.0, 10.0, 0.0, 100.0)
        + _fig_named_header("Text", math.nan, 0.25)  # implausible: no position
        + _fig_text_block("Orphan label")
    )
    figs = extract_figures(blob)
    assert figs[0]["annotation_marks"] == []  # omitted, never guessed
    assert figs[0]["annotations"] == ["Orphan label"]  # text still ships


def test_synthetic_opj_axis_title_objects_never_mark() -> None:
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(0.0, 10.0, 0.0, 100.0)
        + _fig_named_header("YL", 0.5, 0.5)  # titles are positioned too — not marks
        + _fig_text_block("Intensity (arb. units)")
        + _fig_named_header("Text", 0.1, 0.2)
        + _fig_text_block("Peak label")
    )
    figs = extract_figures(blob)
    assert figs[0]["y_title"] == "Intensity (arb. units)"
    assert figs[0]["annotation_marks"] == [{"text": "Peak label", "x": 1.0, "y": 80.0}]


def test_synthetic_opj_two_text_objects_two_marks() -> None:
    blob = (
        b"CPYA 4.3380 188 W64 #\n"
        + _zero()
        + _fig_window_header("Graph1")
        + _fig_layer_block(0.0, 10.0, 0.0, 100.0)
        + _fig_named_header("Text", 0.1, 0.1)
        + _fig_text_block("First note")
        + _fig_named_header("Text1", 0.9, 0.9)
        + _fig_text_block("Second note")
    )
    figs = extract_figures(blob)
    assert figs[0]["annotation_marks"] == [
        {"text": "First note", "x": 1.0, "y": 90.0},
        {"text": "Second note", "x": 9.0, "y": 10.0},
    ]


# ── synthetic .opju end-to-end (routed_figure_text) ──────────────────────────


def _opju_text_object(name: str, text: str, pos: tuple[float, float] | None = None) -> bytes:
    """A CPYUA Text object in Origin's grammar (``opju_text_builder``). Anchor 0 writes the
    ``<tag> 01 80 <tlen>`` direct frame the routed scan reads; without a position the header is
    left out (no unpacked record)."""
    raw = text_object(name, text, *(pos or (0.0, 0.0)), anchor=0)
    if pos is not None:
        return raw
    return raw[raw.index(bytes([0x8A, 0x01, 0x10, 0x83])) :]  # no header block


def test_synthetic_opju_positioned_text_object_emits_mark() -> None:
    b = bytes(16) + _opju_text_object(
        "Text", "Field applied in-plane\r\nT = 1.3 K", pos=(0.5, 0.25)
    )
    routed = routed_figure_text(b, 0, len(b), axes=(-6.0, 6.0, -0.05, 0.45))
    assert routed is not None
    assert routed.annotation_marks == [
        {"text": "Field applied in-plane\nT = 1.3 K", "x": 0.0, "y": 0.325, "font": 22}
    ]
    # + the record's own font, in points of the page (F-471)
    # the flat annotations list still splits per line, exactly as before
    assert routed.annotations == ["Field applied in-plane", "T = 1.3 K"]


def test_synthetic_opju_text_without_position_field_is_text_only() -> None:
    b = bytes(16) + _opju_text_object("Text", "Floating note")
    routed = routed_figure_text(b, 0, len(b), axes=(0.0, 1.0, 0.0, 1.0))
    assert routed is not None
    assert routed.annotations == ["Floating note"]
    assert routed.annotation_marks == []  # omitted, never guessed


def test_synthetic_opju_no_axes_yields_no_marks() -> None:
    b = bytes(16) + _opju_text_object("Text", "A note", pos=(0.5, 0.5))
    routed = routed_figure_text(b, 0, len(b))
    assert routed is not None and routed.annotation_marks == []


# ── the COM oracle: all captured instances, both containers, 0 mismatches ────


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("stem", "source", "extractor"),
    [
        ("hc2convert", "hc2convert.opj", extract_figures),
        ("Hc2 data", "Hc2 data.opju", extract_figures_opju),
    ],
)
def test_realdata_annotation_positions_match_com_oracle(stem, source, extractor) -> None:
    """Every oracle instance (5 total: hc2convert Graph1/2/3, Hc2 data
    Graph1/2) must have exactly ONE decoded mark on the same-named figure
    with the oracle's text (``\\r\\n`` → ``\\n``) at the oracle's ``x1``/
    ``y1`` box corner. Measured residuals are ≤ 6e-17; the tolerance leaves
    headroom for the oracle's own float round-trips only."""
    oracle_path = _TD / "specimens" / "ground_truth" / stem / "annotations.json"
    src = _TD / source
    if not (oracle_path.exists() and src.exists()):
        pytest.skip("local Origin corpus/oracle not present")
    oracle = json.loads(oracle_path.read_text(encoding="utf-8"))
    figs = extractor(src.read_bytes())
    checked = 0
    for graph, anns in oracle.items():
        marks = [m for f in figs if f["name"] == graph for m in f["annotation_marks"]]
        for a in anns:
            want_text = a["text"].replace("\r\n", "\n")
            hits = [
                m
                for m in marks
                if m["text"] == want_text
                and abs(m["x"] - a["x1"]) < 1e-6
                and abs(m["y"] - a["y1"]) < 1e-6
            ]
            assert len(hits) == 1, (
                f"{stem}/{graph}: expected exactly one mark at "
                f"({a['x1']:.4f}, {a['y1']:.4f}) with {want_text!r}; "
                f"decoded marks: {marks!r}"
            )
            checked += 1
    assert checked >= 2  # both files carry captured instances


@pytest.mark.realdata
def test_realdata_oracle_covers_all_five_instances() -> None:
    """The two oracle files together hold the 5 captured instances this
    feature was verified against — guard against a silently thinned oracle."""
    total = 0
    for stem in ("hc2convert", "Hc2 data"):
        p = _TD / "specimens" / "ground_truth" / stem / "annotations.json"
        if not p.exists():
            pytest.skip("local Origin corpus/oracle not present")
        oracle = json.loads(p.read_text(encoding="utf-8"))
        total += sum(len(v) for v in oracle.values())
    assert total == 5


# ── §13.2 #3 (2026-07-06): legend position + log-axis fraction mapping ────────


def test_frac_to_data_log_axis_maps_in_log10_space() -> None:
    """CONFIRMED against the legend COM oracle on two log-Y graphs (XRD
    Graph2: frac_b=0.0274 over y 1..1e5 -> 7.291e4, where the linear read
    gave 9.73e4). Log axes interpolate the DECADE span."""
    from quantized.io.origin_project.annotation_marks import frac_to_data

    x, y = frac_to_data(0.5, 0.0274, 10.0, 120.0, 1.0, 1e5, False, True)
    assert x == pytest.approx(65.0)
    assert y == pytest.approx(7.291e4, rel=1e-3)
    # non-positive bounds can't be log: degrade to linear, never crash
    _, y_lin = frac_to_data(0.0, 0.5, 0.0, 1.0, -5.0, 5.0, False, True)
    assert y_lin == pytest.approx(0.0)


@pytest.mark.realdata
def test_realdata_legend_positions_match_com_oracle() -> None:
    """Decoded figure `legend_pos` vs the graph_extras.json oracle
    (Legend.x1/.y1 = the box top-left) across BOTH containers: every decoded
    position must sit within 0.5% of the axis span. The 2026-07-06 baseline
    was 53 exact / 0 wrong / 2 honest misses; 2026-07-11 (item 41's
    case-insensitive legend-object routing) the 2 misses — Moke's
    stacked-panel `Graph4` L1 and its `Graph10` L3 copy, whose legend object
    is named lowercase ``legend`` — now decode too, giving 55 exact. Those
    two legends are PAGE-attached (oracle ``attach == 1``): their x1/y1 are
    PAGE fractions (y from the page top). Until 2026-11-20 they were read as
    layer fractions, and this test accepted that because the raw numbers
    agree; Graph10's lower legend then sat mid-panel. They are now compared
    in page-fraction space only, through the layer frame and page size."""
    from quantized.io.origin_project.figures import extract_figures
    from quantized.io.origin_project.figures_opju import extract_figures_opju

    stems = [
        ("XRD", "XRD.opj"),
        ("Moke", "Moke.opj"),
        ("hc2convert", "hc2convert.opj"),
        ("Hc2 data", "Hc2 data.opju"),
        ("RockingCurve", "RockingCurve.opju"),
        ("UnpolPlots", "UnpolPlots.opju"),
        ("Fixed Lambdas SI", "Fixed Lambdas SI.opju"),
    ]
    ok = wrong = miss = attach_page = 0
    for stem, fname in stems:
        oracle_path = _TD / "specimens" / "ground_truth" / stem / "graph_extras.json"
        src = _TD / fname
        if not oracle_path.exists() or not src.exists():
            continue
        extras = json.loads(oracle_path.read_text(encoding="utf-8"))
        raw = src.read_bytes()
        figs = extract_figures(raw) if fname.endswith(".opj") else extract_figures_opju(raw)
        by_name: dict[str, list] = {}
        for f in figs:
            by_name.setdefault(f["name"], []).append(f)
        for gname, layers in extras["graphs"].items():
            for lay in layers:
                leg = lay.get("legend")
                cand = by_name.get(gname)
                if not leg or not cand:
                    continue
                ordered = sorted(cand, key=lambda f: f["layer"])
                if len(ordered) < lay["layer"]:
                    continue
                fig = ordered[lay["layer"] - 1]
                got = fig.get("legend_pos")
                if got is None:
                    miss += 1
                    continue
                if leg.get("attach") == 1:
                    # Page-attached (see docstring): x1/y1 are page fractions.
                    fr, pg = fig["frame"], fig["page"]
                    fx = (got["x"] - lay["x_from"]) / (lay["x_to"] - lay["x_from"])
                    fy = (lay["y_to"] - got["y"]) / (lay["y_to"] - lay["y_from"])
                    px = (fr["left"] + fx * (fr["right"] - fr["left"])) / pg["width"]
                    py = (fr["top"] + fy * (fr["bottom"] - fr["top"])) / pg["height"]
                    match = abs(px - leg["x1"]) < 0.005 and abs(py - leg["y1"]) < 0.005
                    attach_page += match
                else:
                    xspan = abs(lay["x_to"] - lay["x_from"]) or 1.0
                    yspan = abs(lay["y_to"] - lay["y_from"]) or 1.0
                    match = (
                        abs(got["x"] - leg["x1"]) / xspan < 0.005
                        and abs(got["y"] - leg["y1"]) / yspan < 0.005
                    )
                if match:
                    ok += 1
                else:
                    wrong += 1
    if ok == 0 and wrong == 0 and miss == 0:
        pytest.skip("graph_extras oracle not present on this machine")
    assert wrong == 0, f"{wrong} legend positions decoded WRONG"
    assert ok >= 55, f"legend-position coverage regressed ({ok} exact, {miss} missed)"
    if any(stem == "Moke" for stem, _ in stems) and (_TD / "Moke.opj").exists():
        assert attach_page == 2, "Moke's two page-attached legends must match in page space"


# ── §13.2 #4 (2026-07-06): the expanded 111-instance oracle sweep ─────────────


@pytest.mark.realdata
def test_realdata_annotation_positions_expanded_oracle_sweep() -> None:
    """Every decodable positioned annotation across 7 corpus stems vs the
    expanded ``annotations.json`` COM oracle (111 objects, both containers).

    Verifies the 2026-07-06 position model: rotated .opj labels via the
    page-box + layer-frame + diagonal-anchor-signature decode, the .opju
    ``86 13`` / ``85 1f`` tag flavours, exact owned-block text ('X'/'*'/'Si'
    peak labels), and log-axis fraction mapping. Matching is one-to-one
    nearest (several objects can share a 1-char text); ``attach == 1``
    (page-attached) objects are compared in PAGE-fraction space, which is
    how Origin reports their x1/y1 (Moke Graph10 "(a)"/"(b)"; 2026-11-20 --
    before then they were read as layer fractions and "(b)" sat in the top
    panel). Baseline: >=100 exact, 0 wrong.
    Layer-1/2 duplicate Text objects of UnpolPlots' composite Graph3 are a
    documented over-emission (on-disk objects Origin does not enumerate) —
    extra marks are not counted as wrong, only bad POSITIONS are."""
    import math

    from quantized.io.origin_project.figures import extract_figures
    from quantized.io.origin_project.figures_opju import extract_figures_opju
    from quantized.io.origin_project.origin_richtext import clean_richtext

    stems = [
        ("hc2convert", "hc2convert.opj"),
        ("Hc2 data", "Hc2 data.opju"),
        ("RockingCurve", "RockingCurve.opju"),
        ("UnpolPlots", "UnpolPlots.opju"),
        ("XRD", "XRD.opj"),
        ("Moke", "Moke.opj"),
        ("Fixed Lambdas SI", "Fixed Lambdas SI.opju"),
    ]
    ok = wrong = missing = 0
    for stem, fname in stems:
        oracle_path = _TD / "specimens" / "ground_truth" / stem / "annotations.json"
        src = _TD / fname
        if not oracle_path.exists() or not src.exists():
            continue
        oracle = json.loads(oracle_path.read_text(encoding="utf-8"))
        raw = src.read_bytes()
        figs = extract_figures(raw) if fname.endswith(".opj") else extract_figures_opju(raw)
        marks_by_graph: dict[str, list[dict]] = {}
        for f in figs:
            for m in f.get("annotation_marks", []):
                marks_by_graph.setdefault(f["name"], []).append(
                    {**m, "_xr": (f["x_from"], f["x_to"], f["x_log"]),
                     "_yr": (f["y_from"], f["y_to"], f["y_log"]),
                     "_frame": f.get("frame"), "_page": f.get("page")}
                )
        for gname, anns in oracle.items():
            marks = marks_by_graph.get(gname, [])
            for a in anns:
                want_text = clean_richtext(str(a["text"]).replace("\r\n", "\n"))
                cands = [m for m in marks
                         if m["text"] == want_text
                         or m["text"].split("\n")[0] == want_text.split("\n")[0]]
                if not cands:
                    missing += 1
                    continue
                xspan = abs(a["x_to"] - a["x_from"]) or 1.0
                yspan = abs(a["y_to"] - a["y_from"]) or 1.0

                def err(m, a=a, xspan=xspan, yspan=yspan):
                    if a["attach"] != 0:
                        # attach=1 (page): oracle x1/y1 are PAGE fractions (y
                        # from the page top) -- map our mark (in the data
                        # coords of the panel it was placed on) back to the
                        # page through that panel's frame.
                        xf, xt, xlog = m["_xr"]
                        yf, yt, ylog = m["_yr"]
                        if xlog and xf > 0 and xt > 0 and m["x"] > 0:
                            fx = (math.log10(m["x"]) - math.log10(xf)) / (
                                math.log10(xt) - math.log10(xf))
                        else:
                            fx = (m["x"] - xf) / (xt - xf) if xt != xf else float("nan")
                        if ylog and yf > 0 and yt > 0 and m["y"] > 0:
                            fy = (math.log10(yt) - math.log10(m["y"])) / (
                                math.log10(yt) - math.log10(yf))
                        else:
                            fy = (yt - m["y"]) / (yt - yf) if yt != yf else float("nan")
                        fr, pg = m["_frame"], m["_page"]
                        if a["attach"] != 1 or not fr or not pg:
                            return float("inf")  # no other attach mode is decoded
                        px = (fr["left"] + fx * (fr["right"] - fr["left"])) / pg["width"]
                        py = (fr["top"] + fy * (fr["bottom"] - fr["top"])) / pg["height"]
                        return abs(px - a["x1"]) + abs(py - a["y1"])
                    if m.get("anchor") == "cc":
                        # a quarter-turned note stands on its box CENTRE: Origin's own x, y (F-1063)
                        return abs(m["x"] - a["x"]) / xspan + abs(m["y"] - a["y"]) / yspan
                    return abs(m["x"] - a["x1"]) / xspan + abs(m["y"] - a["y1"]) / yspan

                best = min(err(m) for m in cands)
                if best < 0.01:
                    ok += 1
                else:
                    wrong += 1
    if ok == 0 and wrong == 0 and missing == 0:
        pytest.skip("expanded annotations oracle not present on this machine")
    assert wrong == 0, f"{wrong} annotation positions decoded WRONG"
    assert ok >= 100, f"annotation-position coverage regressed ({ok} exact, {missing} missing)"


def test_internal_noise_filter_is_word_anchored() -> None:
    """`SYSTEM`/`SRCINFO` drop only as UPPERCASE whole words (the internal
    storage tokens' real shape): "System pressure = 3 bar" is a legitimate
    annotation and must survive (2026-07-06 audit #12 — the old
    case-insensitive substring silently dropped it)."""
    from quantized.io.origin_project.annotation_marks import _clean_annotations

    assert _clean_annotations(["System pressure = 3 bar"]) == ["System pressure = 3 bar"]
    assert _clean_annotations(["my system calibration"]) == ["my system calibration"]
    assert _clean_annotations(["SYSTEM"]) == []
    assert _clean_annotations(["blah SYSTEM blah"]) == []
    assert _clean_annotations(["OriginStorage blob"]) == []
    assert _clean_annotations(["originstorage blob"]) == []  # still case-insensitive


def _one_note(*bodies: bytes) -> list[dict[str, Any]]:
    """The figures of a page with one text object, followed by ``bodies`` as its blocks."""
    head = b"CPYA 4.3380 188 W64 #\n" + _zero() + _fig_window_header("Graph1")
    axes = _fig_layer_block(0.0, 10.0, 0.0, 100.0) + _fig_named_header("Text", 0.5, 0.25)
    return extract_figures(head + axes + b"".join(_block(b) for b in bodies))


def test_a_property_table_entry_is_not_a_note() -> None:
    """``NNN="value"`` lines behind a text object are Origin's own property table (F-1542): the
    three numbers the corpus has, and only in a block the printable-run scan reads."""
    entry = ['146="Fitted Curve"', '127="10385 {9A9AF7C1-4B77-4E47-920A-A540CB6A445E} 0"']
    table = b"\x00\x01".join(t.encode() for t in [*entry, '156="{31CD9C11}"']) + b"\x00\x02"
    figs = _one_note(b"cooldown 2\x00") + _one_note(b"cooldown 2\x00", table)
    assert [f["annotations"] for f in figs] == [["cooldown 2"]] * 2
    assert [m["text"] for f in figs for m in f["annotation_marks"]] == ["cooldown 2"] * 2


@pytest.mark.parametrize("note", ['300="cooldown 2"', '146="cooldown 2"', 'Key\n12="abc"'])
def test_a_users_own_note_of_that_form_survives(note: str) -> None:
    """A note is read with its exact length, so no line of it is a property entry; one the scan
    finds (no closing NUL) is, only under the table's own numbers."""
    (fig,) = _one_note(note.encode() + b"\x00")
    assert [m["text"] for m in fig["annotation_marks"]] == [note]
    assert fig["annotations"] == note.split("\n")
    b = bytes(16) + _opju_text_object("Text", note.replace("\n", "\r\n"), pos=(0.5, 0.25))
    routed = routed_figure_text(b, 0, len(b), axes=(0.0, 1.0, 0.0, 1.0))
    assert routed is not None and routed.annotations == note.split("\n")
    assert [m["text"] for m in routed.annotation_marks] == [note]


def test_a_scanned_line_is_an_entry_only_under_a_known_number() -> None:
    from quantized.io.origin_project.annotation_marks import without_property_entries

    user = ['300="cooldown 2"', 'T="cold"', '5="five"', 'at 146="x"', '146="open', "146 = 2"]
    assert without_property_entries([*user, '127="1"', ' 146="Fitted Curve"', '156=""']) == user


@pytest.mark.realdata
def test_realdata_the_panel_letter_stands_alone() -> None:
    path = _TD / "hc2convert.opj"
    if not path.is_file():
        pytest.skip("hc2convert.opj not in the corpus")
    figs = [f for f in extract_figures(path.read_bytes()) if f["name"] == "Graph34"]
    # outside every frame: a label of its own panel (F-1608), no longer a mark in the plot
    letters = [[n["text"] for n in f.get("page_notes", [])] for f in figs]
    assert letters == [["(a)"], ["(b)"]]
    assert not [a for f in figs for a in f["annotations"] if '="' in a]
