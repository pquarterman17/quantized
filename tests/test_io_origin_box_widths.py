"""The line widths and symbol size of a box page (F-885, F-887): read in Origin points, scaled
by the page's one scale (``calc.figure_page_scale``) on an export, drawn as typed once changed.

Synthetic: chunks and records built byte by byte. Realdata (skipped without the local corpus):
the box layers of FedPB and SOP_meas, the expectation recomputed from the raw chunks at run time.
"""

from __future__ import annotations

import struct
from typing import Any

import matplotlib
import pytest

matplotlib.use("Agg")

from origin_corpus import has_project, origin_corpus_dir  # noqa: E402
from quantized.calc import figure_page_scale as fps  # noqa: E402
from quantized.io.origin_project import opju_box_look as bl  # noqa: E402
from quantized.io.origin_project.curve_style_box import box_fields  # noqa: E402
from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE  # noqa: E402

AUTO = 0x00FF0000


def _chunk(whisker: int = AUTO, caps: int = AUTO, median: int = AUTO) -> bytes:
    c = bytearray(641)
    for at, v in ((65, whisker), (73, caps), (81, median)):
        struct.pack_into("<I", c, at, v)
    return bytes(c)


def _set(pt: float) -> int:
    return 0x01000000 | round(pt * 500)


def test_a_set_width_reads_in_points_and_an_automatic_one_is_left_out() -> None:
    got = bl.plot_line_widths([_chunk(whisker=_set(3), median=_set(0.5))] * 2)
    assert got == {"whisker": 3.0, "median": 0.5}  # caps are automatic: no key
    assert bl.plot_line_widths([_chunk(), _chunk()]) == {}
    assert bl.plot_line_widths([_chunk(caps=0x010005DC)]) == {"caps": 3.0}  # the specimen's dword


def test_boxes_that_differ_or_a_dword_that_is_no_width_leave_that_width_out() -> None:
    mixed = [_chunk(whisker=_set(3), median=_set(1)), _chunk(whisker=_set(2), median=_set(1))]
    assert bl.plot_line_widths(mixed) == {"median": 1.0}  # whisker differs, median does not
    assert bl.plot_line_widths([_chunk(whisker=_set(3)), _chunk()]) == {}  # one automatic
    assert bl.plot_line_widths([_chunk(whisker=0x7F0005DC)]) == {}  # byte 3 is not "set"
    assert bl.plot_line_widths([_chunk(whisker=_set(0))]) == {}  # 0 pt
    # byte 2: 0x00 (specimens) and 0xFF (corpus) are set; any other value is not proven
    assert bl.plot_line_widths([_chunk(whisker=0x01000000 | 500)]) == {"whisker": 1.0}
    assert bl.plot_line_widths([_chunk(whisker=0x01FF0000 | 500)]) == {"whisker": 1.0}
    assert bl.plot_line_widths([_chunk(whisker=0x01800000 | 500)]) == {}
    assert bl.plot_line_widths([_chunk(whisker=_set(11))]) == {}  # outside 0.1 to 10 pt
    assert bl.plot_line_widths([_chunk(), b"\x00" * 10]) == {}  # a chunk too short
    assert bl.plot_line_widths([]) == {}


def _record(width: int, role: int = 33) -> bytes:
    r = bytearray(519)
    r[76] = 0xCE
    r[6] = role
    struct.pack_into("<I", r, 194, 0x01999966)
    struct.pack_into("<H", r, 208, width)
    return bytes(r)


def test_the_border_width_is_the_heads_record_u16() -> None:
    assert box_fields(_record(1500), ORIGIN_PALETTE)["boxEdgeWidth"] == 3.0
    assert "boxEdgeWidth" not in box_fields(_record(1500, role=17), ORIGIN_PALETTE)  # a member
    assert "boxEdgeWidth" not in box_fields(_record(0), ORIGIN_PALETTE)


def test_the_border_width_must_be_one_value_in_range() -> None:
    assert bl._edge_width([{"boxEdgeWidth": 1.5}, {}, {"boxEdgeWidth": 1.5}]) == 1.5
    assert bl._edge_width([{"boxEdgeWidth": 1.5}, {"boxEdgeWidth": 2.0}]) is None
    assert bl._edge_width([{}]) is None
    assert bl._edge_width([{"boxEdgeWidth": 40.0}]) is None


# ---- the page scale ------------------------------------------------------------------------------


def _look(**kw: Any) -> dict[str, Any]:
    base = {
        "edge_width": 1.5,
        "median_width": 1.0,
        "whisker_width": 2.0,
        "whisker_dash": None,
        "mean": {"shape": "fivestar", "size": 10.0, "fill": "#ff0000", "edge": "#ff0000"},
        "percentiles": [
            {"p": "max", "shape": "hbar", "size": 10.0, "fill": None, "edge": "#ff0000"}
        ],
    }
    return {**base, **kw}


