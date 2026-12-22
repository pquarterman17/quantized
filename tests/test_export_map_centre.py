"""A map held to equal aspect (one narrow VSANS panel, a wide strip, a square) is centred.

``fig.colorbar(ax=ax)`` anchors the map against its bar, so a narrow map used to sit at the right
edge of the page with the left half empty. The ink margins are MEASURED here: from the pixels of
the PNG, and for the PDF from the tight extents of the very figure that was written (the page size
is read back from the PDF's own MediaBox).
"""

from __future__ import annotations

import io
import re
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from PIL import Image

from quantized.calc.figure_map import render_map_figure
from quantized.calc.figure_styles import figure_style

SHAPES = {"narrow": (8, 128), "wide": (128, 8), "square": (40, 40)}
PRESETS = ["default", "aps", "nature_double", "presentation"]


def _render(
    monkeypatch: pytest.MonkeyPatch, nx: int, ny: int, *, fmt: str, style: str, **kw: Any
) -> tuple[bytes, Any]:
    x, y = np.linspace(0, nx - 1, nx), np.linspace(0, ny - 1, ny)
    z = np.add.outer(y, 2.0 * x)
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **k: Any) -> None:
        kept.append(self)
        real(self, *a, **k)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    out = render_map_figure(
        x, y, z.tolist(), kind="heatmap", title="VSANS panel", x_label="x (mm)",
        y_label="y (mm)", z_label="counts", fmt=fmt, style=style, equal_aspect=True, **kw,
    )  # fmt: skip
    monkeypatch.undo()
    return out, kept[-1]


def _ink_margins(png: bytes) -> tuple[float, float, float, float, int, int]:
    img = np.asarray(Image.open(io.BytesIO(png)).convert("RGB"))
    ink = (img < 245).any(axis=2)
    rows, cols = np.where(ink.any(axis=1))[0], np.where(ink.any(axis=0))[0]
    h, w = ink.shape
    return cols[0], w - 1 - cols[-1], rows[0], h - 1 - rows[-1], w, h


def _drawn_texts(ax: Any) -> list[Any]:
    """The texts this axes draws: its titles, labels and the tick labels inside the view."""
    texts = [ax.title, ax._left_title, ax._right_title, ax.xaxis.label, ax.yaxis.label]
    for axis, (lo, hi) in ((ax.xaxis, sorted(ax.get_xlim())), (ax.yaxis, sorted(ax.get_ylim()))):
        for tick in axis.get_major_ticks():
            if lo - 1e-9 <= tick.get_loc() <= hi + 1e-9:
                texts += [tick.label1, tick.label2]
    return texts


def _text_boxes(fig: Any) -> list[tuple[str, Any]]:
    renderer = fig.canvas.get_renderer()
    out = []
    for ax in fig.axes:
        for t in _drawn_texts(ax):
            if t.get_visible() and t.get_text().strip():
                out.append((t.get_text(), t.get_window_extent(renderer)))
    return out


@pytest.mark.parametrize("style", PRESETS)
@pytest.mark.parametrize("shape", list(SHAPES))
def test_png_ink_margins_are_equal_side_to_side(
    monkeypatch: pytest.MonkeyPatch, shape: str, style: str
) -> None:
    nx, ny = SHAPES[shape]
    png, _ = _render(monkeypatch, nx, ny, fmt="png", style=style, dpi=100)
    left, right, top, bottom, w, h = _ink_margins(png)
    assert min(left, right, top, bottom) >= 0, "ink reaches the page edge"
    assert abs(left - right) <= 0.015 * w, (left, right, w)  # was: left half of the page empty
    assert abs(top - bottom) <= 0.03 * h, (top, bottom, h)
    assert left > 0.005 * w and right > 0.005 * w  # nothing is cut at the edge


@pytest.mark.parametrize("style", PRESETS)
@pytest.mark.parametrize("shape", list(SHAPES))
def test_pdf_page_is_the_preset_and_the_ink_is_centred(
    monkeypatch: pytest.MonkeyPatch, shape: str, style: str
) -> None:
    nx, ny = SHAPES[shape]
    pdf, fig = _render(monkeypatch, nx, ny, fmt="pdf", style=style)
    st = figure_style(style)
    box = re.search(rb"/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]", pdf)
    assert box, "no MediaBox"
    assert float(box.group(1)) == pytest.approx(
        st.fig_width_in * 72, abs=0.5
    )  # the preset page is kept
    assert float(box.group(2)) == pytest.approx(st.fig_height_in * 72, abs=0.5)
    ext = fig.get_tightbbox(fig.canvas.get_renderer())  # inches
    left, right = ext.x0, fig.get_figwidth() - ext.x1
    assert abs(left - right) <= 0.015 * fig.get_figwidth(), (left, right)
    assert min(left, right, ext.y0, fig.get_figheight() - ext.y1) >= -1e-6


