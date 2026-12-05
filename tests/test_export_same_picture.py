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
