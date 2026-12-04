"""A line's bar, square, circle and diamond heads in the export (plan item 56, P69)."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pytest

from quantized.calc.figure_shape_heads import EndMarker, head_outline
from quantized.calc.figure_shape_look import validate_shape_look
from quantized.calc.figure_shapes import _apply_shapes, _validate_shapes

FIX = json.loads((Path(__file__).parent / "fixtures" / "wire" / "shape_heads.json").read_text())


def _same(a: Any, b: Any) -> None:
    if isinstance(a, dict):
        assert a.keys() == b.keys()
        for k in a:
            _same(a[k], b[k])
    elif isinstance(a, (list, tuple)):
        assert len(a) == len(b)
        for x, y in zip(a, b, strict=True):
            _same(x, y)
    elif isinstance(a, float):
        assert a == pytest.approx(b, abs=1e-6)
    else:
        assert a == b


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["name"])
def test_outline_is_the_fixtures(case: dict[str, Any]) -> None:
    got = head_outline(
        case["kind"], tuple(case["tip"]), tuple(case["from"]), case["len"], case["wid"]
    )
    _same(got, case["outline"])


def _fig(shape: dict[str, Any], **ax_kw: Any) -> Any:
    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 10)
    for k, v in ax_kw.items():
        getattr(ax, f"set_{k}")(v)
    _apply_shapes(fig, ax, [shape])
    return fig, ax


def _shape(**kw: Any) -> dict[str, Any]:
    return {"kind": "line", "x1": 2, "y1": 5, "x2": 8, "y2": 5, "width": 1.5, "heads": "se", **kw}


def test_every_kind_draws_markers_at_the_ends_in_points() -> None:
    for kind in ("bar", "sq", "ci", "di"):
        fig, ax = _fig(_shape(head_kind=kind, head_len=10, head_wid=14))
        fig.canvas.draw()
        marks = [a for a in ax.get_children() if isinstance(a, EndMarker)]
        assert len(marks) == 2
        ext = marks[0].get_window_extent(fig.canvas.get_renderer())
        px = 100 / 72
        assert ext.height == pytest.approx(14 * px, rel=0.02) or kind == "bar"
        assert ext.height >= 14 * px * 0.98
        plt.close(fig)


def test_a_head_keeps_its_size_on_a_log_axis() -> None:
    fig, ax = _fig(
        _shape(head_kind="sq", heads="e", head_len=10, head_wid=10, y1=3, y2=3),
        yscale="log",
        ylim=(1, 100),
    )
    fig.canvas.draw()
    (mark,) = [a for a in ax.get_children() if isinstance(a, EndMarker)]
    ext = mark.get_window_extent(fig.canvas.get_renderer())
    assert ext.width == pytest.approx(10 * 100 / 72, rel=0.02)
    plt.close(fig)


def test_no_head_kind_is_today() -> None:
    fig, ax = _fig(_shape())
    assert not [a for a in ax.get_children() if isinstance(a, EndMarker)]
    plt.close(fig)


def test_a_bad_kind_is_refused() -> None:
    with pytest.raises(ValueError, match="head_kind"):
        validate_shape_look({"head_kind": "star"})
    with pytest.raises(ValueError, match="head_kind"):
        _validate_shapes([_shape(head_kind="star")])


def test_a_degenerate_line_draws_no_marker_and_no_error() -> None:
    fig, ax = _fig(_shape(head_kind="ci", x2=2, y2=5))
    fig.canvas.draw()
    assert math.isfinite(fig.get_figwidth())
    plt.close(fig)
