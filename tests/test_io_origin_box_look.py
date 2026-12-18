"""A box page's own look: fill / border (F-861), mean symbol (F-862), whisker and median colour
(F-863), the page title from the top X title (F-864) and the page look that gathers them (F-865).

Synthetic: records built byte by byte. Realdata (skipped without the local folders): the box
specimens Origin built with ONE look changed, and the public pages the saved previews show.
"""

from __future__ import annotations

import os
import struct
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import opju_box_look as bl
from quantized.io.origin_project.curve_style_box import box_fields
from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, symbol_shape


def _record(
    fill: int = 0x01999966, edge: int = 0, role: int = 33, alpha: int = 0, mode: int = 0
) -> bytes:
    r = bytearray(519)
    r[76] = 0xCE
    r[6] = role
    struct.pack_into("<I", r, 194, fill)
    struct.pack_into("<I", r, 210, edge)
    r[217] = mode
    r[286] = alpha
    return bytes(r)


def test_fill_border_and_transparency_of_a_box_record() -> None:
    got = box_fields(_record(fill=0x01DC3C1E, edge=0x011E1EDC, alpha=128), ORIGIN_PALETTE)
    assert got == {"boxFill": "#1E3CDC", "boxEdge": "#DC1E1E", "boxAlpha": 0.5}
    assert box_fields(_record(), ORIGIN_PALETTE)["boxEdge"] == "#000000"  # palette index 0


def test_a_member_states_its_own_nonzero_colours_a_zero_or_a_list_member_none() -> None:
    """F-956 (correcting F-861): ``Boxplot_vegC``'s head stores palette 23 and its members store a
    fill each and a border of 0, and Origin's picture draws each member's own fill. A member never
    set stores 0 as well and is drawn in the HEAD's colours (specimens ``group_fill_head``,
    ``control``), so a member's zero, fill or border, is no colour."""
    own = box_fields(_record(fill=0x01DC3C1E, edge=0x011E1EDC, role=17), ORIGIN_PALETTE)
    assert own["boxEdge"] == "#DC1E1E" and own["boxFill"] == "#1E3CDC"
    assert box_fields(_record(edge=0x011E1EDC, role=16), ORIGIN_PALETTE)["boxEdge"] == "#DC1E1E"
    unset = box_fields(_record(fill=0, edge=0, role=16), ORIGIN_PALETTE)
    assert "boxEdge" not in unset and "boxFill" not in unset
    assert box_fields(_record(edge=0, role=33), ORIGIN_PALETTE)["boxEdge"] == "#000000"  # a head's
    listed = box_fields(_record(edge=0x011E1EDC, role=0x19), ORIGIN_PALETTE)
    assert "boxEdge" not in listed  # a 0x19 member walks the group's list at draw time
    assert "boxFill" not in box_fields(_record(mode=2), ORIGIN_PALETTE)  # a gradient: no fill
    assert "boxFill" not in box_fields(_record(fill=0, role=0x19), ORIGIN_PALETTE)


def test_a_record_that_is_no_box_says_nothing() -> None:
    other = bytearray(_record())
    other[76] = 0xC8
    assert box_fields(bytes(other), ORIGIN_PALETTE) == {}
    assert box_fields(b"\x00" * 100, ORIGIN_PALETTE) == {}


def _chunk(whisker: int = 0xFFFFFFF7, median: int = 0xFFFFFFF7) -> bytes:
    c = bytearray(641)
    struct.pack_into("<I", c, 61, whisker)
    struct.pack_into("<I", c, 77, median)
    return bytes(c)


def test_line_colours_of_the_plot_chunks() -> None:
    assert bl.plot_line_colours([_chunk(), _chunk()]) == (None, None)
    red = 0x011E1EDC
    assert bl.plot_line_colours([_chunk(whisker=red), _chunk(whisker=red)]) == ("#DC1E1E", None)
    assert bl.plot_line_colours([_chunk(median=red)]) == (None, "#DC1E1E")


def test_differing_or_unreadable_line_colours_read_nothing() -> None:
    assert bl.plot_line_colours([_chunk(), _chunk(whisker=0x011E1EDC)]) is None
    assert bl.plot_line_colours([_chunk(whisker=0x7FFFFFFF)]) is None  # not a colour
    assert bl.plot_line_colours([_chunk(), b"\x00" * 10]) is None


