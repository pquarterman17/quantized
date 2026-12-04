"""Legend flag and ridgeline colours / overlap / x title of a ``.opju`` Stat page
(F-240 to F-243).

Synthetic cases build the general byte shapes; the ``realdata`` anchors read the Origin 2026b
variant specimens in place (``origin_specimens_w35``, never copied) and skip when absent. Each
expectation is computed from the variant's own ``oracle.json`` at run time.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import pytest

from origin_packing import pack_record
from quantized.io.origin_project import opju_ridgeline_style as rs
from quantized.io.origin_project.opju_ridgeline_style import apply_ridgeline_style, legend_flag
from test_io_origin_opju_stat_plots import _figures

_TAIL = rs._LIST_TAIL


def _legend(flag: int) -> bytes:
    return (
        bytes([0, flag, 0x80, 0x0D, 0, 0x37, 0, 0xF3, 0xFF, 0xC9, 0xFF, 0x8A, 1, 0x10, 0x83, 6])
        + b"Legend"
    )


@pytest.mark.parametrize(
    ("flag", "hidden"), [(0x20, False), (0x21, False), (0x30, True), (0x31, True)]
)
def test_the_legend_flag_bit_hides(flag: int, hidden: bool) -> None:
    b = b"xx" + _legend(flag)
    assert legend_flag(b, (0, len(b))) is hidden


@pytest.mark.parametrize("flag", [0x00, 0x24, 0xE0, 0x10])
def test_an_unproven_legend_flag_reads_nothing(flag: int) -> None:
    b = b"xx" + _legend(flag)
    assert legend_flag(b, (0, len(b))) is None


def test_colours_default_and_explicit_forms() -> None:
    dflt = b"\x30\x80" + bytes.fromhex("c0512e01f1404001") + bytes.fromhex("1a6fdf01") + _TAIL
    assert rs._colours(dflt, (0, len(dflt)), 3) == ["#515151", "#f14040", "#1a6fdf"]
    one = b"\x30\x80\x31" + bytes.fromhex("dc1e1e01") * 3 + _TAIL
    assert rs._colours(one, (0, len(one)), 2) == ["#dc1e1e", "#dc1e1e"]


def test_colours_fail_closed() -> None:
    dflt = b"\x30\x80" + bytes.fromhex("c0512e01f1404001") + bytes.fromhex("1a6fdf01") + _TAIL
    assert (
        rs._colours(dflt, (0, len(dflt)), 4) is None
    )  # a fourth ridge was never drawn by a specimen
    other = b"\x0c\x80" + bytes.fromhex("c0512d01f1404001") + bytes.fromhex("1a6fdf01") + _TAIL
    assert rs._colours(other, (0, len(other)), 3) is None  # another list's head
    assert rs._colours(b"\x30\x80" + bytes(12), (0, 14), 3) is None  # no palette tail


def _gap(v: int) -> bytes:
    return b"\xfa\x8e\x03" + v.to_bytes(2, "little") + b"\x32\x8e\x01\xf7\xc0\xff"


@pytest.mark.parametrize(("v", "overlap"), [(2500, 1.0), (5000, 2.0), (7500, 3.0)])
def test_overlap_reads_the_second_field(v: int, overlap: float) -> None:
    b = _gap(5000) + b"..." + _gap(v) + _gap(3000)
    assert rs._overlap(b, (0, len(b))) == overlap


@pytest.mark.parametrize("v", [3000, 6000, 0])
def test_an_unproven_overlap_value_or_a_missing_field_reads_nothing(v: int) -> None:
    b = _gap(5000) + _gap(v)
    assert rs._overlap(b, (0, len(b))) is None
    assert rs._overlap(_gap(5000), (0, 11)) is None


def _fig(*kinds: str) -> dict[str, Any]:
    return {"name": "G", "curves": [{"plotType": k} for k in kinds]}


def test_other_pages_are_untouched(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rs, "page_span", lambda b, n: (0, len(b)))
    b = _legend(0x30)
    figs = [_fig("histogram"), _fig("ridgeline", "box")]
    assert apply_ridgeline_style(figs, b) == figs


def test_a_hidden_marginal_legend_sets_show_legend(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rs, "page_span", lambda b, n: (0, len(b)))
    (out,) = apply_ridgeline_style([_fig("marginal")], _legend(0x31))
    assert out["show_legend"] is False and "ridge" not in out
    (shown,) = apply_ridgeline_style([_fig("marginal")], _legend(0x21))
    assert "show_legend" not in shown


def test_a_ridgeline_page_carries_a_ridge_block(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rs, "page_span", lambda b, n: (0, len(b)))
    b = (
        _legend(0x20)
        + _gap(5000)
        + _gap(7500)
        + b"\x30\x80\x31"
        + bytes.fromhex("dc1e1e01") * 3
        + _TAIL
    )
    (out,) = apply_ridgeline_style([_fig("ridgeline", "ridgeline")], b)
    assert out["ridge"] == {"legend": True, "colors": ["#dc1e1e", "#dc1e1e"], "overlap": 3.0}


_ROOT = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")


def _page(family: str, variant: str) -> tuple[dict[str, Any], dict[str, Any]]:
    d = _ROOT / family / variant
    if not (d / "specimen.opju").is_file():
        pytest.skip(f"{family}/{variant} specimen not present")
    figs = [f for f in _figures(d / "specimen.opju") if f.get("curves")]
    return figs[0], json.loads((d / "oracle.json").read_text(encoding="utf8"))


@pytest.mark.realdata
@pytest.mark.parametrize("family", ["ridgeline", "marginal", "qq"])
def test_realdata_legend_flag_follows_legend_show(family: str) -> None:
    """SPEC: ``Legend/Show`` 0 saves the hidden flag, 1 the drawn one (the picture agrees)."""
    hidden, shown = _page(family, "legend_hidden"), _page(family, "legend_shown")
    assert (
        hidden[0]["show_legend"] is False
        and hidden[1]["readback"]["legend_show_tree"]["number"] == 0
    )
    assert "show_legend" not in shown[0] and shown[1]["readback"]["legend_show_tree"]["number"] == 1
    # NEG: a variant that touched nothing about the legend
    assert "show_legend" not in _page(family, "default")[0]


@pytest.mark.realdata
def test_realdata_ridgeline_default_colours_and_overlap() -> None:
    """The control: grey, red, blue (``specimen.png``), two row spacings high (measured)."""
    fig, oracle = _page("ridgeline", "default")
    assert fig["ridge"]["colors"] == ["#515151", "#f14040", "#1a6fdf"]
    assert fig["ridge"]["overlap"] == 2.0 and fig["ridge"]["legend"] is True
    assert oracle["readback"]["gap"]["number"] == 0 and "title" not in fig["ridge"]


@pytest.mark.realdata
def test_realdata_single_fill_colour_is_read_for_every_ridge() -> None:
    fig, _ = _page("ridgeline", "fill_single")
    assert fig["ridge"]["colors"] == ["#dc1e1e"] * 3  # color(220,30,30) set on all three plots


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("variant", "gap", "overlap"), [("overlap_more", -50, 3.0), ("overlap_less", 50, 1.0)]
)
def test_realdata_spacing_gap_sets_the_overlap(variant: str, gap: int, overlap: float) -> None:
    fig, oracle = _page("ridgeline", variant)
    assert oracle["readback"]["gap"]["number"] == gap
    assert fig["ridge"]["overlap"] == overlap


@pytest.mark.realdata
def test_realdata_overlap_node_reads_no_overlap() -> None:
    """NEG: the ``Spacing/Overlap`` node draws nothing (picture unchanged), another shape."""
    fig, _ = _page("ridgeline", "overlap_node_50")
    assert "overlap" not in fig["ridge"]


@pytest.mark.realdata
def test_realdata_x_title_only_when_shown() -> None:
    shown, _ = _page("ridgeline", "x_title_shown")
    hidden, oracle = _page("ridgeline", "x_title")
    assert shown["ridge"]["title"] == "Renamed X title"
    assert "title" not in hidden["ridge"] and oracle["readback"]["x_title_show"] == 0
    assert (
        "title" not in _page("ridgeline", "default")[0]["ridge"]
    )  # the %(?X) template is never carried


@pytest.mark.realdata
def test_realdata_x_hidden_follows_the_xb_show_flag() -> None:
    """SPEC: XB ``show`` 0 saves flag 0x32, no x title drawn; NEG: the shown variant."""
    for variant in ("default", "x_title"):
        fig, oracle = _page("ridgeline", variant)
        assert oracle["readback"]["x_title_show"] == 0 and fig["ridge"].get("x_hidden") is True
    shown, _ = _page("ridgeline", "x_title_shown")
    assert "x_hidden" not in shown["ridge"] and shown["ridge"]["title"] == "Renamed X title"


def test_x_hidden_is_only_the_proven_flag(monkeypatch: pytest.MonkeyPatch) -> None:
    """Synthetic: 0x32 hides, 0x22 shows, no XB object proves nothing."""
    monkeypatch.setattr(rs, "page_span", lambda b, n: (0, len(b)))
    monkeypatch.setattr(rs, "_object_headers", lambda b, s, e: [(len(b), "XB")])
    flagged = lambda f: bytes([f, 1, 5, 0, 6, 0, 7, 0xFF, 8, 0xFF])  # noqa: E731 - the 10 bytes before the header
    assert rs._x_hidden(flagged(0x32), (0, 99)) is True
    assert rs._x_hidden(flagged(0x22), (0, 99)) is False
    monkeypatch.setattr(rs, "_object_headers", lambda b, s, e: [])
    assert rs._x_hidden(flagged(0x32), (0, 99)) is False

def test_a_page_that_lost_a_ridge_reads_no_colours(monkeypatch: pytest.MonkeyPatch) -> None:
    """Entries are by ridge position: with a ridge omitted they would colour the wrong ridges."""
    monkeypatch.setattr(rs, "page_span", lambda b, n: (0, len(b)))
    b = _legend(0x20) + b"\x30\x80\x31" + bytes.fromhex("dc1e1e01") * 3 + _TAIL
    fig = {**_fig("ridgeline", "ridgeline"), "curve_sheet_omitted": [{"y": "B"}]}
    (out,) = apply_ridgeline_style([fig], b)
    assert "colors" not in out["ridge"]


def _stream(plot_type: int, length: int = 560) -> tuple[bytes, int]:
    """A packed curve object whose record is ``length`` bytes (a current one is 519: another
    length is the ridgeline's inline GUID tail) and whose plot type lands on offset 76;
    ``(file bytes, tag_pos)``."""
    rec = bytearray(length)
    rec[0], rec[76] = 1, plot_type
    rec[200:230] = bytes(range(1, 31))  # a record holds style fields, never a bare run of zeros
    return pack_record(bytes(rec), prefix=b"\x00")


def test_plot_type_prefix_reads_a_record_of_another_length() -> None:
    from quantized.io.origin_project.opju_plot_kinds import rowless_kind
    from quantized.io.origin_project.opju_style_prefix import plot_type_prefix
    from quantized.io.origin_project.opju_style_record import opju_style_record

    b, tp = _stream(121)
    assert opju_style_record(b, tp) is None  # the record reader refuses a 560-byte record
    rec = plot_type_prefix(b, tp)
    assert rec is not None and rec[76] == 121
    assert rowless_kind("x_not_a_column", None, b, tp) == "ridgeline"
    assert rowless_kind("", None, b, tp) is None  # only a record with no X column
    assert plot_type_prefix(b"\x00\x00", 0) is None  # no object frames it: nothing read
    # 206 gives the row-less kind; its box / violin / strip is the page template's next
    # (opju_stat_plots fails closed to box_kind_not_decoded when the template names none)
    b206, tp206 = _stream(206)
    assert rowless_kind("x_not_a_column", None, b206, tp206) == "box"
    # NEG: 219 is shared by a histogram and a marginal strip and no evidence covers a
    # prefix-read 219, so its prefix gives nothing
    b219, tp219 = _stream(219)
    assert plot_type_prefix(b219, tp219) is not None
    assert rowless_kind("x_not_a_column", None, b219, tp219) is None


@pytest.mark.realdata
def test_realdata_an_unwalkable_violin_page_draws_violins() -> None:
    """``soil deep`` Graph1 (public corpus): its first plot's record is unwalkable, so main
    omitted all three plots (``x_not_a_column``). Through the FULL import (template step
    included) they now draw as violins A, B, C, which is what Origin's saved preview draws;
    read through ``tools/plot_corpus/score_import.import_specimen``, the real import path."""
    import sys

    from origin_corpus import origin_corpus_dir

    root = origin_corpus_dir()
    hits = sorted(root.rglob("soil deep.opju")) if root is not None else []
    if not hits:
        pytest.skip("soil deep.opju not present")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))
    from score_import import import_specimen

    _books, figs, _fid = import_specimen(hits[0])
    (g1,) = [f for f in figs if f.get("name") == "Graph1"]
    assert [(c["y"], c["plotType"]) for c in g1["curves"]] == [
        ("A", "violin"),
        ("B", "violin"),
        ("C", "violin"),
    ]
    assert not g1.get("curve_sheet_omitted")


@pytest.mark.realdata
def test_realdata_every_ridgeline_variant_binds_all_three_ridges() -> None:
    """The applied-format variants lost ridge B (unwalkable first record) until F-248; the
    fills must then follow the picture: B grey, C red, D blue (``fill_single``: all red)."""
    root = _ROOT / "ridgeline"
    if not root.is_dir():  # CI and any machine without the local specimens
        pytest.skip("ridgeline specimens not present")
    seen = 0
    for d in sorted(p for p in root.iterdir() if (p / "specimen.opju").is_file()):
        (fig,) = [f for f in _figures(d / "specimen.opju") if f.get("curves")]
        assert [c["y"] for c in fig["curves"]] == ["B", "C", "D"], d.name
        assert not fig.get("curve_sheet_omitted"), d.name
        want = ["#dc1e1e"] * 3 if d.name == "fill_single" else ["#515151", "#f14040", "#1a6fdf"]
        assert fig["ridge"]["colors"] == want, d.name
        seen += 1
    if not seen:
        pytest.skip("no ridgeline variants present")


@pytest.mark.realdata
def test_realdata_the_value_axis_is_the_decoded_y_pair() -> None:
    """F-325. SPEC ``x_range``: Origin's own read-back moves the layer's X pair (the stacking axis)
    and leaves the Y pair alone; the decoded pair follows the read-back on every variant, so the Y
    pair is the one the Stat page seeds as the ridgeline's value window (the picture's axis ends,
    measured on every ``specimen.png``, are that Y pair). NEG: the X pair, which moves."""
    root = _ROOT / "ridgeline"
    if not root.is_dir():  # CI and any machine without the local specimens
        pytest.skip("ridgeline specimens not present")
    seen: dict[str, tuple[tuple[float, float], tuple[float, float]]] = {}
    for d in sorted(p for p in root.iterdir() if (p / "specimen.opju").is_file()):
        (fig,) = [f for f in _figures(d / "specimen.opju") if f.get("curves")]
        oracle = json.loads((d / "oracle.json").read_text(encoding="utf8"))
        axes = oracle["graph"]["layers"][0]["axes"]
        assert (fig["y_from"], fig["y_to"]) == (axes["y"]["from"], axes["y"]["to"]), d.name
        # the stacking axis is drawn REVERSED by Origin's switch (B on top, F-340): the decode keeps
        # the pair in the drawn direction, the read-back as stored, so compare the pair unordered
        want_x = sorted((axes["x"]["from"], axes["x"]["to"]))
        assert sorted((fig["x_from"], fig["x_to"])) == want_x, d.name
        assert not fig.get("y_log"), d.name
        x_pair = (min(fig["x_from"], fig["x_to"]), max(fig["x_from"], fig["x_to"]))
        seen[d.name] = ((fig["y_from"], fig["y_to"]), x_pair)
    if "default" in seen and "x_range" in seen:
        assert seen["x_range"][0] == seen["default"][0]  # the value pair did not move
        assert seen["x_range"][1] != seen["default"][1]  # the stacking pair did
    if not seen:
        pytest.skip("no ridgeline variants present")
