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
