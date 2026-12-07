"""A symbol centred on the frame is drawn whole; an untouched plot is drawn exactly as before."""

from __future__ import annotations

import io
import re
from typing import Any

import matplotlib
import matplotlib.figure
import numpy as np
import pytest
from matplotlib.lines import Line2D

import quantized.calc.figure_marks as fm
from quantized.calc.figure_marks import draw_marked_series
from quantized.calc.figure_render import render_scope

matplotlib.rcParams["svg.hashsalt"] = "edge"


def _figure(size: float, x: Any, y: Any, colour: str = "#d00000") -> Any:
    fig = matplotlib.figure.Figure(figsize=(3, 2), dpi=100)
    ax = fig.add_axes((0.25, 0.25, 0.5, 0.5))
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 4)
    kw = {"marker": "o", "markersize": size, "color": colour, "linewidth": 1.5}
    draw_marked_series(ax, np.asarray(x, float), np.asarray(y, float), "s", kw, {"marker": True})
    return fig, ax


def _bytes(fig: Any, fmt: str) -> bytes:
    buf = io.BytesIO()
    fig.savefig(buf, format=fmt, metadata={"Date": None} if fmt == "svg" else None)
    return buf.getvalue()


def _red_outside(fig: Any) -> np.ndarray:
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    from PIL import Image

    img = np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert("RGB")).astype(int)
    red = (img[..., 0] > 180) & (img[..., 1] < 80) & (img[..., 2] < 80)
    return red[:, : int(0.25 * img.shape[1]) - 3]


def test_a_symbol_on_the_frame_is_whole() -> None:
    fig, ax = _figure(14, [0.0, 5.0, 10.0], [0.0, 2.0, 4.0])
    assert _red_outside(fig).any()
    assert ax._children.count(ax.lines[0]) == 1
    assert len(ax.lines) == 1  # the marker-only copy lives for one draw only


def test_an_untouched_plot_is_byte_identical(monkeypatch: pytest.MonkeyPatch) -> None:
    x, y = [3.0, 5.0, 7.0], [1.0, 2.0, 3.0]
    fig, _ = _figure(14, x, y)
    after = [_bytes(fig, "png"), _bytes(fig, "svg")]
    monkeypatch.setattr(fm, "note_marked_line", lambda line: None)
    base_fig, _ = _figure(14, x, y)
    assert after == [_bytes(base_fig, "png"), _bytes(base_fig, "svg")]


def test_the_artist_itself_is_never_wrapped() -> None:
    _, ax = _figure(14, [0.0, 5.0], [0.0, 2.0])
    line = ax.lines[0]
    assert isinstance(line, Line2D) and "draw" not in vars(line)


def test_a_point_outside_the_limits_stays_out() -> None:
    fig, _ = _figure(14, [-3.0, 5.0], [1.0, 2.0])
    assert not _red_outside(fig).any()


def test_a_line_in_front_stays_in_front() -> None:
    fig, ax = _figure(30, [-3.0, 0.0, 5.0], [-1.0, 0.0, 2.0])
    front = ax.plot([0, 10], [0, 0], color="#0000ff", linewidth=6, zorder=2)[0]
    order: list[Any] = []
    real = Line2D.draw

    def spy(self: Line2D, renderer: Any) -> None:
        order.append((self, self.get_linestyle()))
        real(self, renderer)

    Line2D.draw = spy  # type: ignore[method-assign]
    try:
        _bytes(fig, "png")
    finally:
        Line2D.draw = real  # type: ignore[method-assign]
    lines = [ln for ln, _ in order]
    copy = next(ln for ln in lines if ln.get_markevery() is not None)  # the marker-only copy
    assert lines.index(front) > lines.index(copy)


def test_numbers_move_out_where_a_symbol_on_the_frame_reaches_them() -> None:
    fig, ax = _figure(14, [0.0, 5.0, 10.0], [0.0, 2.0, 4.0])
    _bytes(fig, "png")
    assert ax.xaxis.get_tick_params(which="major").get("pad", 3.5) > 3.5
    assert ax.yaxis.get_tick_params(which="major").get("pad", 3.5) > 3.5


def test_numbers_stay_put_where_no_symbol_reaches_them() -> None:
    fig, ax = _figure(14, [3.0, 5.0, 7.0], [1.0, 2.0, 3.0])
    _bytes(fig, "png")
    assert ax.xaxis.get_tick_params(which="major").get("pad", 3.5) == 3.5
    assert not ax.xaxis.get_ticklabels()[0].get_path_effects()


def test_a_symbol_too_big_to_clear_gets_numbers_with_a_paper_outline() -> None:
    fig, ax = _figure(40, [0.0, 5.0], [0.0, 2.0])
    _bytes(fig, "png")
    assert ax.xaxis.get_tick_params(which="major").get("pad", 3.5) == 3.5
    assert not ax.xaxis.get_ticklabels()[0].get_path_effects()  # the numbers stay plain text
    assert ax.xaxis in ax._qz_halo_axes  # their outline is a copy under them
    with render_scope():  # the export's base rc: svg.fonttype none
        svg = _bytes(fig, "svg").decode("utf8")
    assert re.search(r"<text[^>]*>[0-9]+</text>", svg)  # the numbers are text, not outlines


def test_a_polar_axes_is_left_alone() -> None:
    fig = matplotlib.figure.Figure()
    ax = fig.add_subplot(projection="polar")
    line = ax.plot([0, 1], [1, 1], marker="o")[0]
    fm.note_marked_line(line)
    assert not hasattr(ax, "_qz_edge_lines")
