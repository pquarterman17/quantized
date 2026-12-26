"""The band-scale rule of a framed multi-panel page (export side), pinned to the screen's by the
shared wire
fixture ``tests/fixtures/wire/panel_band_scale.json`` (the vitest ``lib/panelBandScale.test.ts``
reads the same).

Hand-worked values (k = 1.75, screen): a band of b px shrinks to b * s ** 1.75, so 80 px in a 55
px gap fits at
s = 0.8 (0.677 * 80 = 54) and not at 0.85 (0.752 * 80 = 60). At the floor 0.65 the same band is
37.7 px: a 35 px
gap holds it only without its tick labels (40 % title share: 15.1 px), a 10 px gap not even that,
so the title
goes too. A title of n characters at p px is n * 0.58 * p px long. Markers: sqrt(w * h) / 288 px,
clamped to [0.5, 1]."""

from __future__ import annotations

import json
import math
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from quantized.calc import figure_page_bands as fpb
from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_page_settle import settle_page_figure

FX: dict[str, Any] = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "panel_band_scale.json").read_text(
        encoding="utf-8"
    )
)


def _frame(d: dict[str, Any]) -> fpb.Frame:
    return fpb.Frame(
        inset=d["inset"],
        out=tuple(d["out"]),
        x_tick=d["xTick"],
        y_tick=d["yTick"],
        x_title_len=d["xTitleLen"],
        y_title_len=d["yTitleLen"],
        x_title_px=d["xTitlePx"],
        x_tick_px=d.get("xTickPx", 0.0),
        y_tick_px=d.get("yTickPx", 0.0),
        y_title_px=d["yTitlePx"],
        x_lines=d.get("xLines", 1),
        y_lines=d.get("yLines", 1),
    )


def _js_round(v: float) -> float:
    return float(math.floor(v + 0.5))


def stage_rects(case: dict[str, Any], out: list[fpb.Out]) -> list[fpb.Rect]:
    """The screen's ``framedRects`` for a letterboxed stage: the frames are laid in the stage
    minus the bands
    around the outermost tiled ones (``lib/framedLayout.ts``)."""
    layout = case["layout"]
    w, h = layout["stage"]
    aspect = layout["aspect"]
    norm = layout["norm"]
    tiled = [i for i, f in enumerate(case["frames"]) if not f["inset"]]

    def rects_for(fw: float, fh: float) -> list[fpb.Rect]:
        if fw / fh > aspect:
            pw, ph = fh * aspect, fh
            pl, pt = (fw - pw) / 2, 0.0
        else:
            pw, ph = fw, fw / aspect
            pl, pt = 0.0, (fh - ph) / 2
        return [
            (
                _js_round(pl + n[0] * pw),
                _js_round(pt + n[1] * ph),
                max(1.0, _js_round(n[2] * pw)),
                max(1.0, _js_round(n[3] * ph)),
            )
            for n in norm
        ]

    base = rects_for(w, h)

    def edge(pick: Callable[[fpb.Rect], float], best: float, side: int) -> float:
        return max([0.0] + [out[i][side] for i in tiled if abs(pick(base[i]) - best) <= 1])

    ml = edge(lambda r: r[0], min(base[i][0] for i in tiled), 0)
    mt = edge(lambda r: r[1], min(base[i][1] for i in tiled), 1)
    mr = edge(lambda r: r[0] + r[2], max(base[i][0] + base[i][2] for i in tiled), 2)
    mb = edge(lambda r: r[1] + r[3], max(base[i][1] + base[i][3] for i in tiled), 3)
    return rects_for(max(1.0, w - ml - mr), max(1.0, h - mt - mb))


def _rects_at(case: dict[str, Any]) -> fpb.RectsAt:
    layout = case["layout"]
    if layout["kind"] == "fixed":
        fixed: list[fpb.Rect] = [(r[0], r[1], r[2], r[3]) for r in layout["rects"]]
        return lambda _out: fixed
    return lambda out: stage_rects(case, out)


