"""No-box and dots-only box layers (F-1301, F-1303, ``opju_box_bare_look``).

Synthetic: the helpers that read curves and lines. ``realdata``: the Degree-of-impact project's
Graph124 (BoxStyle 0, mean +- SD, mean line) and Graph125 (dots only, data line), whose COM
read-back is in the ledger, and the ``DataWidth`` double of ``_BCO2`` byte 344 (F-1305).
"""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.origin_project.opju_box_bare_look import (
    _connect,
    _edges,
    _points,
    apply_bare_look,
)
from quantized.io.origin_project.opju_box_options import _unset


def test_edges_are_the_border_or_the_symbol_colour() -> None:
    curves = [
        {"boxEdge": "#111111", "color": "#222222"},
        {"boxEdge": "#333333", "color": "#444444"},
    ]
    assert _edges(curves, dots=False) == ["#111111", "#333333"]
    assert _edges(curves, dots=True) == ["#222222", "#444444"]
    assert _edges([{"boxEdge": "#111111"}, {}], dots=False) is None  # one is not stated


def test_points_need_one_known_symbol_and_a_spread() -> None:
    c = [{"symbol": "circle", "symbolSize": 10}] * 2
    assert _points(c, 0.0) == {"where": "over", "jitter": 0.0, "size": 10.0, "shape": "circle"}
    assert _points(c, 40.0)["jitter"] == 0.4  # type: ignore[index]
    assert _points(c, None) is None
    assert _points([*c, {"symbol": "square", "symbolSize": 10}], 0.0) is None
    assert _points([{"symbol": "star", "symbolSize": 10}], 0.0) is None


def test_an_automatic_line_follows_the_group() -> None:
    assert _connect({"color": "auto", "width": 2.0}, "mean") == {
        "what": "mean", "color": "group", "width": 2.0,
    }  # fmt: skip
    assert _connect({"color": "#112233", "width": 1.0}, "points")["color"] == "#112233"  # type: ignore[index]
    assert _connect(None, "mean") is None


def test_origins_unset_double() -> None:
    assert _unset(-1.23456789e-300)
    assert not _unset(0.0) and not _unset(40.0)


def test_a_figure_with_a_look_or_without_box_curves_is_left_alone() -> None:
    figs = [{"name": "G", "box_look": {"edge": "#000000"}}, {"name": "H", "curves": []}]
    assert apply_bare_look(figs, b"") == figs


_DEGREE = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


@pytest.mark.realdata
def test_realdata_graph124_and_graph125(corpus_dir: Path) -> None:
    from quantized.io.origin_project.opju_page_titles import page_span
    from quantized.io.origin_project.opju_stat_box_settings import page_box_layers

    path = corpus_dir / _DEGREE
    if not path.is_file():
        pytest.skip("Degree of impact not present")
    b = path.read_bytes()
    span = page_span(b, "Graph125")
    assert span is not None
    (dots,) = page_box_layers(b, span) or [None]
    assert dots is not None and dots["data_width"] == 0.0  # COM DataWidth 0
    span = page_span(b, "Graph124")
    assert span is not None
    (bare,) = page_box_layers(b, span) or [None]
    assert bare is not None and bare["data_width"] is None  # COM: not set (-1.2e-300)
    assert bare["box_style"] == 0 and bare["whisker"] == 4
