"""A reference line's label keeps clear of the tick marks, the frame and its own line, and stands
on a backing in the plot's colour (``calc.figure_refline_box``; the canvas half is
``refLabelBox.test.ts``). Measured on the drawn figure: the tick rectangles come from each tick
mark's own marker path, not from the numbers the code under test reads."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest
from matplotlib.colors import to_rgba
from matplotlib.text import Annotation, Text
from matplotlib.transforms import Bbox

from quantized.calc.figure import render_figure
from quantized.calc.figure_refline_box import PAD_EM

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402

DPI = 100.0
K = DPI / 72.0
MIN_GAP_PT = 3.0


def _draw(lines: list[dict[str, Any]], dpi: float = DPI, **kw: Any) -> Any:
    x = [float(v) for v in range(30, 121)]
    y = [1.0 + (v % 7) for v in x]
    ov = {"ref_lines": lines, "x_lim": [30, 120], "y_lim": [0, 8], **kw.pop("overrides", {})}
    with to.capture() as caps:
        assert render_figure(x, [("I", y)], fmt="png", dpi=dpi, overrides=ov, **kw)
    fig = caps[-1][0]
    fig.set_dpi(DPI)
    fig.canvas.draw()
    return fig


def _ticks(ax: Any) -> list[Bbox]:
    """Every major tick mark's rectangle, window px, from its marker path."""
    out: list[Bbox] = []
    for axis in (ax.xaxis, ax.yaxis):
        for tick in axis.get_major_ticks():
            for line in (tick.tick1line, tick.tick2line):
                if not line.get_visible() or not tick.get_visible():
                    continue
                m = line._marker  # noqa: SLF001
                pts = m.get_path().transformed(m.get_transform()).vertices * line.get_markersize()
                px, py = line.get_transform().transform((line.get_xdata()[0], line.get_ydata()[0]))
                xs, ys = pts[:, 0] * K + px, pts[:, 1] * K + py
                out.append(Bbox([[xs.min(), ys.min()], [xs.max(), ys.max()]]))
    return out


def _boxes(fig: Any) -> list[tuple[Annotation, Bbox]]:
    ax = fig.axes[0]
    rend = fig.canvas.get_renderer()
    out = []
    for note in (t for t in ax.texts if isinstance(t, Annotation)):
        e = Text.get_window_extent(note, rend)
        pad = PAD_EM * note.get_fontsize() * K
        out.append((note, Bbox([[e.x0 - pad, e.y0 - pad], [e.x1 + pad, e.y1 + pad]])))
    return out


def _inside_frame_gap(box: Bbox, frame: Bbox) -> bool:
    return box.x0 >= frame.x0 and box.x1 <= frame.x1 and box.y0 >= frame.y0 and box.y1 <= frame.y1


def _check(fig: Any, lines: list[dict[str, Any]]) -> None:
    ax = fig.axes[0]
    frame = ax.get_window_extent()
    ticks = [t for t in _ticks(ax) if t.width > 0 or t.height > 0]
    assert ticks, "the figure has tick marks to keep clear of"
    got = _boxes(fig)
    assert len(got) == len(lines)
    for note, box in got:
        name = note.get_text()
        assert _inside_frame_gap(box, frame), f"{name}: across the frame"
        for t in ticks:
            assert not (
                box.x0 < t.x1 and t.x0 < box.x1 and box.y0 < t.y1 and t.y0 < box.y1
            ), f"{name}: over a tick mark {t}"
        rl = next(r for r in lines if r["label"] == name)
        at = ax.transData.transform((rl["value"], rl["value"]))
        if rl["axis"] == "x":
            gap = min(abs(box.x0 - at[0]), abs(box.x1 - at[0]))
            assert not box.x0 < at[0] < box.x1, f"{name}: across its own line"
        else:
            gap = min(abs(box.y0 - at[1]), abs(box.y1 - at[1]))
            assert not box.y0 < at[1] < box.y1, f"{name}: across its own line"
        assert gap / K >= MIN_GAP_PT - 1e-6, f"{name}: only {gap / K:.2f} pt from its line"
        (fx,) = note.get_path_effects()
        assert to_rgba(fx._gc["foreground"]) == to_rgba(ax.get_facecolor()[:3])  # noqa: SLF001


@pytest.mark.parametrize("axis,value", [("x", 70.0), ("y", 4.0)])
@pytest.mark.parametrize("pos", ["s", "m", "e"])
@pytest.mark.parametrize("side", ["a", "b"])
@pytest.mark.parametrize("tick_dir", ["in", "out"])
def test_a_placed_label_clears_ticks_frame_and_line(
    axis: str, value: float, pos: str, side: str, tick_dir: str
) -> None:
    lines = [{"axis": axis, "value": value, "label": "Tc", "label_pos": pos, "label_side": side}]
    _check(_draw(lines, overrides={"ticks": {"dir": tick_dir, "len": 8}}), lines)


