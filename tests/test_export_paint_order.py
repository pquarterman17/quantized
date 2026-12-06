"""The export paints the curves in the order the screen does.

On the screen a later curve covers an earlier one, whatever it is; matplotlib painted areas and bars
under lines under points. ``tests/fixtures/wire/paint_order.json`` is the table of both sides (the
canvas half is ``frontend/src/lib/paintOrderFixture.test.ts``).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pytest

from quantized.calc.figure import draw_series_axes, figure_style, render_figure
from quantized.calc.figure_paint_order import BAND_TOP, CurveOrder, curve_step, curve_zorder

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "paint_order.json").read_text("utf-8")
)
STYLES: dict[str, dict[str, Any]] = {
    "line": {"color": "#d62728", "width": 6},
    "line+symbols": {"color": "#1f77b4", "marker": True, "marker_size": 8},
    "bars": {"bars": True, "color": "#2ca02c", "fill_alpha": 1, "fill_color": "#2ca02c"},
    "area": {"fill": "under", "color": "#9467bd"},
}


def _draw(kinds: list[str], errors: bool = False) -> tuple[Any, Any, list[Any]]:
    fig, ax = plt.subplots(figsize=(5, 4), dpi=60)
    x = np.arange(1.0, 6.0)
    series = [(f"S{i}", 2.0 + 0 * x + i) for i in range(len(kinds))]
    spans = [{"y": {"plus": [0.5] * 5, "minus": [0.5] * 5}} for _ in kinds] if errors else None
    arts = draw_series_axes(
        fig, ax, x, series, st=figure_style("default"), ov={},
        series_styles=[dict(STYLES[k]) for k in kinds], error_spans=spans,
    )
    return fig, ax, arts


def _bodies(ax: Any, arts: list[Any], kinds: list[str]) -> list[float]:
    """The zorder of each curve's body: its line, its bars or its fill."""
    out = []
    for art, kind in zip(arts, kinds, strict=True):
        if kind == "bars":
            out.append(float(art.patches[0].get_zorder()))
        else:
            out.append(float(art.get_zorder()))
    return out


@pytest.mark.parametrize("case", FIX["cases"], ids=[c["name"] for c in FIX["cases"]])
def test_later_curves_lie_over_earlier_ones(case: dict[str, Any]) -> None:
    kinds = case["curves"]
    _, ax, arts = _draw(kinds, bool(case.get("errors")))
    z = _bodies(ax, arts, kinds)
    if case["ordered"]:
        assert z == sorted(z) and len(set(z)) == len(z), z  # strictly later = higher
        assert max(z) < BAND_TOP
    else:
        assert set(z) <= {1.0, 2.0}  # untouched: plain layers, in the order they were added
    if case.get("errors"):
        bars = [c for c in ax.containers if type(c).__name__ == "ErrorbarContainer"]
        assert bars and all(
            float(a.get_zorder()) > max(z) for c in bars for a in _flatten(c)
        )


def _flatten(container: Any) -> list[Any]:
    out: list[Any] = []
    for part in container:
        out.extend(part if isinstance(part, (tuple, list)) else [part])
    return [a for a in out if a is not None]


def test_a_curve_keeps_its_own_order_fill_then_line() -> None:
    _, ax, arts = _draw(["line", "area"])
    lo, hi = arts[0].get_zorder(), arts[1].get_zorder()
    # The area's fill lies under its own line and over the earlier curve's line.
    assert any(lo < c.get_zorder() < hi for c in ax.collections)


def test_the_step_shrinks_with_many_curves_and_the_band_holds() -> None:
    assert curve_step(10) == 0.001 and curve_step(450) == 0.001
    assert curve_step(900) == pytest.approx(0.45 / 900)
    assert curve_zorder(399, 400) == pytest.approx(2.399)
    assert curve_zorder(899, 900) < BAND_TOP
    kinds = ["line", "bars"] * 200
    _, ax, arts = _draw(kinds)
    z = _bodies(ax, arts, kinds)
    assert z == sorted(z) and len(set(z)) == 400 and max(z) < BAND_TOP


def _pixels(kinds: list[str]) -> tuple[Any, Any]:
    fig, ax, _ = _draw(kinds)
    ax.set_xlim(0, 6)
    ax.set_ylim(0, 6)
    fig.canvas.draw()
    return fig, ax