def _opts(**kw: Any) -> dict[str, Any]:
    base = {"mean_shape": 18, "mean_interior": 0, "mean_edge": 1, "mean_fill": -4}
    return {**base, **kw}


def test_the_mean_symbol_follows_the_border_where_automatic() -> None:
    assert bl._mean_look(_opts(), "#000000") == {
        "shape": "fivestar", "edge": ORIGIN_PALETTE[1], "fill": ORIGIN_PALETTE[1],
    }  # fmt: skip
    auto = bl._mean_look(_opts(mean_edge=-9, mean_shape=7), "#DC1E1E")
    assert auto == {"shape": "cross", "edge": "#DC1E1E", "fill": "#DC1E1E"}
    assert bl._mean_look(_opts(mean_fill=2), "#000000")["fill"] == ORIGIN_PALETTE[2]  # type: ignore[index]


@pytest.mark.parametrize(
    "bad",
    [
        {"mean_interior": 2},
        {"mean_interior": 3},
        {"mean_shape": 99},
        {"mean_edge": 40},
        {"mean_fill": 77},
    ],
)
def test_an_unproven_mean_symbol_reads_nothing(bad: dict[str, int]) -> None:
    assert bl._mean_look(_opts(**bad), "#000000") is None


def test_symbol_kinds_are_the_records_numbering() -> None:
    assert (symbol_shape(7), symbol_shape(3), symbol_shape(18)) == ("cross", "triangle", "fivestar")


def test_apply_leaves_other_figures_alone() -> None:
    figs = [
        {"name": "", "curves": [{"plotType": "box"}], "stat_box": {}},
        {"name": "A", "curves": [{"plotType": "scatter"}], "stat_box": {}},
        {"name": "B", "curves": [{"plotType": "box"}]},  # no box settings
        {"name": "C", "curves": [{"plotType": "box"}], "stat_box": {}},
        {"name": "C", "curves": [{"plotType": "box"}], "stat_box": {}},  # a name twice
    ]
    assert bl.apply_box_look(figs, b"") == figs


# ---- realdata -----------------------------------------------------------------------------------


def _specimen(name: str) -> bytes:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "box_settings" / "box" / name / "specimen.opju"
    if not path.is_file():  # the box-looks3 specimens (variant_specimens.py --family box)
        path = root / "box" / name / "specimen.opju"
    if not path.is_file():
        pytest.skip("box specimens are local only")
    return path.read_bytes()


def _records(raw: bytes) -> list[bytes]:
    from quantized.io.origin_project import opju_figure_curves as m

    seen: list[bytes] = []
    real = m.style_fields

    def spy(rec: bytes) -> dict[str, Any]:
        seen.append(bytes(rec))
        return real(rec)

    m.style_fields = spy  # type: ignore[assignment]
    try:
        from quantized.io.origin_project.figures_opju import extract_figures_opju

        extract_figures_opju(raw)
    finally:
        m.style_fields = real  # type: ignore[assignment]
    return [r for r in seen if r[76] == 0xCE]


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("name", "want"),
    [
        ("control", {"boxFill": "#669999", "boxEdge": "#000000", "boxAlpha": 1.0}),
        ("box_fill_blue", {"boxFill": "#1E3CDC"}),
        ("box_fill_red", {"boxFill": "#DC1E1E"}),
        ("box_edge_red", {"boxEdge": "#DC1E1E"}),
        ("fill_transparency_50", {"boxAlpha": 0.5}),
    ],
)
def test_specimen_with_one_look_changed_reads_back(name: str, want: dict[str, Any]) -> None:
    rec = _records(_specimen(name))[0]
    got = box_fields(rec, ORIGIN_PALETTE)
    assert {k: got[k] for k in want} == want


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("name", "want"),
    [("whisker_line_red", ("#DC1E1E", None)), ("median_line_red", (None, "#DC1E1E"))],
)
def test_specimen_with_one_line_colour_set(name: str, want: tuple[str | None, str | None]) -> None:
    from quantized.io.origin_project.opju_page_titles import page_span
    from quantized.io.origin_project.opju_stat_labels import _plot_chunks

    raw = _specimen(name)
    span = page_span(raw, "Graph1")
    assert span is not None
    assert bl.plot_line_colours(_plot_chunks(raw[span[0] : span[1]])[:1]) == want


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("name", "shape", "edge"),
    [("control", "cross", -9), ("mean_shape_3", "triangle", -9), ("symbol_edge_set", "cross", 2)],
)
def test_specimen_mean_symbol(name: str, shape: str, edge: int) -> None:
    from quantized.io.origin_project.opju_box_options import bco2_blocks, box_options

    got = box_options(bco2_blocks(_specimen(name))[0])
    assert got is not None
    assert symbol_shape(int(got["mean_shape"])) == shape and got["mean_edge"] == edge
    assert got["mean_interior"] == 0 and got["mean_fill"] == -4


