"""What a framed page export drew differently from the screen (``calc/figure_page_polish``): a
shared x axis printed twice, tick labels that touch, a legend that did not scale with the page. The
shared-x and tick-thinning decisions are pinned to the screen's by
``tests/fixtures/wire/page_export_polish.json`` (the vitest ``spatialPageExport.polish.test.ts``
reads the same file).

Hand-worked: labels 30 px wide on ticks 20 px apart with 5 px to keep free are kept every 2nd tick
(2 x 20 - 30 = 10 >= 5, while every tick leaves 20 - 30 < 0)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc import figure_page_polish as fpp
from quantized.calc.figure import style_rc
from quantized.calc.figure_page import PagePanel, _build_page_figure
from quantized.calc.figure_page_settle import settle_page_figure
from quantized.calc.figure_render import render_scope
from quantized.calc.figure_styles import figure_style

FX: dict[str, Any] = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "page_export_polish.json").read_text(
        encoding="utf-8"
    )
)


@pytest.mark.parametrize("case", FX["thin"], ids=lambda c: c["name"][:40])
def test_thin_every_matches_the_wire_case(case: dict[str, Any]) -> None:
    spans = [(i * case["spacingPx"], i * case["spacingPx"] + case["labelPx"]) for i in range(12)]
    m, _phase = fpp.kept_every(spans, None, float(case["gapPx"]))
    assert m == case["every"]


def test_the_zero_tick_is_kept_when_thinning() -> None:
    spans = [(i * 12.0, i * 12.0 + 24.0) for i in range(8)]  # needs every 3rd, 8 ticks
    m, phase = fpp.kept_every(spans, 4, 6.0)
    assert m == 3 and phase == 4 % 3  # tick 4 (the zero) is one of the kept


def _build(panels: list[PagePanel], w: float, h: float) -> Any:
    st = figure_style("default")
    with render_scope(style_rc(st, {})):
        ordered = sorted(panels, key=lambda p: (p.page_rect[1], p.page_rect[0]))  # type: ignore[index]
        fig = _build_page_figure(
            ordered, free_placement=True, w=w, h=h, rows=1, cols=1, st=st,
            label_format="none", label_pos="nw",
        )
        fig.canvas.draw()
        return fig


def _panel(rect: tuple[float, float, float, float], **kw: Any) -> PagePanel:
    return PagePanel(
        x=[float(i) for i in range(0, 1600, 100)],
        series=[("a", [float(i) for i in range(16)])],
        row=0, col=0, page_rect=rect, x_label="Time (hour)", y_label="Load", x_step=100.0, **kw,
    )


def _x_texts(ax: Any) -> list[str]:
    return [t.get_text() for t in ax.get_xticklabels() if t.get_visible()]


def test_a_shared_x_panel_prints_no_x_numbers_and_no_title() -> None:
    top = _panel((0.15, 0.05, 0.7, 0.4), hide_x=True)
    bottom = _panel((0.15, 0.45, 0.7, 0.4))
    fig = _build([top, bottom], 6.0, 8.0)
    a_top, a_bottom = fig.axes[0], fig.axes[1]
    assert a_top.get_xlabel() == "" and a_bottom.get_xlabel() == "Time (hour)"
    r = fig.canvas.get_renderer()
    bb = a_top.xaxis.get_tightbbox(r)  # no band below it
    assert bb is None or bb.y0 >= a_top.get_window_extent(r).y0 - 1.5
    assert not any(t.get_visible() and t.get_text() for t in a_top.xaxis.get_ticklabels())
    assert any(_x_texts(a_bottom))


def _drawn_x(ax: Any) -> list[tuple[float, Any]]:
    """(tick value, label) of the x ticks inside the view, in order."""
    lo, hi = sorted(ax.get_xlim())
    pairs = zip(ax.xaxis.get_majorticklocs(), ax.xaxis.get_major_ticks(), strict=False)
    return [(float(v), t.label1) for v, t in pairs if lo <= v <= hi]


def test_touching_tick_labels_are_thinned_and_the_ticks_stay() -> None:
    # a 1.1 in frame with a tick every 100 units over 0..1500: the numbers would collide
    ax = _build([_panel((0.1, 0.1, 0.18, 0.5))], 6.0, 4.0).axes[0]
    drawn = _drawn_x(ax)
    shown = [lab for _v, lab in drawn if lab.get_text()]
    assert len(drawn) == 16  # every tick is still there
    assert 1 < len(shown) < len(drawn)  # some numbers are gone, not all
    r = ax.figure.canvas.get_renderer()
    boxes = sorted((lab.get_window_extent(r) for lab in shown), key=lambda b: b.x0)
    assert all(b.x0 >= a.x1 for a, b in zip(boxes, boxes[1:], strict=False))


def test_a_roomy_panel_is_not_touched() -> None:
    fig = _build([_panel((0.1, 0.1, 0.8, 0.6))], 12.0, 6.0)
    ax = fig.axes[0]
    assert not isinstance(ax.xaxis.get_major_formatter(), fpp._ThinnedFormatter)
    assert not isinstance(ax.yaxis.get_major_formatter(), fpp._ThinnedFormatter)


def _render(panels: list[PagePanel], w: float, h: float) -> bytes:
    from quantized.calc.figure_page import render_figure_page

    return render_figure_page(
        panels, rows=1, cols=1, fmt="png", dpi=100, width_in=w, height_in=h, label_format="none"
    )


def test_a_roomy_page_exports_byte_for_byte_as_before(monkeypatch: pytest.MonkeyPatch) -> None:
    """No such problem on the page: the same bytes as with the band scale alone."""
    import quantized.calc.figure_page_build as fp
    from quantized.calc import figure_page_bands as fpb

    legend = {"legend": {"show": True, "loc": "upper right"}}
    panels = [
        _panel((0.1, 0.08, 0.8, 0.38), overrides=legend),
        _panel((0.1, 0.55, 0.8, 0.38)),
    ]
    after = _render(panels, 10.0, 8.0)

    def main_only(ax: Any, panel: Any, plan: Any, idx: int, w: float, h: float) -> None:
        fpb.scale_page_axes(ax, plan, idx, panel.page_rect, w, h)

    monkeypatch.setattr(fp.fpp, "polish_page_axes", main_only)
    assert after == _render(panels, 10.0, 8.0)


def _settled(panels: list[PagePanel], w: float, h: float) -> Any:
    """The page as ``render_figure_page`` draws it, band scale included, before it is saved."""
    from quantized.calc import figure_page as fp
    from quantized.calc import figure_page_bands as fpb

    st = figure_style("default")
    ordered = sorted(panels, key=fp._rect_sort_key)

    def build(bands: fpb.BandPlan | None = None) -> Any:
        return fp._build_page_figure(
            ordered, free_placement=True, w=w, h=h, rows=1, cols=1, st=st,
            label_format="none", label_pos="nw", bands=bands,
        )

    with render_scope(style_rc(st, {})):
        return settle_page_figure(build(), build, ordered, w, h)


def test_the_legend_shrinks_with_the_page_and_its_markers_match_the_curves() -> None:
    legend = {"legend": {"show": True, "loc": "upper right"}}
    styles = [{"marker": True, "marker_size": 7, "color": "#0000ff", "legend": "Load"}]
    top = _panel((0.15, 0.05, 0.7, 0.3), overrides=legend, series_styles=styles)
    ax = _settled([top, _panel((0.15, 0.45, 0.7, 0.3))], 4.0, 3.0).axes[0]
    leg = ax.get_legend()
    marked = (ln for ln in ax.get_lines() if ln.get_marker() not in (None, "None"))
    curve = [ln.get_markersize() for ln in marked]
    keys = [h.get_markersize() for h in leg.legend_handles if hasattr(h, "get_markersize")]
    assert keys and curve
    assert keys[0] == pytest.approx(curve[0])  # the key shows the marker the curve has
    assert curve[0] < 7.0
    assert leg.get_texts()[0].get_fontsize() < figure_style("default").legend_font_size