@pytest.mark.parametrize("axis,value", [("x", 70.0), ("y", 4.0)])
def test_a_label_with_no_place_clears_ticks_frame_and_line(axis: str, value: float) -> None:
    lines = [{"axis": axis, "value": value, "label": "Tc = 9.0 K"}]
    _check(_draw(lines, overrides={"ticks": {"dir": "in", "len": 8}}), lines)


def test_the_old_top_label_stood_under_the_ticks() -> None:
    """The fault: a top label's box now starts below the longest inward tick, by a margin."""
    lines = [{"axis": "x", "value": 70.0, "label": "Tc"}]
    fig = _draw(lines, overrides={"ticks": {"dir": "in", "len": 8}})
    ax = fig.axes[0]
    (_, box), = _boxes(fig)
    assert (ax.get_window_extent().y1 - box.y1) / K >= 8.0


@pytest.mark.parametrize("style", ["default", "aps", "presentation"])
def test_a_log_axis_and_every_style_keep_the_room(style: str) -> None:
    lines = [
        {"axis": "x", "value": 70.0, "label": "Tc"},
        {"axis": "y", "value": 4.0, "label": "lim"},
    ]
    fig = _draw(lines, x_scale="log", style=style, overrides={"ticks": {"dir": "in", "len": 6}})
    _check(fig, lines)


def test_a_transparent_export_has_no_backing_colour() -> None:
    """The plot's own colour goes for the save, so the label's must go with it."""
    import io

    import matplotlib.image as mimg

    lines = [{"axis": "x", "value": 70.0, "label": "Tc"}]
    x = [float(v) for v in range(30, 121)]
    with to.capture() as caps:
        png = render_figure(
            x, [("I", [1.0] * 91)], fmt="png", dpi=DPI, transparent=True,
            overrides={"ref_lines": lines, "x_lim": [30, 120], "y_lim": [0, 8]},
        )
    fig = caps[-1][0]
    fig.set_dpi(DPI)
    fig.canvas.draw()
    (_, box), = _boxes(fig)
    img = mimg.imread(io.BytesIO(png))
    h = img.shape[0]
    corner = img[h - int(box.y1) + 1, int(box.x0) + 1]  # inside the pad, clear of the glyphs
    assert corner[3] == 0.0


def _render(
    series: list[float], lines: list[dict[str, Any]], dpi: float = DPI
) -> tuple[Any, bytes]:
    x = [30 + 90 * i / (len(series) - 1) for i in range(len(series))]
    with to.capture() as caps:
        png = render_figure(
            x, [("I", series)], fmt="png", dpi=dpi,
            overrides={"ref_lines": lines, "x_lim": [30, 120], "y_lim": [0, 8],
                       "ticks": {"dir": "in", "len": 6}},
        )
    fig = caps[-1][0]
    fig.set_dpi(DPI)
    fig.canvas.draw()
    return fig, png


def test_a_top_label_over_a_curve_moves_to_a_free_place() -> None:
    """The curve runs just under the top edge: the default row and the other side both lie on it."""
    line = {"axis": "x", "value": 70.0, "label": "Tc = 9.0 K"}
    fig, _ = _render([7.5] * 91, [line])
    ax = fig.axes[0]
    (_, box), = _boxes(fig)
    curve_y = ax.transData.transform((70, 7.5))[1]
    assert not box.y0 - 1.0 < curve_y < box.y1 + 1.0, "the label stands on the curve"
    assert box.y1 < ax.get_window_extent().y1 - 6 * K  # it went down a row, below the ticks
    _check(fig, [line])


def test_with_no_free_place_the_label_keeps_a_halo_and_the_curve_stays_visible() -> None:
    saw = [0.2 if i % 2 else 7.8 for i in range(91)]  # fills the plot from edge to edge
    line = {"axis": "x", "value": 70.0, "label": "Tc = 9.0 K"}
    fig, png = _render(saw, [line], dpi=DPI)
    (note, box), = _boxes(fig)
    assert note.get_path_effects(), "the halo stays"
    _, bare = _render(saw, [{"axis": "x", "value": 70.0}], dpi=DPI)
    import io

    import matplotlib.image as mimg
    import numpy as np

    a, b = mimg.imread(io.BytesIO(png)), mimg.imread(io.BytesIO(bare))
    h = a.shape[0]
    changed = np.argwhere(np.any(np.abs(a - b) > 1e-3, axis=2))
    assert len(changed)
    reach = PAD_EM * note.get_fontsize() * K + 1.5  # the halo, and a pixel of antialiasing
    ys = h - changed[:, 0]
    xs = changed[:, 1]
    assert xs.min() >= box.x0 - reach and xs.max() <= box.x1 + reach
    assert ys.min() >= box.y0 - reach and ys.max() <= box.y1 + reach
    # the box is not blanked: the halo takes a minor part of it (an opaque box took all of it)
    area = (box.x1 - box.x0) * (box.y1 - box.y0)
    assert len(changed) < 0.6 * area