def _fedpb() -> Path:
    path = origin_corpus_dir() / "public" / "TaisePu_FedPB" / "Results" / "FedPB.opju"
    if not path.is_file():
        pytest.skip("public corpus is local only")
    return path


def _figures(path: Path) -> dict[str, dict[str, Any]]:
    from quantized.io.origin_project import read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    primary, books = read_origin_project_all(path)
    figs, _ = origin_figures_and_fidelity(path.read_bytes(), ".opju", books, primary)
    return {str(f["name"]): f for f in figs}


@pytest.mark.realdata
def test_boxplot_pubmed_is_one_teal_with_red_star_means_and_a_title() -> None:
    fig = _figures(_fedpb())["BoxplotPubMed"]
    assert fig["box_look"] == {
        "fill": "#669999",
        "alpha": 1.0,
        "edge": "#000000",
        "whisker": "#000000",
        "median": "#000000",
        "outliers": "#000000",
        "mean": {"shape": "fivestar", "edge": "#FF0000", "fill": "#FF0000", "size": 10.0},
        "widths": {"edge": 1.5},  # F-887: the border, in Origin points; the lines are automatic
        # F-935: Origin's automatic outlier symbol, a filled 5 pt diamond in the (black) border
        "outlier_mark": {"shape": "diamond", "edge": "#000000", "fill": "#000000", "size": 5.0},
        "box_frac": 0.64,  # F-1510: SubgroupSize 0, BoxWidth 80, Gap 20 (Origin's export: 0.641)
    }
    assert fig["plot_title"] == "Box-plot of performance on PubMed"
    assert "mean_shape" not in fig["stat_box"]  # the look rides apart from stat_box


@pytest.mark.realdata
def test_a_page_with_the_maximum_symbol_is_one_teal_with_a_red_bar() -> None:
    cora = _figures(_fedpb())["BoxplotCora"]  # the maximum symbol is on (F-884)
    look = cora["box_look"]
    assert look["fill"] == "#669999" and look["mean"]["shape"] == "fivestar"
    assert look["percentiles"] == [
        {"p": "max", "shape": "hbar", "edge": "#FF0000", "fill": "#FF0000", "size": 10.0}
    ]
    assert cora["plot_title"] == "Box-plot of performance on Cora"


# ---- further percentile symbols (F-884) ----------------------------------------------------------


def _pct(**kw: Any) -> dict[str, Any]:
    base = _opts()
    base.update(
        enable=0x04 | kw.pop("bits", 0),
        pct_shape={"1": 7, "99": 7, "max": 9, "min": 9},
        pct_interior={"1": 3, "99": 3, "max": 3, "min": 3},
    )
    return {**base, **kw}


def test_percentile_marks_of_the_layer_that_are_on() -> None:
    marks = bl._percentile_marks(_pct(bits=0x10 | 0x01), "#000000")
    one = {"shape": "hbar", "edge": ORIGIN_PALETTE[1], "fill": ORIGIN_PALETTE[1]}
    assert marks == [{"p": "max", **one}, {"p": "min", **one}]
    assert bl._percentile_marks(_pct(), "#000000") == []  # none on


def test_a_bar_needs_no_solid_interior_but_another_kind_does() -> None:
    cross = _pct(bits=0x02)  # the 1 % symbol, an x with interior 3: not told apart
    assert bl._percentile_marks(cross, "#000000") is None
    cross["pct_interior"] = {"1": 0, "99": 3, "max": 3, "min": 3}
    assert bl._percentile_marks(cross, "#000000") is not None


def test_an_unknown_percentile_kind_reads_nothing() -> None:
    bad = _pct(bits=0x10, pct_shape={"1": 7, "99": 7, "max": 99, "min": 9})
    assert bl._percentile_marks(bad, "#000000") is None


_DEFAULT_KINDS = {"1": 7, "99": 7, "max": 9, "min": 9}