def _plan_dict(plan: fpb.BandPlan | None) -> dict[str, Any] | None:
    if plan is None:
        return None
    return {
        "scale": plan.scale,
        "xDrop": list(plan.x_drop),
        "yDrop": list(plan.y_drop),
        "xChars": list(plan.x_chars),
        "yChars": list(plan.y_chars),
    }


def test_floor_is_the_fixtures() -> None:
    assert fpb.BAND_FLOOR == FX["floor"]


@pytest.mark.parametrize("c", FX["cases"], ids=lambda c: c["name"][:48])
def test_page_plan_matches_the_wire_cases(c: dict[str, Any]) -> None:
    frames = [_frame(f) for f in c["frames"]]
    got = _plan_dict(fpb.framed_band_plan(frames, _rects_at(c), c["k"], c["clip"]))
    if c["plan"] is None:
        assert got is None
        return
    assert got is not None
    assert got["scale"] == pytest.approx(c["plan"]["scale"], abs=1e-9)
    for key in ("xDrop", "yDrop", "xChars", "yChars"):
        assert got[key] == c["plan"][key], key
    plan = fpb.framed_band_plan(frames, _rects_at(c), c["k"], c["clip"])
    assert plan is not None and list(plan.x_fit) == c["plan"].get("xFit", [])


def test_the_real_fig_cccverror_page_keeps_its_tick_labels_at_the_largest_fitting_step() -> None:
    """Brute force, independent of the search: the largest step whose layout fits every row and
    column gap."""
    c = next(c for c in FX["cases"] if "fig_CCCVerror" in c["name"])
    frames = [_frame(f) for f in c["frames"]]
    plan = fpb.framed_band_plan(frames, _rects_at(c), c["k"], c["clip"])
    assert plan is not None
    assert not any(plan.x_drop) and not any(plan.y_drop)  # numbers on the axes are kept
    tiled = [i for i, f in enumerate(frames) if not f.inset]

    def fits(s: float) -> bool:
        zero = [0] * len(frames)
        out = fpb.scaled_outs(frames, s, zero, zero, c["k"])
        rects = _rects_at(c)(out)
        assert rects is not None
        for i in tiled:
            for j in tiled:
                a, b = rects[i], rects[j]
                if i == j:
                    continue
                shares_column = min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0]) > 0
                if (
                    shares_column
                    and b[1] >= a[1] + a[3] - 1
                    and b[1] - (a[1] + a[3]) + 0.5 < out[i][3]
                ):
                    return False
                shares_row = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1]) > 0
                if (
                    shares_row
                    and b[0] >= a[0] + a[2] - 1
                    and b[0] - (a[0] + a[2]) + 0.5 < out[j][0] + out[i][2]
                ):
                    return False
        return True

    best = next(s for s in (round(1 - 0.05 * n, 2) for n in range(8)) if fits(s))
    assert plan.scale == pytest.approx(best)
    # The old rule measured the gaps of the scale-1 layout and dropped the top row's tick
    # labels; in the layout at the floor they fit, because the stage grows the frames when
    # the bands shrink.


@pytest.mark.parametrize("c", FX["markers"])
def test_marker_scale_matches_the_wire_cases(c: dict[str, Any]) -> None:
    assert fpb.marker_scale(c["w"], c["h"]) == pytest.approx(c["scale"], abs=FX["markerTol"])


def test_ellipsize_keeps_the_stated_length() -> None:
    assert fpb.ellipsize("State of Power (W)", 8) == "State o…"
    assert fpb.ellipsize("short", 8) == "short"


