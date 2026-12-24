"""A column / bar plot's fill, border and pattern, read from its curve record (ledger F-650 on).

* **synthetic**: the record shapes, CI-runnable, no corpus;
* **realdata**: the tilapia column pages (white, light grey, dark grey bars with black 1 pt
  borders), whose expectation is computed from Origin's own read-back at run time.
"""

from __future__ import annotations

import struct

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.curve_style_bar import bar_fields as _bar_fields
from quantized.io.origin_project.curve_style_bar import pattern_name
from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, style_fields


def bar_fields(record: bytes) -> dict[str, str | float | bool]:
    return _bar_fields(record, ORIGIN_PALETTE)


def _bar(plot: int = 0xCB, **dwords: int) -> bytes:
    buf = bytearray(519)
    buf[76] = plot
    struct.pack_into("<I", buf, 194, 0xFFFFFFF7)
    struct.pack_into("<I", buf, 202, 0xFFFFFFF7)
    struct.pack_into("<I", buf, 210, 0xFFFFFFF7)
    struct.pack_into("<I", buf, 362, 0x01515151)  # the line field: never a bar's colour
    for name, value in dwords.items():
        off = int(name[1:])
        if name.startswith("h"):  # one byte
            buf[off] = value
        elif name.startswith("w"):  # u16
            struct.pack_into("<H", buf, off, value)
        else:
            struct.pack_into("<I", buf, off, value)
    return bytes(buf)


def test_a_direct_rgb_fill_and_a_palette_fill_are_the_columns_colour() -> None:
    assert bar_fields(_bar(d194=0x01AC6B00))["color"] == "#006BAC"
    # a palette index is 0-based on disk: 17, 18, 19 are white, light grey, grey
    assert [bar_fields(_bar(d194=i))["color"] for i in (17, 18, 19)] == [
        "#FFFFFF",
        "#C0C0C0",
        "#808080",
    ]
    assert style_fields(_bar(d194=18))["color"] == "#C0C0C0"


def test_an_automatic_unknown_or_none_fill_sets_no_colour() -> None:
    assert "color" not in bar_fields(_bar())
    assert "color" not in bar_fields(_bar(d194=0x20000100))  # a high byte nobody proved
    assert "color" not in bar_fields(_bar(d194=40))  # past the 24-colour palette
    assert bar_fields(_bar(d194=0xFFFFFFFC))["barFill"] == "none"
    assert bar_fields(_bar(d194=0x00080065))["barByPoint"] is True
    assert "color" not in style_fields(_bar())  # the line field's #515151 is not read for a bar


def test_the_border_colour_width_and_none() -> None:
    out = bar_fields(_bar(d210=0x01739E00, w208=500))
    assert out["barEdge"] == "#009E73" and out["barEdgeWidth"] == 1.0
    assert bar_fields(_bar(d210=0, w208=250))["barEdge"] == "#000000"
    none = bar_fields(_bar(d210=0xFFFFFFFC, w208=500))
    assert none["barEdge"] == "none" and "barEdgeWidth" not in none
    assert "barEdge" not in bar_fields(_bar())  # automatic: nothing is claimed


def test_only_the_patterns_a_picture_proves_are_read() -> None:
    assert [pattern_name(n) for n in (3, 6, 9)] == ["forward", "backward", "cross"]
    out = bar_fields(_bar(h206=6, d202=0x019B467F, w198=250))
    assert out["barPattern"] == 6 and out["barPatternColor"] == "#7F469B"
    assert out["barPatternWidth"] == 0.5
    auto = bar_fields(_bar(h206=3))
    assert auto["barPattern"] == 3 and "barPatternColor" not in auto  # automatic: the border's
    assert "barPattern" not in bar_fields(_bar(h206=2))  # no picture separates 1, 2, 4, 5, 7, 8
    assert "barPattern" not in bar_fields(_bar())


def test_a_list_member_with_zero_fill_and_border_says_nothing() -> None:
    # role 0x19: the colours follow the group's list; the stored zero is not palette black
    member = _bar(h6=0x19, d194=0, d210=0, w208=500)
    out = bar_fields(member)
    assert "color" not in out and "barEdge" not in out and "barEdgeWidth" not in out
    head = bar_fields(_bar(h6=0x29, d194=0, d210=0, w208=500))
    assert head["color"] == ORIGIN_PALETTE[0] and head["barEdge"] == ORIGIN_PALETTE[0]
    # a member that does store its own colour keeps it
    assert bar_fields(_bar(h6=0x19, d194=0x01AC6B00))["color"] == "#006BAC"


def test_a_non_solid_fill_mode_claims_no_colour() -> None:
    # record byte 217 is 2 on the gradient bars of Fig2.a&b (viridis ramp inside each bar)
    out = bar_fields(_bar(d194=0x0197C8FD, h217=2))
    assert out["barFill"] == "gradient" and "color" not in out
    assert bar_fields(_bar(d194=0x0197C8FD))["color"] == "#FDC897"