@pytest.mark.realdata
@pytest.mark.parametrize("key", ["1", "99", "max", "min"])
def test_specimen_percentile_kind_and_interior_byte_per_symbol(key: str) -> None:
    from quantized.io.origin_project.opju_box_options import bco2_blocks, box_options

    shape = box_options(bco2_blocks(_specimen(f"pct_{key}_shape_3"))[0])
    inner = box_options(bco2_blocks(_specimen(f"pct_{key}_interior_0"))[0])
    assert shape is not None and inner is not None
    assert shape["pct_shape"] == {**_DEFAULT_KINDS, key: 3}  # only its own byte moved
    assert inner["pct_interior"] == {"1": 3, "99": 3, "max": 3, "min": 3, key: 0}


# ---- F-935: Origin's automatic outlier symbol, a filled 5 pt diamond in the border's colour ----


def _specimen_look(family: str, name: str) -> dict[str, Any] | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / family / name / "specimen.opju"
    if not path.is_file():
        pytest.skip("box specimens are local only")
    (fig,) = _figures(path).values()
    return fig.get("box_look")


@pytest.mark.realdata
def test_a_one_box_specimen_draws_the_automatic_outlier_as_a_filled_diamond() -> None:
    look = _specimen_look("box_outliers", "one_box_auto")  # Origin's picture: a black diamond
    assert look is not None
    black = {"shape": "diamond", "edge": "#000000", "fill": "#000000", "size": 5.0}
    assert look["outlier_mark"] == black


@pytest.mark.realdata
def test_an_own_symbol_beats_the_automatic_reading() -> None:
    look = _specimen_look("box_outliers", "one_box_all_set")  # AutoSymbol 0: a triangle, 12 pt
    assert look is not None and look["outlier_mark"]["shape"] == "triangle"
    assert look["outlier_mark"]["size"] == 12.0


@pytest.mark.realdata
def test_the_pictures_give_five_points_and_a_diamond_in_the_border_colour() -> None:
    """Origin's pictures of the 2-box specimens (not seeded: the second box is a member): the
    diamond is 30 px across by default and 72 px at 12 pt (6 px per point: 5 pt), black on a
    black border and red where only the border is red (``box_edge_red``, AutoSymbol 1)."""
    np = pytest.importorskip("numpy")
    image = pytest.importorskip("PIL.Image")
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")

    def diamond(rel: str) -> tuple[int, Any]:
        png = root / rel / "specimen.png"
        if not png.is_file():
            pytest.skip("box specimens are local only")
        a = np.array(image.open(png).convert("RGB")).astype(int)
        cx, cy = 1125, 397  # the top outlier of box B (the same page layout in every specimen)
        sub = a[cy - 120 : cy + 120, cx - 120 : cx + 120]
        m = sub.sum(axis=2) < 500
        ys, xs = np.where(m)
        return int(np.ptp(xs)) + 1, sub[m].mean(axis=0).round()

    w5, black = diamond("box_outliers/_control")
    w12, _ = diamond("box_outliers/auto_on_size_12")
    w_red, red = diamond("box_settings/box/box_edge_red")
    assert (w5, w12, w_red) == (30, 72, 30) and w12 / 12 * 5 == w5
    assert black.max() < 10 and (red[0], red[1], red[2]) == (221, 34, 34)


@pytest.mark.realdata
def test_every_seeded_corpus_page_gets_the_diamond_in_its_black_border() -> None:
    for name in ("BoxplotCora", "BoxplotPubMed", "BoxplotCiteseer"):
        mark = _figures(_fedpb())[name]["box_look"]["outlier_mark"]
        assert mark == {"shape": "diamond", "edge": "#000000", "fill": "#000000", "size": 5.0}
    sop = origin_corpus_dir() / "public" / "Techboyjohnny-98_SOP_measurement_SHAP"
    sop = sop / "OriginPro file" / "SOP_meas.opju"
    if sop.is_file():
        mark = _figures(sop)["Graph78"]["box_look"]["outlier_mark"]
        assert mark == {"shape": "diamond", "edge": "#000000", "fill": "#000000", "size": 5.0}


# ---- boxes of different colours (F-955) ---------------------------------------------------

def _ctx(**kw: Any) -> dict[str, Any]:
    opts = _opts(**kw)
    opts.update(mean=True, enable=0x04, pct_shape={}, pct_interior={})
    return {
        "opts": opts, "lines": (None, None), "b": b"", "span": (0, 0), "n_plots": 3, "size": {},
    }  # fmt: skip


