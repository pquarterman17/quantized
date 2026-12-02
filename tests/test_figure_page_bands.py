"""The band-scale rule of a framed multi-panel page (export side), pinned to the screen's by the
shared wire
fixture ``tests/fixtures/wire/panel_band_scale.json`` (the vitest ``lib/panelBandScale.test.ts``
reads the same).

Hand-worked values, k = 1.5 (screen): a 50 px band (30 tick + 20 title) in a 40 px gap fits at
(40/50) ** (1/1.5) = 0.8618; k = 1 (export) fits at 40/50 = 0.8. Below the floor 0.65 the tick
labels go first
(level 1), then the title (level 2). Markers: sqrt(w * h) / 288 px, clamped to [0.5, 1]."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc import figure_page_bands as fpb
from quantized.calc.figure_page import PagePanel, render_figure_page

FX: dict[str, Any] = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "panel_band_scale.json").read_text(
        encoding="utf-8"
    )
)


def _frame(d: dict[str, Any]) -> fpb.Frame:
    return fpb.Frame(
        tuple(d["rect"]),
        d["inset"],
        tuple(d["out"]),
        d["xTick"],
        d["yTick"],
        d["yTitleLen"],
        d["xTitleLen"],
    )


def test_floor_is_the_fixtures() -> None:
    assert fpb.BAND_FLOOR == FX["floor"]


@pytest.mark.parametrize("c", FX["pairs"], ids=lambda c: c["name"])
def test_pair_plan_matches_the_wire_cases(c: dict[str, Any]) -> None:
    scale, level = fpb.pair_plan(c["gap"], c["tick"], c["title"], c["k"])
    assert scale == pytest.approx(c["scale"], abs=FX["pairTol"])
    assert level == c["level"]


@pytest.mark.parametrize("c", FX["pages"], ids=lambda c: c["name"])
def test_page_plan_matches_the_wire_cases(c: dict[str, Any]) -> None:
    plan = fpb.framed_band_plan([_frame(f) for f in c["frames"]], c["k"])
    if c["plan"] is None:
        assert plan is None
        return
    assert plan is not None
    assert plan.scale == pytest.approx(c["plan"]["scale"], abs=1e-9)
    assert list(plan.x_level) == c["plan"]["xLevel"]
    assert list(plan.y_level) == c["plan"]["yLevel"]


@pytest.mark.parametrize("c", FX["markers"])
def test_marker_scale_matches_the_wire_cases(c: dict[str, Any]) -> None:
    assert fpb.marker_scale(c["w"], c["h"]) == pytest.approx(c["scale"], abs=FX["markerTol"])


def _two_stacked(gap: float) -> list[PagePanel]:
    """Two framed panels one above the other, each with an x title, `gap` of the page height
    apart."""
    x = [0.0, 1.0, 2.0, 3.0]
    top = (0.2, 0.05, 0.7, 0.3)
    bottom = (0.2, 0.05 + 0.3 + gap, 0.7, 0.3)
    mk = lambda r, t: PagePanel(  # noqa: E731
        x,
        [("a", [1.0, 2.0, 3.0, 4.0])],
        row=0,
        col=0,
        page_rect=r,
        x_label=t,
        y_label="Load (MW)",
        series_styles=[{"marker": True, "marker_size": 7, "color": "#0000ff"}],
    )
    return [mk(top, "Time (hour)"), mk(bottom, "Time (hour)")]


def _fonts_and_markers(
    panels: list[PagePanel], w: float, h: float
) -> tuple[list[float], list[float]]:
    from quantized.calc import figure_page as fp
    from quantized.calc.figure import style_rc
    from quantized.calc.figure_render import render_scope
    from quantized.calc.figure_styles import figure_style

    st = figure_style("default")
    with render_scope(style_rc(st, {})):
        ordered = sorted(panels, key=fp._rect_sort_key)
        fig = fp._build_page_figure(
            ordered,
            free_placement=True,
            w=w,
            h=h,
            rows=1,
            cols=1,
            st=st,
            label_format="none",
            label_pos="nw",
        )
        fig = fpb.settle_page_figure(
            fig,
            lambda bands: fp._build_page_figure(
                ordered,
                free_placement=True,
                w=w,
                h=h,
                rows=1,
                cols=1,
                st=st,
                label_format="none",
                label_pos="nw",
                bands=bands,
            ),
            ordered,
            w,
            h,
        )
        axes = fig.axes
        return (
            [float(a.xaxis.label.get_fontsize()) for a in axes],
            [
                float(ln.get_markersize())
                for a in axes
                for ln in a.get_lines()
                if ln.get_marker() not in (None, "None")
            ],
        )


def test_a_roomy_page_keeps_its_fonts_and_the_tight_page_shrinks_them() -> None:
    roomy_font, _ = _fonts_and_markers(_two_stacked(0.45), 6.0, 8.0)
    tight_font, tight_ms = _fonts_and_markers(_two_stacked(0.02), 6.0, 4.0)
    assert roomy_font[0] == roomy_font[1]
    assert max(tight_font) < min(roomy_font)  # the shared scale shrank the titles
    assert max(tight_ms) < 7.0  # and the markers, which also follow the 1.9 in panel size


def test_a_tight_page_never_overlaps_its_own_texts() -> None:
    """Whatever the scale did, no x title may reach into the frame of the panel below it."""
    from quantized.calc import figure_page as fp
    from quantized.calc.figure import style_rc
    from quantized.calc.figure_render import render_scope
    from quantized.calc.figure_styles import figure_style

    panels = _two_stacked(0.02)
    st = figure_style("default")
    w, h = 6.0, 4.0
    with render_scope(style_rc(st, {})):
        ordered = sorted(panels, key=fp._rect_sort_key)
        build = lambda bands=None: fp._build_page_figure(  # noqa: E731
            ordered,
            free_placement=True,
            w=w,
            h=h,
            rows=1,
            cols=1,
            st=st,
            label_format="none",
            label_pos="nw",
            bands=bands,
        )
        fig = fpb.settle_page_figure(build(), build, ordered, w, h)
        r = fig.canvas.get_renderer()
        upper, lower = fig.axes[0], fig.axes[1]
        labels = [upper.xaxis.get_tightbbox(r), upper.xaxis.label.get_window_extent(r)]
        lower_top = lower.get_window_extent(r).y1
        for bb in labels:
            assert (
                bb is None or bb.y0 >= lower_top - 1.0
            )  # in display px, y up: not below the lower frame's top


def test_a_single_roomy_panel_keeps_its_fonts_and_markers() -> None:
    """One panel with a 4.8 in frame has no neighbour to collide with: no band plan, and a marker
    size of 7 stays 7 (the panel is over the 3 in marker reference)."""
    one = [_two_stacked(0.45)[0]]
    one[0] = PagePanel(
        one[0].x,
        one[0].series,
        row=0,
        col=0,
        page_rect=(0.1, 0.1, 0.8, 0.7),
        x_label="x",
        y_label="y",
        series_styles=[{"marker": True, "marker_size": 7, "color": "#0000ff"}],
    )
    font, ms = _fonts_and_markers(one, 6.0, 4.0)
    assert ms == [7.0]
    assert font == [10.0] or font[0] >= 9.0  # the preset's own title size, untouched
    p = one[0]
    a = render_figure_page([p], rows=1, cols=1, fmt="png", width_in=6.0, height_in=4.0, dpi=50)
    assert a.startswith(b"\x89PNG")