def _two_stacked(gap: float) -> list[PagePanel]:
    """Two framed panels one above the other, each with an x title and an X range of its own,
    `gap` of the page height apart."""
    x = [0.0, 1.0, 2.0, 3.0]
    top = (0.2, 0.05, 0.7, 0.3)
    bottom = (0.2, 0.05 + 0.3 + gap, 0.7, 0.3)

    def mk(r: tuple[float, float, float, float], t: str) -> PagePanel:
        return PagePanel(
            x if r == bottom else [v * 2 for v in x],  # or they would share the axis below
            [("a", [1.0, 2.0, 3.0, 4.0])],
            row=0,
            col=0,
            page_rect=r,
            x_label=t,
            y_label="Load (MW)",
            series_styles=[{"marker": True, "marker_size": 7, "color": "#0000ff"}],
        )

    return [mk(top, "Time (hour)"), mk(bottom, "Time (hour)")]


def _settled(panels: list[PagePanel], w: float, h: float) -> Any:
    from quantized.calc import figure_page as fp
    from quantized.calc.figure import style_rc
    from quantized.calc.figure_render import render_scope
    from quantized.calc.figure_styles import figure_style

    st = figure_style("default")
    with render_scope(style_rc(st, {})):
        ordered = sorted(panels, key=fp._rect_sort_key)

        def build(bands: fpb.BandPlan | None = None) -> Any:
            return fp._build_page_figure(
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

        return settle_page_figure(build(), build, ordered, w, h)


def _fonts_and_markers(
    panels: list[PagePanel], w: float, h: float
) -> tuple[list[float], list[float]]:
    fig = _settled(panels, w, h)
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
    fig = _settled(_two_stacked(0.02), 6.0, 4.0)
    r = fig.canvas.get_renderer()
    upper, lower = fig.axes[0], fig.axes[1]
    lower_top = lower.get_window_extent(r).y1
    for bb in (upper.xaxis.get_tightbbox(r), upper.xaxis.label.get_window_extent(r)):
        assert (
            bb is None or bb.y0 >= lower_top - 1.0
        )  # display px, y up: not below the lower frame's top


def test_a_single_roomy_panel_keeps_its_fonts_and_markers() -> None:
    """One panel with a 4.8 in frame has no neighbour to collide with: no band plan, and a marker
    size of 7 stays 7 (the panel is over the 3 in marker reference)."""
    base = _two_stacked(0.45)[0]
    one = PagePanel(
        base.x,
        base.series,
        row=0,
        col=0,
        page_rect=(0.1, 0.1, 0.8, 0.7),
        x_label="x",
        y_label="y",
        series_styles=[{"marker": True, "marker_size": 7, "color": "#0000ff"}],
    )
    font, ms = _fonts_and_markers([one], 6.0, 4.0)
    assert ms == [7.0]
    assert font[0] >= 9.0  # the preset's own title size, untouched
    png = render_figure_page([one], rows=1, cols=1, fmt="png", width_in=6.0, height_in=4.0, dpi=50)
    assert png.startswith(b"\x89PNG")


def test_drop_lines_keeps_one_ellipsized_line_of_a_wrapped_title() -> None:
    """DROP_LINES (the screen's twin: ``scaledAxis``): the lines of a wrapped title are joined into
    one and cut to the panel; the extra lines no longer take band room."""
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib.figure import Figure

    fig = Figure()
    ax = fig.add_subplot()
    ax.set_xlabel("State of Power\nfrom 1C HPPC\ntest (W)")
    fpb.scale_axes(ax, 0.65, (fpb.DROP_TICKS | fpb.DROP_LINES, 12), (0, None), (300.0, 100.0))
    assert ax.xaxis.label.get_text() == "State of Po…"
    one = fpb.Frame(False, (0.0, 0.0, 0.0, 82.0), 24 / 82, 1.0, 0.0, 0.0, 11.0, 14.0, 3, 1)
    kept = fpb.scaled_outs([one], 0.65, [fpb.DROP_LINES], [0], 1.75)[0][3]
    assert kept == pytest.approx((24 + 82 - 24 - 27.5) * 0.65**1.75)
