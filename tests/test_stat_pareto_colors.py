"""The Pareto's bar and line colours: the export draws the colours the request carries (the
wire fixture the canvas test also reads), and the Origin importer maps a user-set colour
from the layer records (F-320 to F-324): synthetic shapes in CI, the Origin 2026b specimens
as anchors that skip when absent."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import matplotlib
import pytest

from quantized.calc.figure_dist3 import draw_dist3_panel
from quantized.io.origin_project import opju_pareto_colors as mod
from quantized.io.origin_project.opju_pareto_colors import apply_pareto_colors, pareto_colors

matplotlib.use("Agg")
FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_pareto_colors.json").read_text(
        encoding="utf-8"
    )
)


def test_the_export_draws_the_requested_colours() -> None:
    import matplotlib.pyplot as plt
    from matplotlib.colors import to_hex

    fig, ax = plt.subplots()
    opts = {"type": "pareto", "count": True, "bar_color": FIX["bar_color"],
            "line_color": FIX["line_color"]}
    draw_dist3_panel(ax, "pareto", [], ["a", "a", "b"], opts, None, 1.0)
    bars = [p for p in ax.patches if str(p.get_gid()).startswith("pareto-bar-")]
    assert bars and {to_hex(p.get_facecolor()) for p in bars} == {FIX["bar_color"]}
    line = next(ln for a in fig.axes for ln in a.lines if ln.get_gid() == "pareto-line")
    assert to_hex(line.get_color()) == FIX["line_color"]
    assert [round(v * 255) for v in matplotlib.colors.to_rgb(FIX["bar_color"])] == FIX["bar_rgb"]


# ---- the decoder, on a synthetic stream ------------------------------------------------------

def _bar(rgb: str) -> bytes:
    return b"\x85\x05" + bytes.fromhex(rgb) + b"\x01\xfa\x80"


def _line(rgb: str) -> bytes:
    return b"\x8e\x01\x0a\x9e\x04" + bytes.fromhex(rgb) + b"\x01\x81\x03"


@pytest.fixture
def stream(monkeypatch: pytest.MonkeyPatch) -> Any:
    """A byte stream of two layer windows (anchors at 10 and 200) and a third (a later page)."""
    def make(bars: list[str], lines: list[str], *, anchors: int = 3) -> bytes:
        b = bytearray(b"\x00" * 600)
        b[20:20 + 9 * len(bars)] = b"".join(_bar(c) + b"\x00" for c in bars)[: 9 * len(bars)]
        at = 220
        for c in lines:
            b[at:at + len(_line(c))] = _line(c)
            at += 40
        pos = [10, 200, 500][:anchors]
        monkeypatch.setattr(mod, "page_span", lambda _b, _n: (0, 400))
        monkeypatch.setattr(mod, "_anchors", lambda _b: pos)
        return bytes(b)
    return make


def test_a_user_colour_is_mapped_and_a_default_is_not(stream: Any) -> None:
    b = stream(["1a6fdf", "dc1e1e"], ["f14040", "1e3cdc"], anchors=3)
    assert pareto_colors(b, "G") == {"pareto_bar_color": "#dc1e1e", "pareto_line_color": "#1e3cdc"}
    b = stream(["1a6fdf", "1a6fdf"], ["f14040", "f14040"])
    assert pareto_colors(b, "G") == {}  # Origin's own defaults: the user set nothing


def test_the_second_match_decides_not_the_first(stream: Any) -> None:
    b = stream(["dc1e1e", "1a6fdf"], ["1e3cdc", "f14040"])
    assert pareto_colors(b, "G") == {}  # specimens: only the second moves


@pytest.mark.parametrize(
    "bars,lines", [(["dc1e1e"], ["1e3cdc"]), (["1a6fdf"] * 3, ["f14040"] * 3), ([], [])]
)
def test_a_window_without_exactly_two_matches_reads_nothing(
    stream: Any, bars: list[str], lines: list[str]
) -> None:
    assert pareto_colors(stream(bars, lines), "G") == {}


def test_a_page_without_exactly_two_layers_reads_nothing(stream: Any) -> None:
    b = stream(["1a6fdf", "dc1e1e"], ["f14040", "1e3cdc"], anchors=1)
    assert pareto_colors(b, "G") == {}


def test_only_pareto_tagged_figures_get_colours(stream: Any) -> None:
    b = stream(["1a6fdf", "dc1e1e"], ["f14040", "1e3cdc"])
    figs = [
        {"name": "G", "curves": [{"plotType": "pareto"}]},
        {"name": "G", "layer": 2, "curves": [{"plotType": "column"}]},
    ]
    out = apply_pareto_colors(figs, b)
    assert out[0]["pareto_bar_color"] == "#dc1e1e" and "pareto_bar_color" not in out[1]


# ---- the specimens (read in place; skipped where they are not) -------------------------------

def _specimen(variant: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "pareto" / variant / "specimen.opju"
    if not root.is_dir() or not path.is_file():
        pytest.skip("pareto colour specimens not present")
    return path


def _oracle_rgb(variant: str, key: str) -> str | None:
    """The colour Origin read back, as ``#rrggbb`` (its number is ``0x01BBGGRR``)."""
    oracle = json.loads((_specimen(variant).parent / "oracle.json").read_text(encoding="utf-8"))
    n = int(float(oracle["readback"][key]["number"]))
    return f"#{n & 0xFF:02x}{(n >> 8) & 0xFF:02x}{(n >> 16) & 0xFF:02x}"


@pytest.mark.parametrize("variant,bar,line", [
    ("bar_red", True, False), ("line_red", False, True), ("line_blue", False, True),
    ("default", False, False), ("default_applied", False, False),
])
def test_the_specimens_import_with_the_colours_origin_read_back(
    variant: str, bar: bool, line: bool
) -> None:
    import sys

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))
    from score_import import import_specimen

    _books, figs, _fid = import_specimen(_specimen(variant))
    fig = next(f for f in figs if any(c.get("plotType") == "pareto" for c in f["curves"]))
    # bar fill: Origin's own read-back, computed at run time; a default (the control) is not mapped
    if bar:
        assert fig["pareto_bar_color"] == _oracle_rgb(variant, "bar_fill")
    else:
        assert "pareto_bar_color" not in fig
    if line:  # Origin's own read-back of the line colour, at run time
        assert fig["pareto_line_color"] == _oracle_rgb(variant, "line_color_tree")
    else:
        assert "pareto_line_color" not in fig