def _curve(fill: str, edge: str, alpha: float = 1.0) -> dict[str, Any]:
    return {"boxFill": fill, "boxEdge": edge, "boxAlpha": alpha}


def test_each_box_adds_what_differs_from_the_first() -> None:
    curves = [
        _curve("#FF0000", "#404040"), _curve("#00FF00", "#404040"), _curve("#0000FF", "#000000")
    ]
    ctx = _ctx(mean_shape=7, mean_edge=-9)  # a mean in the border's colour
    base = bl._colours(ctx, "#FF0000", 1.0, "#404040")
    assert base is not None and base["mean"]["edge"] == "#404040"
    boxes = bl._own_boxes(curves, [c["boxEdge"] for c in curves], ctx, base)
    assert boxes is not None
    assert boxes[0] == {}  # the first box IS the look
    assert boxes[1] == {"fill": "#00FF00"}  # a fill alone: the border and what follows it stay
    assert set(boxes[2]) == {"fill", "edge", "whisker", "median", "outliers", "mean"}
    assert boxes[2]["mean"]["edge"] == "#000000"  # what follows the border follows it per box


def test_a_symbol_in_its_own_colour_does_not_follow_the_border_of_a_box() -> None:
    ctx = _ctx(mean_shape=7, mean_edge=2, mean_fill=2)  # palette 2, not automatic
    base = bl._colours(ctx, "#FF0000", 1.0, "#404040")
    curves = [_curve("#FF0000", "#404040"), _curve("#FF0000", "#000000")]
    boxes = bl._own_boxes(curves, ["#404040", "#000000"], ctx, base or {})
    assert boxes is not None and set(boxes[1]) == {"edge", "whisker", "median", "outliers"}


def test_a_box_whose_record_states_no_colour_proves_nothing() -> None:
    ctx = _ctx()
    base = bl._colours(ctx, "#FF0000", 1.0, "#404040") or {}
    for gap in ("boxFill", "boxAlpha"):
        curves = [_curve("#FF0000", "#404040"), {**_curve("#00FF00", "#404040"), gap: None}]
        assert bl._own_boxes(curves, ["#404040", "#404040"], ctx, base) is None, gap


def test_a_member_that_states_no_border_draws_the_heads_or_the_lists_black() -> None:
    """Both are the same only where the head's border is black (F-956)."""
    head = {"boxEdge": "#000000"}
    assert bl._borders([head, {}, {"boxEdge": "#DC1E1E"}]) == ["#000000", "#000000", "#DC1E1E"]
    assert bl._borders([{"boxEdge": "#404040"}, {}]) is None  # Boxplot_vegC: the members are black
    assert bl._borders([{"boxEdge": "#404040"}, {"boxEdge": "#000000"}]) == ["#404040", "#000000"]


def test_an_unread_mean_symbol_leaves_only_that_symbol_to_the_app() -> None:
    look = bl._colours(_ctx(mean_interior=1), "#FF0000", 1.0, "#404040")  # F-862: interior 1
    assert look is not None and "mean" not in look and look["fill"] == "#FF0000"
    assert bl._colours(_ctx(), "#FF0000", 1.0, "#404040")["mean"]["shape"] == "fivestar"  # type: ignore[index]


@pytest.mark.parametrize(
    ("lo", "hi", "n", "ok"),
    [(0.5, 3.5, 3, True), (0.5, 6.5, 5, False), (0.5, 3.5, 4, False), (1.0, 4.0, 3, False),
     (None, 3.5, 3, False)],
)  # fmt: skip
def test_boxes_of_different_colours_need_one_slot_per_curve(
    lo: float | None, hi: float, n: int, ok: bool
) -> None:
    """``Graph10`` of the stock pages draws an X column as a sixth box over 5 curves."""
    assert bl._on_automatic_axis({"x_from": lo, "x_to": hi}, n) is ok


# ---- realdata: per-box colours (F-955, F-956) ---------------------------------------------


def _colour_specimen(name: str) -> bytes:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "box_colours" / name / "specimen.opju"
    if not path.is_file():  # tools/plot_corpus/variant_specimens.py --family box_colours
        pytest.skip("box colour specimens are local only")
    return path.read_bytes()