def test_only_the_sizes_the_look_lists_as_origins_are_scaled() -> None:
    look = _look(origin_sized=["edge_width", "median_width"])
    look["mean"]["origin_pt"] = True
    out = fps.scale_box_layout({"looks": [look, None], "span": 3}, 0.5, 10.0, 16.0)
    assert out is not None and out["span"] == 3 and out["looks"][1] is None
    got = out["looks"][0]
    assert got["edge_width"] == 0.75 and got["median_width"] == 0.5
    assert got["whisker_width"] == 2.0  # typed by the user: as typed
    # a symbol is FIXED (F-1211): the app's 10 pt tick size times 10 pt over Origin's 16 pt ticks
    assert got["mean"]["size"] == 6.25 and got["mean"]["origin_pt"] is True  # kept: already sized
    assert got["percentiles"][0]["size"] == 10.0  # not Origin's
    assert got["origin_sized"] == ["edge_width", "median_width"]  # kept: tags the artists


def test_a_whisker_dash_is_not_scaled_and_nothing_scales_without_a_page() -> None:
    look = _look(origin_sized=["whisker_width"], whisker_dash=[4.0, 2.0])
    assert fps.scale_box_layout({"looks": [look]}, 2.0)["looks"][0]["whisker_dash"] == [4.0, 2.0]  # type: ignore[index]
    layout = {"looks": [look]}
    assert fps.scale_box_layout(layout, None) is layout
    assert fps.scale_box_layout(None, 2.0) is None
    assert fps.scale_box_layout({"looks": []}, 2.0) == {"looks": []}


def test_the_export_draws_caps_in_their_own_width() -> None:
    import numpy as np

    from quantized.calc.figure_box_look import apply_box_looks
    from quantized.calc.statplots import box_stats

    def widths(**extra: Any) -> list[float]:
        import matplotlib.pyplot as plt

        fig, ax = plt.subplots()
        data = np.arange(1.0, 11.0)
        parts = ax.boxplot([data], positions=[1.0])
        look = {
            "style": "box", "fill": "#669999", "fill_alpha": 1.0, "edge": "#000000",
            "edge_width": 1.0, "median": "#000000", "median_width": 1.0, "whisker": "#000000",
            "whisker_width": 2.0, "whisker_dash": None, "cap": 50.0, "width": 0.6,
            "outliers": None, "mean": None, "median_mark": None, "percentiles": [], **extra,
        }  # fmt: skip
        apply_box_looks(ax, parts, [look], [data], [box_stats(data)], [1.0])
        out = sorted({line.get_linewidth() for line in ax.get_lines()})
        plt.close(fig)
        return out

    assert widths() == [1.0, 2.0]  # median 1, whiskers and caps 2
    assert widths(cap_width=0.5) == [0.5, 1.0, 2.0]


# ---- realdata ------------------------------------------------------------------------------------


@pytest.mark.realdata
def test_every_box_layer_of_the_corpus_reads_the_widths_its_chunks_state() -> None:
    import struct as st

    from quantized.io.origin_project import read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
    from quantized.io.origin_project.opju_page_titles import page_span
    from quantized.io.origin_project.opju_stat_box_settings import page_box_blocks, symbol_size
    from quantized.io.origin_project.opju_stat_labels import _plot_chunks

    root = origin_corpus_dir()
    # the pages that hold a look (a walk of the whole corpus takes minutes): FedPB's three, SOP_meas
    names = {"FedPB.opju", "SOP_meas.opju"}
    paths = [p for p in sorted(root.rglob("*.opju")) if p.name in names and has_project(p)]
    if not paths:
        pytest.skip("origin corpus is local only")
    seen = 0
    for path in paths:
        raw = path.read_bytes()
        if b"_BCO2" not in raw:
            continue
        primary, books = read_origin_project_all(path)
        figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary)
        for fig in figs:
            look = fig.get("box_look")
            if not look:
                continue
            span = page_span(raw, str(fig["name"]))
            assert span is not None
            chunks = _plot_chunks(raw[span[0] : span[1]])
            widths = look.get("widths", {})
            for key, at in (("whisker", 65), ("caps", 73), ("median", 81)):
                dwords = {st.unpack_from("<I", c, at)[0] for c in chunks}
                want = None
                if len(dwords) == 1:
                    (d,) = dwords
                    want = (d & 0xFFFF) / 500 if d >> 24 == 1 else None
                assert widths.get(key) == want, (path.name, fig["name"], key)
            blocks = page_box_blocks(raw, span)
            assert blocks is not None
            size = symbol_size(blocks[fig["layer"] - 1] or b"")
            for mark in [look.get("mean"), *look.get("percentiles", [])]:
                if mark:
                    assert mark.get("size") == size, (path.name, fig["name"])
            seen += 1
    assert seen >= 1
