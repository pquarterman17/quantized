"""Screen and export draw the same picture: right Y title, error band, edge symbols.

The canvas (``lib/titleLook.defaultRot``, ``uplotErrorBand``, ``uplotMarkers``) is the reference.
Its side is pinned by ``frontend/src/lib/samePicture.test.ts`` against
``tests/fixtures/wire/same_picture.json``.
"""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.figure  # noqa: E402
import matplotlib.image  # noqa: E402
import numpy as np  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure import render_figure  # noqa: E402
from quantized.calc.figure_marks import draw_marked_series  # noqa: E402

WIRE_FILE = Path(__file__).parent / "fixtures" / "wire" / "same_picture.json"
WIRE = json.loads(WIRE_FILE.read_text("utf-8"))


def _kept_figure(monkeypatch: pytest.MonkeyPatch, **kwargs: Any) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    x = np.linspace(0, 10, 11)
    render_figure(x, [("a", x), ("b", x * x / 8)], fmt="png", **kwargs)
    monkeypatch.undo()
    return kept[-1]


def test_right_title_reads_downward_like_the_canvas(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _kept_figure(monkeypatch, y2_mask=[False, True], y_label="L", y2_label="Right title")
    twin = next(a for a in fig.axes if a.get_ylabel() == "Right title")
    label = twin.yaxis.label
    assert label.get_rotation() == WIRE["right_title"]["export_rotation"] == 270
    assert WIRE["right_title"]["screen_rotation"] == 270
    fig.canvas.draw()
    box = label.get_window_extent()
    assert box.x0 >= twin.bbox.x1  # beside the plot, on its right
    assert box.x1 <= fig.bbox.x1 + 1  # not cut at the page edge
    left = next(a for a in fig.axes if a.get_ylabel() == "L")
    assert left.yaxis.label.get_rotation() == 90  # the left title is untouched


def test_error_band_is_over_the_grid_under_the_line() -> None:
    from quantized.calc import figure_errorbars as eb

    x = np.linspace(0, 10, 11)
    quads = eb.band_quads(x, x, np.full((2, 11), 0.5))
    assert quads
    ax = matplotlib.figure.Figure().subplots()
    (line,) = ax.plot(x, x)
    eb._draw_band(ax, quads, "C0")
    grid_z = 1.5  # the zorder matplotlib gives the grid and ticks (axisbelow "line")
    band = ax.patches[0]
    assert grid_z < band.get_zorder() < line.get_zorder()
    assert band.get_zorder() == WIRE["error_band"]["export_zorder"]


def _render_marker(tail_edge: bool) -> np.ndarray:
    fig = matplotlib.figure.Figure(figsize=(3, 2), dpi=100)
    ax = fig.add_axes((0.25, 0.25, 0.5, 0.5))
    x = np.array([0.0, 5.0, 10.0])
    y = np.array([1.0, 2.0, 3.0])
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 4)
    kw = {"marker": "o", "markersize": 14, "color": "#d00000", "linewidth": 1.5}
    draw_marked_series(ax, x, y, "s", kw, {"marker": True} if tail_edge else None)
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    buf.seek(0)
    return matplotlib.image.imread(buf)


def test_symbol_on_the_frame_is_whole() -> None:
    img = _render_marker(True)
    h, w = img.shape[:2]
    left_edge = int(0.25 * w)
    right_edge = int(0.75 * w)
    red = (img[..., 0] > 0.7) & (img[..., 1] < 0.3) & (img[..., 2] < 0.3)
    # The first point sits on the left frame, the last on the right: red shows OUTSIDE the axes box.
    assert red[:, : left_edge - 3].any(), "left edge symbol is cut at the frame"
    assert red[:, right_edge + 3 :].any(), "right edge symbol is cut at the frame"
    # ... and the line itself does not leave the frame.
    rows = np.where(red[:, : left_edge - 3].any(axis=1))[0]
    assert rows.size <= 22  # only the symbol's own height (14 pt at 100 dpi is about 19 px, round)


def test_a_point_outside_the_limits_stays_out() -> None:
    fig = matplotlib.figure.Figure(figsize=(3, 2), dpi=100)
    ax = fig.add_axes((0.25, 0.25, 0.5, 0.5))
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 4)
    draw_marked_series(
        ax, np.array([-0.2, 5.0]), np.array([1.0, 2.0]), "s",
        {"marker": "o", "markersize": 14, "color": "#d00000", "linewidth": 0}, {"marker": True},
    )
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    buf.seek(0)
    img = matplotlib.image.imread(buf)
    left_edge = int(0.25 * img.shape[1])
    red = (img[..., 0] > 0.7) & (img[..., 1] < 0.3) & (img[..., 2] < 0.3)
    assert not red[:, : left_edge - 3].any()