@pytest.mark.realdata
def test_independent_plots_state_their_own_fill_border_and_transparency() -> None:
    """Three independent plots (``lone_*``): each record holds its plot's colours, and Origin's
    legend of the page shows the same three (read-back of every leaf equals what was set)."""
    red, green, blue = "#DC1E1E", "#1EB43C", "#1E3CDC"
    fills = [box_fields(r, ORIGIN_PALETTE) for r in _records(_colour_specimen("lone_fill_each"))]
    assert [f["boxFill"] for f in fills] == [red, green, blue]
    edges = [box_fields(r, ORIGIN_PALETTE) for r in _records(_colour_specimen("lone_border_each"))]
    assert [e["boxEdge"] for e in edges] == [red, green, blue]
    alphas = [box_fields(r, ORIGIN_PALETTE) for r in _records(_colour_specimen("lone_alpha_each"))]
    assert [a["boxAlpha"] for a in alphas] == [1.0, 0.6, 0.2]


@pytest.mark.realdata
def test_a_member_never_set_states_nothing_and_the_head_colour_is_drawn() -> None:
    """``group_fill_head``: the head is set red, the members store 0, and Origin draws every box
    red. A reader that took a member's 0 for palette black would paint two boxes black."""
    got = [box_fields(r, ORIGIN_PALETTE) for r in _records(_colour_specimen("group_fill_head"))]
    assert got[0]["boxFill"] == "#DC1E1E"
    assert all("boxFill" not in g and "boxEdge" not in g for g in got[1:])


def _stock_pages() -> Path:
    root = origin_corpus_dir() / "public" / "zihaonian_MCM" / "paper_chart"
    path = root / "Degree of impact of single stock commission changes on final returns.opju"
    if not path.is_file():
        pytest.skip("public corpus is local only")
    return path


def _significance() -> Path:
    root = origin_corpus_dir() / "public"
    hits = sorted(root.glob("*/*/Fig2/Significance_boxplot.opju")) + sorted(
        root.glob("*/Fig2/Significance_boxplot.opju")
    )
    if not hits:
        pytest.skip("public corpus is local only")
    return hits[0]


def _fills(look: dict[str, Any]) -> list[str]:
    return [{**{"fill": look["fill"]}, **own}["fill"] for own in look["boxes"]]


@pytest.mark.realdata
def test_significance_pages_give_each_box_its_own_fill_under_one_grey_border() -> None:
    """Origin's picture of ``Graph1BC``: dark blue, light blue, yellow, three times, all with a grey
    (palette 19) border (``box_colour_judge.py``: 32 of 32 pages equal over both copies)."""
    figs = _figures(_significance())
    look = figs["Graph1BC"]["box_look"]
    assert _fills(look) == ["#403990", "#80A6E2", "#FBDD85"] * 5
    assert look["edge"] == "#808080" and all("edge" not in own for own in look["boxes"])
    # interior 1, automatic fill: Origin's white circle in the border's grey (F-1171)
    assert look["mean"]["shape"] == "circle" and look["mean"]["fill"] == "#FFFFFF"
    assert look["mean"]["edge"] == "#808080"
    four = _fills(figs["Graph2"]["box_look"])
    assert four == ["#403990", "#80A6E2", "#FBDD85", "#F46F43"] * 6


@pytest.mark.realdata
def test_a_page_whose_members_store_black_borders_under_a_grey_head_is_left_alone() -> None:
    """``Boxplot_vegC``: the head's border is palette 23 and the members store 0, which is a
    black border drawn (Origin's picture) or an unset one that takes the head's: not told apart."""
    root = origin_corpus_dir() / "public" / "joyrajbanshi91_India-Land-Use" / "figure_code"
    path = root / "supplementary" / "Supplemetary_Fig_6" / "Boxplot_vegC.opju"
    if not path.is_file():
        pytest.skip("public corpus is local only")
    assert _figures(path)["Graph1"].get("box_look") is None


@pytest.mark.realdata
def test_the_stock_pages_give_a_box_its_fill_only_where_one_slot_stands_per_curve() -> None:
    figs = _figures(_stock_pages())
    look = figs["Graph82"]["box_look"]  # picture: red, blue, yellow twice; black borders
    assert _fills(look) == ["#EF0000", "#336699", "#FEC211"] * 2 and look["edge"] == "#000000"
    # Graph10 draws an X column as a sixth box over 5 curves (axis 0.5 to 6.5): no look at all
    assert figs["Graph10"].get("box_look") is None and figs["Graph10A"].get("box_look") is None