@pytest.mark.parametrize("style", PRESETS)
@pytest.mark.parametrize("shape", list(SHAPES))
def test_no_text_collides_and_the_bar_stands_beside_the_map(
    monkeypatch: pytest.MonkeyPatch, shape: str, style: str
) -> None:
    nx, ny = SHAPES[shape]
    _, fig = _render(monkeypatch, nx, ny, fmt="png", style=style, dpi=100)
    boxes = _text_boxes(fig)
    for i, (a, ba) in enumerate(boxes):
        for b, bb in boxes[i + 1 :]:
            assert not ba.overlaps(bb), f"{a!r} collides with {b!r}"
    renderer = fig.canvas.get_renderer()
    ax, bar = fig.axes[0], fig.axes[1]
    assert not ax.get_window_extent(renderer).overlaps(bar.get_window_extent(renderer))
    # the bar is beside the map's own frame: not a page away from it
    gap_in = (bar.get_position().x0 - ax.get_position(original=False).x1) * fig.get_figwidth()
    assert 0 < gap_in < 1.2, gap_in


@pytest.mark.parametrize("shape", list(SHAPES))
def test_the_map_keeps_its_equal_aspect(monkeypatch: pytest.MonkeyPatch, shape: str) -> None:
    nx, ny = SHAPES[shape]
    _, fig = _render(monkeypatch, nx, ny, fmt="png", style="default", dpi=100)
    box = fig.axes[0].get_position(original=False)
    w, h = box.width * fig.get_figwidth(), box.height * fig.get_figheight()
    assert w / h == pytest.approx((nx - 1) / (ny - 1), rel=0.01)


def test_a_stretched_map_still_fills_the_page(monkeypatch: pytest.MonkeyPatch) -> None:
    x, y = np.linspace(0, 7, 8), np.linspace(0, 127, 128)
    z = np.add.outer(y, 2.0 * x)
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **k: Any) -> None:
        kept.append(self)
        real(self, *a, **k)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    render_map_figure(x, y, z.tolist(), kind="heatmap", fmt="png", dpi=100)  # equal_aspect False
    monkeypatch.undo()
    assert kept[-1].axes[0].get_position().width > 0.6


@pytest.mark.parametrize("side", ["right", "left", "top", "bottom"])
@pytest.mark.parametrize("shape", ["narrow", "wide", "square"])
def test_a_look_bar_beside_a_narrow_map_neither_overlaps_nor_leaves_the_page(
    monkeypatch: pytest.MonkeyPatch, shape: str, side: str
) -> None:
    """The look bar took its room off the map's narrow box: negative size, bar over the map."""
    nx, ny = SHAPES[shape]
    bar = {"show": True, "side": side, "width": 5, "length": 100, "bold": False, "italic": False}
    png, fig = _render(monkeypatch, nx, ny, fmt="png", style="default", dpi=100, look={"bar": bar})
    ax, cax = fig.axes[0], fig.axes[1]
    for a in (ax, cax):
        p = a.get_position(original=False)
        assert p.width > 0 and p.height > 0 and 0 <= p.x0 and p.x1 <= 1 and 0 <= p.y0 and p.y1 <= 1
    assert not ax.get_window_extent().overlaps(cax.get_window_extent())
    left, right, _top, _bottom, w, _h = _ink_margins(png)
    assert abs(left - right) <= 0.03 * w, (left, right)
    # Along a sliver's short side the bar is still long enough to read, and clear of the map.
    size = fig.get_figheight() if side in ("right", "left") else fig.get_figwidth()
    box = cax.get_position()
    assert (box.height if side in ("right", "left") else box.width) * size >= 1.4
    renderer = fig.canvas.get_renderer()
    assert not ax.get_tightbbox(renderer).overlaps(cax.get_tightbbox(renderer))