def test_lying_bar_names_shrink_before_they_drop() -> None:
    from quantized.calc.figure_category_ticks import CategoryLocator, category_step

    case = WIRE["lying_names"]
    labels = [f"Name {i:02d}" for i in range(case["count"])]
    fig = matplotlib.figure.Figure(figsize=(6, 7), dpi=100)
    ax = fig.add_axes((0.2, 0.1, 0.7, 0.8))
    ax.barh(range(1, case["count"] + 1), [1] * case["count"])
    ax.set_ylim(0.5, case["count"] + 0.5)
    # as a turned plot's X: the locator is not told it is vertical
    ax.yaxis.set_major_locator(CategoryLocator(labels, 1, 12.0))
    fig.canvas.draw()
    shown = [t for t in ax.yaxis.get_major_locator()()]
    # 7 in x 0.8 = 403 pt for 35 names: 11.5 pt a name; type 6 pt..8 pt carries all of them
    assert len(shown) == 35
    assert [t.get_fontsize() for t in ax.get_yticklabels()][0] < 12.0
    gaps = {round(b - a) for a, b in zip(shown, shown[1:], strict=False)}
    assert gaps == {1}
    # the rule itself: one line takes 1.2 font sizes (the line height) of its slot, the type shrinks first
    length, span, size = case["length"], case["span"], case["tick_size"]
    assert category_step(labels, length, size, span, True, case["line_factor"]) == 2  # at full size
    fitted = min(size, length / span / case["line_factor"])
    fitted_step = category_step(labels, length, fitted, span, True, case["line_factor"])
    assert fitted_step == case["shown_step"]
    small = category_step(labels, case["small_length"], 5.0, span, True, case["line_factor"])
    assert small == case["small_step_at_min_size"]


def test_a_slot_of_7_4_pt_names_every_category() -> None:
    from quantized.calc.figure_category_ticks import CategoryLocator

    labels = [f"Name {i:02d}" for i in range(35)]
    fig = matplotlib.figure.Figure(figsize=(6, 4.8), dpi=100)
    ax = fig.add_axes((0.2, 0.1, 0.7, 0.8))  # 3.84 in = 276 pt over 36 units: 7.7 pt a name
    ax.barh(range(1, 36), [1] * 35)
    ax.set_ylim(0.5, 35.5)
    ax.yaxis.set_major_locator(CategoryLocator(labels, 1, 12.0))
    fig.canvas.draw()
    assert len(ax.yaxis.get_major_locator()()) == 35
    assert ax.get_yticklabels()[0].get_fontsize() >= 5.0


def _edge_figure(size: float, x: Any, y: Any, ylim: tuple[float, float] = (0, 4)) -> Any:
    fig = matplotlib.figure.Figure(figsize=(3, 2), dpi=100)
    ax = fig.add_axes((0.25, 0.25, 0.5, 0.5))
    ax.set_xlim(0, 10)
    ax.set_ylim(*ylim)
    kw = {"marker": "o", "markersize": size, "color": "#d00000", "linewidth": 1.5}
    draw_marked_series(ax, np.asarray(x, float), np.asarray(y, float), "s", kw, {"marker": True})
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    return fig, ax


def test_numbers_move_out_where_a_symbol_on_the_frame_reaches_them() -> None:
    fig, ax = _edge_figure(14, [0.0, 5.0, 10.0], [0.0, 2.0, 4.0])
    assert ax.xaxis.get_tick_params(which="major")["pad"] > 3.5
    assert ax.yaxis.get_tick_params(which="major")["pad"] > 3.5
    fig.canvas.draw()
    # every number of the axis moved alike, and none overlaps the symbol's box at the corner
    labels = [t for t in ax.xaxis.get_ticklabels() if t.get_text()]
    tops = {round(t.get_window_extent().y1, 1) for t in labels}
    assert len(tops) == 1
    symbol_bottom = ax.bbox.y0 - 7 * 100 / 72 - 1
    assert next(iter(tops)) <= symbol_bottom + 1


def test_numbers_stay_put_where_no_symbol_reaches_them() -> None:
    fig, ax = _edge_figure(14, [3.0, 5.0, 7.0], [1.0, 2.0, 3.0])
    assert ax.xaxis.get_tick_params(which="major")["pad"] == 3.5
    assert ax.yaxis.get_tick_params(which="major")["pad"] == 3.5
    assert not ax.xaxis.get_ticklabels()[0].get_path_effects()


def test_a_symbol_too_big_to_clear_gets_numbers_with_a_paper_outline() -> None:
    fig, ax = _edge_figure(40, [0.0, 5.0], [0.0, 2.0])  # 20 pt of reach: more than 8 pt of move
    assert ax.xaxis.get_tick_params(which="major")["pad"] == 3.5
    assert ax.xaxis.get_ticklabels()[0].get_path_effects()
    assert ax.xaxis.get_zorder() > 3