def test_a_bar_curve_moved_after_a_line_covers_it_as_on_screen() -> None:
    # line at y = 2 (red, thick), bars up to y = 3 over it (green, opaque)
    fig, ax = _pixels(["line", "bars"])
    px, py = (int(round(v)) for v in ax.transData.transform((3.0, 2.0)))
    rgb = np.asarray(fig.canvas.buffer_rgba())[fig.canvas.get_width_height()[1] - py, px, :3]
    assert tuple(int(v) for v in rgb) == (44, 160, 44)  # the bar, not the red line
    # and the other way round: the line is later, so it is over the bar
    fig, ax = _pixels(["bars", "line"])
    px, py = (int(round(v)) for v in ax.transData.transform((3.0, 3.0)))
    rgb = np.asarray(fig.canvas.buffer_rgba())[fig.canvas.get_width_height()[1] - py, px, :3]
    assert tuple(int(v) for v in rgb) == (214, 39, 40)


def _png(
    kinds: list[str], monkeypatch: pytest.MonkeyPatch | None = None, off: bool = False
) -> bytes:
    if off and monkeypatch is not None:
        monkeypatch.setattr(CurveOrder, "apply", lambda self: False)
    out = render_figure(
        np.arange(1.0, 6.0),
        [(f"S{i}", 2.0 + np.arange(5.0) * (i + 1) * 0.3) for i in range(len(kinds))],
        fmt="png", dpi=60, series_styles=[dict(STYLES[k]) for k in kinds],
    )
    assert isinstance(out, bytes)
    return out


@pytest.mark.parametrize("kinds", [["line", "line+symbols", "line"], ["bars", "bars", "bars"]])
def test_a_figure_of_one_kind_is_byte_identical(kinds: list[str]) -> None:
    mp = pytest.MonkeyPatch()
    try:
        new = _png(kinds)
        old = _png(kinds, mp, off=True)
    finally:
        mp.undo()
    assert new == old


def test_a_mixed_figure_changes() -> None:
    mp = pytest.MonkeyPatch()
    try:
        new = _png(["line", "bars"])
        old = _png(["line", "bars"], mp, off=True)
    finally:
        mp.undo()
    assert new != old


def test_the_twin_axes_are_ordered_on_their_own(monkeypatch: pytest.MonkeyPatch) -> None:
    """Y2: ordered inside the twin; a twin is painted whole over its host (named in the PR)."""
    import matplotlib.figure

    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    x = np.arange(1.0, 6.0)
    render_figure(
        x, [("A", 2.0 + 0 * x), ("B", 1.0 + 0 * x), ("C", 3.0 + 0 * x)], fmt="png", dpi=60,
        series_styles=[dict(STYLES["line"]), dict(STYLES["line"]), dict(STYLES["bars"])],
        y2_mask=[False, True, True],
    )
    twin = kept[-1].axes[1]
    line = twin.lines[0]
    bars = next(c for c in twin.containers if hasattr(c, "patches"))
    assert bars.patches[0].get_zorder() > line.get_zorder()  # the bar curve is the later one


# ---- the second and further Y axes: the curves interleave as on screen -----------------------

TWIN_CASES = FIX["twins"]["cases"]
TWIN_STYLES = ["line", "bars", "line+symbols"]


def _twin_figure(axes: list[int]) -> Any:
    """Render curves on the given Y axes (0 = Y1) and return the matplotlib figure."""
    import matplotlib.figure

    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    mp = pytest.MonkeyPatch()
    mp.setattr(matplotlib.figure.Figure, "savefig", capturing)
    try:
        x = np.arange(1.0, 6.0)
        extra = [{"mask": [a == 2 for a in axes], "label": "Y3"}] if 2 in axes else []
        render_figure(
            x, [(f"S{i}", 2.0 + 0 * x + i) for i in range(len(axes))], fmt="png", dpi=60,
            series_styles=[dict(STYLES[TWIN_STYLES[i % 3]]) for i in range(len(axes))],
            y2_mask=[a == 1 for a in axes], extra_y=extra,
        )
    finally:
        mp.undo()
    return kept[-1]