def test_a_gradient_or_a_colour_per_point_is_named_in_the_figure_notes() -> None:
    from quantized.io.origin_project.fidelity import assess_origin_figures

    def codes(curve: dict) -> list[str]:  # type: ignore[type-arg]
        fig = {"name": "Graph1", "layer": 1, "curves": [{"y": "B", "style": "line", **curve}]}
        figures, _manifest = assess_origin_figures([fig], container="opju")
        return [o for f in figures for o in f["fidelity"]["omissions"]]

    assert "bar_fill_not_decoded" in codes({"barFill": "gradient"})
    assert "bar_fill_not_decoded" in codes({"barByPoint": True})
    assert "bar_fill_not_decoded" not in codes({"color": "#C0C0C0", "barFill": "none"})
    assert "bar_fill_not_decoded" not in codes({})


def test_the_fill_opacity_is_the_transparency_byte_of_the_record() -> None:
    # byte 286: round(byte * 100 / 255) is Origin's PatternTransparency, in percent (F-659)
    assert bar_fields(_bar(h286=0))["barAlpha"] == 1.0
    assert bar_fields(_bar(h286=128))["barAlpha"] == 0.5  # 50 % transparent
    assert bar_fields(_bar(h286=255))["barAlpha"] == 0.0
    assert bar_fields(_bar(h286=51))["barAlpha"] == 0.8  # 20 %


def test_no_other_plot_kind_is_read_and_a_short_record_is_refused() -> None:
    assert bar_fields(_bar(plot=0xC8, d194=0x01AC6B00)) == {}
    assert bar_fields(bytes(100)) == {}
    for plot in (0xCB, 0xD5, 0xD7):  # column, stacked column, bar
        assert bar_fields(_bar(plot=plot, d194=18))["color"] == "#C0C0C0"


@pytest.mark.realdata
def test_realdata_the_tilapia_columns_are_white_light_grey_and_grey_with_black_borders() -> None:
    from quantized.io.origin_project import read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    path = (
        origin_corpus_dir()
        / "public"
        / "shawxgf_APFD-in-RAS-affect-tilapia-s-growth"
        / "生化指标非线性.opju"
    )
    if not has_project(path):
        pytest.skip("tilapia project not in the local corpus")
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    page = next(f for f in figs if f["name"] == "gubing")
    # Origin's read-back (`tools/plot_corpus/bar_look_judge.py`) holds 0-based 17, 18, 19 here
    fills = [c.get("color") for c in page["curves"]]
    assert fills == ["#FFFFFF", "#C0C0C0", "#808080"]
    # the border is 1 pt, drawn at the layer's own scale (COM `layer.factor` 0.91, F-1532)
    assert page["element_scale"] == pytest.approx(0.91, abs=0.005)
    assert all(
        c.get("barEdge") == "#000000"
        and c.get("barEdgeWidth") == pytest.approx(page["element_scale"], abs=1e-3)
        for c in page["curves"]
    )


def test_the_cluster_width_is_100_minus_the_gap_from_the_u16_at_282() -> None:
    # ``set %C -vg <gap>`` on a column plot of Origin 2026b stores (100 - gap) * 50 there (F-795;
    # specimens gap 0, 10, 20, 50, 80 read back 5000, 4500, 4000, 2500, 1000)
    got = {g: bar_fields(_bar(w282=(100 - g) * 50)).get("barCluster") for g in (0, 10, 20, 50, 80)}
    assert got == {0: 100.0, 10: 90.0, 20: 80.0, 50: 50.0, 80: 20.0}
    assert bar_fields(_bar(w282=2250))["barCluster"] == 45.0  # mobilebandwidth Figure_19: Gap 55


def test_a_gap_is_not_claimed_where_the_record_cannot_state_it() -> None:
    assert "barCluster" not in bar_fields(_bar())  # no value written
    assert "barCluster" not in bar_fields(_bar(w282=250))  # a 95 % gap: bars of a few pixels
    assert "barCluster" not in bar_fields(_bar(w282=6000))  # past 100 %
    # an overlap of -50 (i16 at 278 = +25000) or 20 (-10000) moves the bars inside the cluster
    assert "barCluster" not in bar_fields(_bar(w278=25000, w282=3900))
    assert "barCluster" not in bar_fields(_bar(w278=55536, w282=4000))
    # the specimens' i32 at 278 is -500 * Overlap for every value set through the layer's format
    # tree (F-789): -100, -50, -10, 20, 50, 100 read 50000, 25000, 5000, -10000, -25000, -50000
    for overlap in (-100, -50, -10, 20, 50, 100):
        record = bytearray(_bar(w282=4000))
        struct.pack_into("<i", record, 278, -500 * overlap)
        assert "barCluster" not in bar_fields(bytes(record)), overlap
    # the stray 20 many records of overlap 0 carry at 278 is not an overlap
    assert bar_fields(_bar(w278=20, w282=4000))["barCluster"] == 80.0


@pytest.mark.realdata
def test_realdata_figure_19_has_the_gap_origin_reads_back() -> None:
    from quantized.io.origin_project import read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    path = origin_corpus_dir() / "public" / "mobilebandwidth_Artifacts" / "plots" / "Figure_19.opju"
    if not has_project(path):
        pytest.skip("Figure_19 not in the local corpus")
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    # Origin's group read-back (``column_gap_corpus.py``): Gap 55, Overlap 0 on Graph1's two plots
    page = next(f for f in figs if f["name"] == "Graph1")
    assert {c.get("barCluster") for c in page["curves"]} == {45.0}
