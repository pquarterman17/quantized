"""Size bubbles and text symbols at the frame are whole; a symbol centred outside it is absent."""

from __future__ import annotations

import io
from typing import Any

import matplotlib
import matplotlib.figure
import numpy as np
from PIL import Image

from quantized.calc.figure_line_style import _marked
from quantized.calc.figure_marks import draw_marked_series

RED = "#d00000"


def _fig(spec: dict[str, Any], x: Any, y: Any, marker: bool = True) -> Any:
    fig = matplotlib.figure.Figure(figsize=(3, 2), dpi=100)
    ax = fig.add_axes((0.25, 0.25, 0.5, 0.5))
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 4)
    kw = {"marker": "o", "markersize": 14, "color": RED, "linewidth": 1.5}
    draw_marked_series(ax, np.asarray(x, float), np.asarray(y, float), "s", kw, spec)
    return fig


def _red(fig: Any) -> Any:
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    img = np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert("RGB")).astype(int)
    return (img[..., 0] > 150) & (img[..., 1] < 90) & (img[..., 2] < 90)


def _outside(red: Any) -> int:
    h, w = red.shape
    return int(red[:, : int(0.25 * w) - 3].sum() + red[:, int(0.75 * w) + 3 :].sum())


def test_a_size_bubble_on_the_frame_is_whole() -> None:
    fig = _fig({"marker": True, "size_by": [30, 30, 30]}, [0, 5, 10], [0, 2, 4])
    assert _outside(_red(fig)) > 20
    assert len(fig.axes[0].collections) == 1  # the split copies live for one draw only


def test_a_text_symbol_on_the_frame_is_whole() -> None:
    fig = _fig({"marker": True, "marker_text": "M", "marker_size": 20}, [0, 5, 10], [0, 2, 4])
    assert _outside(_red(fig)) > 0


def test_a_text_symbol_centred_outside_is_absent() -> None:
    fig = _fig({"marker": True, "marker_text": "M", "marker_size": 20}, [-3, 5, 13], [-1, 2, 5])
    assert _outside(_red(fig)) == 0
    assert all(t.get_visible() for t in fig.axes[0].texts)  # shown again after the draw


def test_a_symbol_centred_outside_is_not_cut_in_the_corner() -> None:
    fig = _fig({"marker": True, "symbol_gap": 3}, [-0.3, 5, 10.3], [-0.1, 2, 4.1])
    red = _red(fig)
    h, w = red.shape
    corner = red[int(0.25 * h) : int(0.25 * h) + 12, int(0.25 * w) : int(0.25 * w) + 12]
    assert not corner.any() or corner.sum() < 12  # only the line reaches the corner
    assert _marked(fig.axes[0].lines[0])(0)  # untouched outside a draw


def test_a_gap_stops_at_the_frame_when_the_symbol_is_absent() -> None:
    fig = _fig({"marker": True, "symbol_gap": 8}, [-0.3, 5, 10.3], [-0.1, 2, 4.1])
    line = fig.axes[0].lines[0]
    seen: list[list[bool]] = []
    orig = line.draw

    def spy(renderer: Any) -> None:
        seen.append([_marked(line)(i) for i in range(3)])
        orig(renderer)

    line.draw = spy
    _red(fig)
    assert seen and seen[0] == [False, True, False]