def _body_zorders(fig: Any, axes: list[int]) -> list[float]:
    """The zorder of each curve's body, in display order, wherever the curve now sits."""
    found: list[float] = []
    per_axis: dict[int, list[Any]] = {}
    for k in sorted(set(axes)):
        ax = fig.axes[0] if k == 0 else fig.axes[1 + sorted(set(axes) - {0}).index(k)]
        per_axis[k] = ax
    used = dict.fromkeys(per_axis, 0)
    pool = [a for ax in fig.axes for a in ax.get_children()]
    for i, k in enumerate(axes):
        kind = TWIN_STYLES[i % 3]
        label = f"S{i}"
        art = [a for a in pool if a.get_label() == label or getattr(a, "_qz_label", None) == label]
        if kind == "bars":
            cont = [c for ax in fig.axes for c in ax.containers if c.get_label() == label]
            found.append(float(cont[0].patches[0].get_zorder()))
        else:
            found.append(float(art[0].get_zorder()))
        used[k] += 1
    return found


@pytest.mark.parametrize("case", TWIN_CASES, ids=[c["name"] for c in TWIN_CASES])
def test_curves_of_the_twin_axes_lie_in_display_order(case: dict[str, Any]) -> None:
    axes = case["axes"]
    fig = _twin_figure(axes)
    z = _body_zorders(fig, axes)
    if case["ordered"]:
        assert z == sorted(z) and len(set(z)) == len(z), z
        assert max(z) < BAND_TOP
        host = fig.axes[0]
        # every curve now sits in the host; the twin kept its ticks, title and limits
        assert not [a for ax in fig.axes[1:] for a in ax.lines if a.get_label().startswith("S")]
        assert [a for a in host.lines if a.get_label().startswith("S")]
    else:  # already in axis order: the twins paint whole, as before
        assert fig.axes[1].lines or fig.axes[1].containers


def test_a_twin_keeps_its_scale_when_its_curve_moves() -> None:
    fig = _twin_figure([0, 1, 0])
    twin = fig.axes[1]
    moved = next(c for c in twin.containers if c.get_label() == "S1")
    top = moved.patches[0].get_height()  # Y2 data units: S1 is 2 + 1 = 3
    assert top == pytest.approx(3.0)
    box = moved.patches[0].get_window_extent()
    lo, hi = twin.get_ylim()
    assert lo <= 0 and hi > 3
    expect = twin.transData.transform((3.0, 3.0))[1]
    assert box.y1 == pytest.approx(expect, abs=1.0)  # painted at the Y2 value, not the Y1 one


def test_interleave_is_off_for_curves_in_axis_order(monkeypatch: pytest.MonkeyPatch) -> None:
    from quantized.calc import figure_interleave

    def png() -> bytes:
        x = np.arange(1.0, 6.0)
        out = render_figure(
            x, [("A", 2.0 + 0 * x), ("B", 3.0 + 0 * x)], fmt="png", dpi=60,
            series_styles=[dict(STYLES["line"]), dict(STYLES["bars"])], y2_mask=[False, True],
        )
        assert isinstance(out, bytes)
        return out

    new = png()
    monkeypatch.setattr(figure_interleave, "needs_interleave", lambda _a: False)
    assert png() == new


def test_interleaved_pixels_follow_the_list() -> None:
    fig = _twin_figure([0, 1, 0])
    for ax in fig.axes:
        ax.figure.canvas.draw()
    host = fig.axes[0]
    z = {a.get_label(): float(a.get_zorder()) for a in host.lines if a.get_label().startswith("S")}
    bars = next(c for ax in fig.axes for c in ax.containers if c.get_label() == "S1")
    assert z["S0"] < float(bars.patches[0].get_zorder()) < z["S2"]


def test_error_bands_and_boxes_lie_over_the_grid_as_on_screen() -> None:
    fig, ax, _ = _draw(["line"], errors=True)
    band = [c for c in ax.collections if c.get_gid() == "error-boxes"]
    spec = {"error_band": True}
    x = np.arange(1.0, 6.0)
    fig2, ax2 = plt.subplots()
    draw_series_axes(
        fig2, ax2, x, [("S", 2.0 + 0 * x)], st=figure_style("default"), ov={},
        series_styles=[{**spec, "color": "#1f77b4"}],
        error_spans=[{"y": {"plus": [0.5] * 5, "minus": [0.5] * 5}}],
    )
    patches = [p for p in ax2.patches if p.get_alpha() == 0.25]
    assert patches and all(p.get_zorder() == FIX["export"][1]["zorder"] for p in patches)
    assert all(p.get_zorder() > 1.5 for p in patches)  # the grid
    assert band == []
