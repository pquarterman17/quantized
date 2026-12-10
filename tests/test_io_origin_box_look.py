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


def test_a_member_states_no_border_and_a_gradient_no_fill() -> None:
    member = box_fields(_record(edge=0, role=17), ORIGIN_PALETTE)
    assert "boxEdge" not in member and member["boxFill"] == "#669999"
    assert "boxFill" not in box_fields(_record(mode=2), ORIGIN_PALETTE)
    # the list's zero of a 0x19 member is not a palette black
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
    "bad", [{"mean_interior": 1}, {"mean_shape": 99}, {"mean_edge": 40}, {"mean_fill": 77}]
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
