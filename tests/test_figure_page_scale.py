"""Origin's sizes on an exported page (``calc.figure_page_scale``, F-470 to F-479, F-1210).

The rule: every MARK and LINE that is Origin's (points of ITS page) is drawn times ``f = ref_frac *
width / ref_width``, so its share of the page is constant; every TEXT is FIXED (owner 2026-12-15,
``calc.figure_origin_text``): the preset's tick size times its ratio to Origin's tick size, the
same point size at 4, 6 and 12 inches. Measured in the SVG the export writes, not read off the
picture; a size the user set stays as typed; a page without ``origin_page`` is byte-identical.
"""

from __future__ import annotations

import re

import numpy as np
import pytest
from matplotlib import figure
from matplotlib.backends.backend_agg import FigureCanvasAgg

from quantized.calc import figure_page_fit as fpf
from quantized.calc import figure_page_scale as fps
from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_styles import figure_style

TRUE_IN = 11.41  # a falcon page: 6846 px at 600 per inch
BASE = figure_style("default").font_size  # the app's tick size the text is anchored to
TITLE18 = BASE / fps.TICK_RATIO  # a title of 18 pt with no decoded tick: ratio 18 / (18 * 0.9)
X = np.linspace(0.0, 10.0, 40)


def _panel(
    styles: list[dict[str, object]] | None = None,
    text: dict[str, float] | None = None,
    overrides: dict[str, object] | None = None,
) -> PagePanel:
    return PagePanel(
        x=X,
        series=[("a", np.sin(X)), ("b", np.cos(X))],
        row=0,
        col=0,
        page_rect=(0.12, 0.08, 0.84, 0.78),
        x_label="Time (hour)",
        y_label="Temperature (K)",
        series_styles=styles
        or [
            {"color": "#000000", "width": 1.5, "origin_sized": ["width"]},
            {
                "color": "#ff0000",
                "width": 0,
                "marker": True,
                "marker_size": 7,
                "origin_sized": ["marker_size"],
            },
        ],
        origin_text=text if text is not None else {"x_title": 18, "y_title": 18},
        overrides=overrides,
    )


def _svg(panel: PagePanel, width_in: float, scale: bool = True) -> str:
    out = render_figure_page(
        [panel],
        rows=1,
        cols=1,
        fmt="svg",
        width_in=width_in,
        height_in=width_in * 0.7,
        label_format="none",
        origin_page={"ref_width_in": TRUE_IN} if scale else None,
    )
    return out.decode("utf-8")


def _page_pt(svg: str) -> float:
    return float(re.search(r'viewBox="0 0 ([\d.]+)', svg).group(1))  # type: ignore[union-attr]


def _data_line_width(svg: str) -> float:
    widths = [
        float(m)
        for m in re.findall(r"stroke: #000000; stroke-width: ([\d.]+); stroke-linecap", svg)
    ]
    return widths[0]


def _font_size(svg: str, text: str) -> float:
    m = re.search(rf"font-size: ([\d.]+)px[^>]*>{re.escape(text)}<", svg)
    assert m, text
    return float(m.group(1))


def _band(svg: str) -> float:
    """The band scale the page's text was shrunk by where two texts would collide: the largest tick
    label over the preset's tick size (the existing guard, ``figure_page_bands``)."""
    ticks = [float(v) for v in re.findall(r"font-size: ([\d.]+)px[^>]*>[0-9.]+<", svg)]
    return max(ticks) / BASE


def _marker_diameter(svg: str) -> float:
    """The circle marker's extent: the def path with curves (the ticks are straight lines)."""
    for m in re.finditer(r'<path id="m[0-9a-f]+" d="([^"]+)"', svg):
        if "C" in m.group(1):
            nums = [float(v) for v in re.findall(r"-?\d+\.?\d*", m.group(1))]
            xs = nums[0::2]
            return max(xs) - min(xs)
    raise AssertionError("no circle marker")


def _marker_outer(svg: str) -> float:
    """The circle marker's drawn width: its path and the edge stroked round it (F-1539)."""
    for d, style in re.findall(r'<path id="m[0-9a-f]+" d="([^"]+)" style="([^"]*)"', svg):
        if "C" in d:
            width = re.search(r"stroke-width: ([\d.]+)", style)
            return _marker_diameter(svg) + (float(width.group(1)) if width else 1.0)
    raise AssertionError("no circle marker")


@pytest.mark.parametrize("width_in", [4.0, 6.0, 12.0])
def test_sizes_are_origins_points_times_f_so_shares_of_the_page_are_constant(
    width_in: float,
) -> None:
    svg = _svg(_panel(), width_in)
    f = width_in / TRUE_IN
    assert _page_pt(svg) == pytest.approx(width_in * 72.0, rel=1e-3)
    assert _data_line_width(svg) == pytest.approx(1.5 * f, rel=1e-3)
    assert _marker_outer(svg) == pytest.approx(7 * f, rel=2e-2)  # with its edge, as Origin's
    # text is FIXED: the same point size at every export width (owner 2026-12-15)
    assert _font_size(svg, "Time (hour)") == pytest.approx(TITLE18, rel=1e-3)
    y_title = _font_size(svg, "Temperature (K)")
    if width_in > 5:
        assert y_title == pytest.approx(TITLE18, rel=1e-3)
    # a 4 in page: the y title does not reach the page edge and the existing fit guard shrinks it
    else:
        assert fpf.MIN_SCALE * TITLE18 <= y_title <= TITLE18
    # Origin's share of its page width: 7 pt marker over 11.41 in x 72 pt
    assert _marker_outer(svg) / _page_pt(svg) == pytest.approx(7 / (TRUE_IN * 72), rel=2e-2)


def test_a_size_the_user_set_after_the_import_is_drawn_as_typed() -> None:
    edited = _panel(
        [
            {"color": "#000000", "width": 3.0},  # edited: no longer listed as Origin's
            {"color": "#ff0000", "width": 0, "marker": True, "marker_size": 9},
        ]
    )
    svg = _svg(edited, 6.0)
    assert _data_line_width(svg) == pytest.approx(3.0, rel=1e-3)
    assert _marker_diameter(svg) == pytest.approx(9.0, rel=2e-2)


def _undated(svg: str) -> str:
    svg = re.sub(r"<dc:date>[^<]*</dc:date>", "", svg)
    return re.sub(r"\b[mp][0-9a-f]{10}\b", "ID", svg)  # content-hash ids


def test_a_page_that_is_not_origins_is_unchanged() -> None:
    """Without ``origin_page`` the Origin keys do nothing: same bytes as a panel that never had
    them (the band scale and the marker scale of a framed page still decide, as before)."""
    bare = _panel(
        [
            {"color": "#000000", "width": 1.5},
            {"color": "#ff0000", "width": 0, "marker": True, "marker_size": 7},
        ],
        text={},
    )
    keyed = _panel()  # origin_sized, origin_text: both ignored without origin_page
    keyed_svg = _undated(_svg(keyed, 6.0, scale=False))
    assert _undated(_svg(bare, 6.0, scale=False)) == keyed_svg
    assert _data_line_width(keyed_svg) == pytest.approx(1.5)


def test_notes_and_shapes_marked_origin_pt_are_scaled_and_others_are_not() -> None:
    ov = {
        "annotations": [
            {"x": 1.0, "y": 0.0, "text": "Delay", "size": 18, "origin_pt": True, "corner": True},
            {"x": 2.0, "y": 0.0, "text": "mine", "size": 12, "corner": True},
        ],
        "shapes": [
            {"kind": "line", "x1": 1, "y1": 0, "x2": 2, "y2": 0, "width": 2.0, "origin_pt": True},
            {"kind": "line", "x1": 1, "y1": 1, "x2": 2, "y2": 1, "width": 2.0},
        ],
    }
    out = fps.panel_overrides(ov, None, 0.5, 10.0, tick=18)
    assert [a.get("size") for a in out["annotations"]] == [10.0, 12]  # 18 pt beside 18 pt ticks
    assert [s["width"] for s in out["shapes"]] == [1.0, 2.0]
    assert all("origin_pt" not in a for a in out["annotations"] + out["shapes"])
    svg = _svg(_panel(overrides={"annotations": ov["annotations"]}), 6.0)
    # 18 pt beside 16.2 pt ticks
    assert _font_size(svg, "Delay") == pytest.approx(TITLE18, rel=1e-3)
    assert _font_size(svg, "mine") == pytest.approx(12.0, rel=1e-3)
    wide = _svg(_panel(overrides={"annotations": ov["annotations"]}), 12.0)
    assert _font_size(wide, "Delay") == pytest.approx(TITLE18, rel=1e-3)  # same size at 2x


def test_a_title_size_the_user_set_stays_and_ticks_follow_the_titles() -> None:
    ov = fps.panel_overrides(
        {"axis_titles": {"x": {"size": 9}}}, {"x_title": 18, "y_title": 20}, 0.5, 10.0
    )
    assert ov["axis_titles"] == {"x": {"size": 9}, "y": {"size": pytest.approx(10 * 20 / 16.2)}}
    assert fps.tick_pt({"x_title": 18, "y_title": 20}) == 18 * fps.TICK_RATIO
    assert fps.tick_pt({"x_title": 18, "tick": 15}) == 15
    assert fps.tick_pt({}) is None and fps.tick_pt(None) is None


def test_a_layer_without_a_decoded_tick_size_takes_the_title_times_the_ratio() -> None:
    st = figure_style("default")
    _, ov = fps.scaled_style(st, {"x_title": 20, "y_title": 20}, 0.5)
    # fixed: the preset's tick size, the title at 20 / (20 * 0.9) of it
    assert ov == {"label_size": pytest.approx(10.0 / fps.TICK_RATIO), "tick_size": 10.0}


def test_the_page_style_scales_text_and_keeps_the_preset_proportions() -> None:
    st = figure_style("default")
    # the layer's own tick size (18) is the text size; the title (20) only sizes the axis labels
    scaled, ov = fps.scaled_style(st, {"x_title": 20, "y_title": 20, "legend": 16, "tick": 18}, 0.5)
    text = {"x_title": 20, "y_title": 20, "legend": 16, "tick": 18}
    assert scaled.font_size == st.font_size  # the tick text is the preset's, whatever the page
    # its ratio to the ticks
    assert scaled.legend_font_size == pytest.approx(st.font_size * 16 / 18)
    assert scaled.title_font_size == st.title_font_size
    assert ov == {"label_size": pytest.approx(10.0 * 20 / 18), "tick_size": 10.0}
    # lines and symbols keep their proportion to Origin's tick text times f (0.9 here)
    assert scaled.line_width == pytest.approx(st.line_width * 0.9)
    rc = fps.page_rc(st, text, 0.5)
    assert rc["axes.linewidth"] == pytest.approx(0.8 * 0.9)
    assert fps.scaled_style(st, {}, 0.5) == (st, {})
    assert fps.page_rc(st, {}) == {}


@pytest.mark.parametrize(
    "spec",
    [
        {"ref_width_in": 0},
        {"ref_width_in": -1},
        {"ref_width_in": 5, "ref_frac": 1.5},
        {},
        {"ref_width_in": "x"},
    ],
)
def test_a_malformed_scale_is_refused(spec: dict[str, object]) -> None:
    with pytest.raises(ValueError, match="origin_page"):
        fps.parse_page_scale(spec)
    assert fps.parse_page_scale(None) is None


def test_f_uses_the_reference_extent() -> None:
    assert fps.PageScale(11.41).factor(5.705) == pytest.approx(0.5)
    assert fps.PageScale(6.0, 0.5).factor(6.0) == pytest.approx(0.5)


def test_a_derived_title_longer_than_its_axis_is_cut_with_an_ellipsis() -> None:
    long = "MELTresults: F, MELTresults: G, PDFs: Normalized Probability, " * 3
    panel = _panel(text={"x_title": 18, "y_title": 18})
    object.__setattr__(panel, "y_label", long)
    svg = _svg(panel, 4.0)
    labels = re.findall(r">([^<>]*MELT[^<>]*)<", svg)
    assert labels
    assert labels[0] != long and labels[0].endswith("\u2026") and len(labels[0]) >= 6
    short = _svg(_panel(), 4.0)
    assert "Temperature (K)" in short  # a title that fits is left alone


def _titled(rect: tuple[float, float, float, float], x: str, y: str, pt: float = 18) -> PagePanel:
    return PagePanel(
        x=X,
        series=[("a", np.sin(X))],
        row=0,
        col=0,
        page_rect=rect,
        x_label=x,
        y_label=y,
        origin_text={"x_title": pt, "y_title": pt},
    )


def _page(panels: list[PagePanel], width_in: float = 6.0, ratio: float = 0.5) -> str:
    return render_figure_page(
        panels,
        rows=1,
        cols=len(panels),
        fmt="svg",
        width_in=width_in,
        height_in=width_in * ratio,
        label_format="none",
        origin_page={"ref_width_in": TRUE_IN},
    ).decode("utf-8")


def test_a_title_longer_than_its_axis_keeps_its_text_and_size_where_there_is_room() -> None:
    # SOP_meas Graph70: Origin draws this title wider than its narrow frame; nothing is in its way
    title = "State of power from 1C HPPC test (W)"
    svg = _page([_titled((0.35, 0.1, 0.3, 0.6), title, "P (W)", 14)])
    # the fixed title size, shrunk only by the band guard that shrinks the ticks with it
    assert _font_size(svg, title) == pytest.approx(TITLE18 * _band(svg), rel=2e-2)


def test_a_tick_beyond_the_range_of_the_panel_below_is_not_in_a_titles_way() -> None:
    # SOP_meas Graph70: the strip below shows 0 to 55, matplotlib keeps a tick at 60 above its frame
    title = "State of power from 1C HPPC test (W)"
    strip = _titled((0.35, 0.74, 0.3, 0.12), "", "", 14)
    object.__setattr__(strip, "overrides", {"y_lim": [0.0, 55.0]})
    # a page 6 in tall: the text is fixed, so the strip stands clear of the title only on a
    # page this high
    svg = _page([_titled((0.35, 0.1, 0.3, 0.5), title, "P (W)", 14), strip], ratio=1.0)
    assert _font_size(svg, title) == pytest.approx(TITLE18 * _band(svg), rel=2e-2)


def test_a_title_without_room_is_drawn_smaller_before_it_is_cut() -> None:
    # falcon fig_analysis: "Renewable Power (MW)" is a little longer than the page is high here
    title = "Renewable Power (MW), forecast run"
    svg = _page([_titled((0.2, 0.2, 0.7, 0.6), "Time (hour)", title, 22)], ratio=0.42)
    size = _font_size(svg, title)  # the whole text is there
    assert TITLE18 * fpf.MIN_SCALE <= size < TITLE18 * 0.999


def test_a_title_stops_at_the_frame_of_the_panel_beside_it() -> None:
    # two frames 8 % of the page apart, the right one without a title: nothing pairs the two titles
    # (this one is too long for its room on two lines as well)
    title = "A title that is far longer than its own frame can hold at any size, on one line or "
    title += "on two of them, whatever is tried with it (arb. units)"
    left = _titled((0.1, 0.1, 0.3, 0.6), title, "y", 16)
    right = _titled((0.48, 0.1, 0.5, 0.85), "", "", 16)  # taller: its frame stands beside the title
    svg = _page([left, right])
    page = _page_pt(svg)
    box = re.search(r">([^<>]*A title[^<>]*)<", svg)
    assert box and box.group(1).endswith("…")
    size = _font_size(svg, box.group(1))
    assert size == pytest.approx(TITLE18 * fpf.MIN_SCALE, rel=0.02)
    assert len(box.group(1)) * size * 0.45 < 2 * (0.48 - 0.25) * page  # within the room


def test_a_title_takes_two_lines_before_it_is_cut() -> None:
    title = "A title that is far longer than its own frame can hold at any size (arb. units)"
    left = _titled((0.1, 0.1, 0.3, 0.6), title, "y", 16)
    right = _titled((0.48, 0.1, 0.5, 0.85), "", "", 16)
    svg = _page([left, right])
    assert "…" not in svg
    lines = [t for t in re.findall(r">([^<>]+)<", svg) if t in title and len(t) > 20]
    assert " ".join(lines) == title and len(lines) == 2


def test_the_tick_labels_shrink_with_the_titles_where_two_panels_collide() -> None:
    # the gap (10 % of the page) does not hold the right panel's ticks and title at full size
    left = _titled((0.12, 0.1, 0.36, 0.7), "t", "y", 40)
    right = _titled((0.58, 0.1, 0.36, 0.7), "t", "Temperature (K)", 40)
    # fixed text: only a page this small leaves too little gap
    svg = _page([left, right], width_in=3.0)
    title = _font_size(svg, "Temperature (K)")
    ticks = {float(v) for v in re.findall(r"font-size: ([\d.]+)px[^>]*>[0-9.]+<", svg)}
    assert title < TITLE18 * 0.95  # the page's band scale is at work
    assert ticks and max(ticks) < BASE * 0.95  # at work on the ticks too, not only the title
    # a title may be fitted further, to clear the panel behind it
    assert title <= max(ticks) * 1.02 * TITLE18 / BASE


def test_a_title_that_touches_the_panel_behind_it_moves_towards_its_ticks() -> None:
    def pads(gap: float) -> tuple[float, float]:
        """The gap between the right panel's y title and the left frame (px), and its pad (pt)."""
        fig = figure.Figure(figsize=(6, 4))
        FigureCanvasAgg(fig)
        left, right = fig.add_axes((0.1, 0.2, 0.3, 0.6)), fig.add_axes((0.4 + gap, 0.2, 0.3, 0.6))
        for ax in (left, right):
            ax.plot([0, 1], [0, 1])
            ax.set_ylabel("Temperature (K)", labelpad=8)
        fpf.fit_titles(fig, [left, right])
        fig.canvas.draw()
        renderer = fig.canvas.get_renderer()
        title = right.yaxis.label.get_window_extent(renderer)
        return title.x0 - left.get_window_extent(renderer).x1, right.yaxis.labelpad

    tight, pad = pads(0.09)
    assert tight >= 0 and 0 <= pad < 8
    assert pads(0.2)[1] == 8  # with room nothing moves


def test_a_legend_that_runs_over_its_frame_is_moved_back_inside() -> None:
    fig = figure.Figure(figsize=(6, 4))
    FigureCanvasAgg(fig)
    ax = fig.add_axes((0.2, 0.2, 0.6, 0.6))
    ax.plot([0, 1], [0, 1], label="Power Load")
    ax.plot([0, 1], [1, 0], label="Heat Load")
    renderer = fig.canvas.get_renderer()

    def box(**kw: object) -> tuple[float, float, float, float]:
        ax.legend(borderaxespad=0, **kw)
        fpf.fit_legends(fig)
        fig.canvas.draw()
        b, f = ax.get_legend().get_window_extent(renderer), ax.get_window_extent(renderer)
        return (
            b.x0 - f.x0,
            b.y0 - f.y0,
            f.x1 - b.x1,
            f.y1 - b.y1,
        )  # room left, below, right, above

    over = box(loc="upper left", bbox_to_anchor=(0.9, 0.1))  # over the right and the lower edge
    assert over[2] > 0 and over[1] > 0 and over[0] > 0 and over[3] > 0
    kept = box(loc="upper left", bbox_to_anchor=(0.3, 0.7))
    assert kept[0] == pytest.approx(0.3 * 0.6 * 6 * fig.dpi, abs=1.0)  # one that fits is not moved
    outside = box(loc="upper left", bbox_to_anchor=(1.02, 1.0))
    assert outside[2] < 0  # placed outside on purpose: stays


def test_a_page_label_and_a_note_keep_their_own_size_and_colour() -> None:
    panel = PagePanel(
        x=X,
        series=[("a", np.sin(X))],
        row=0,
        col=0,
        page_rect=(0.15, 0.15, 0.8, 0.75),
        x_label="x",
        y_label="y",
        origin_text={"x_title": 18, "y_title": 18},
        page_labels=[{"text": "(a)", "u": -0.1, "v": -0.05, "pt": 24, "color": "#ff0000"}],
        overrides={
            "annotations": [
                {
                    "x": 1.0,
                    "y": 0.0,
                    "text": "Delay",
                    "size": 18,
                    "origin_pt": True,
                    "corner": True,
                    "color": "#ff0000",
                },
                {
                    "x": 5.0,
                    "y": 0.0,
                    "text": "plain",
                    "size": 18,
                    "origin_pt": True,
                    "corner": True,
                    "color": "not a colour",
                },
            ]
        },
    )
    svg = _svg(panel, 6.0)
    # 24 pt beside 16.2 pt ticks
    assert _font_size(svg, "(a)") == pytest.approx(BASE * 24 / 16.2, rel=1e-3)
    assert re.search(r"fill: #ff0000[^>]*>\(a\)<", svg) or re.search(
        r"<text[^>]*fill: #ff0000[^>]*>\(a\)", svg
    )
    assert re.search(r"fill: #ff0000[^>]*>Delay<", svg)
    assert not re.search(r"fill: #ff0000[^>]*>plain<", svg)  # a junk colour is never passed on


def test_an_imported_arrow_keeps_its_head_in_proportion_and_the_users_own_stays() -> None:
    arrow = {"kind": "arrow", "x1": 0, "y1": 0, "x2": 1, "y2": 1, "width": 2}
    shapes = [{**arrow, "origin_pt": True}, dict(arrow)]
    out = fps.panel_overrides({"shapes": shapes}, {}, 0.25, 10.0)
    assert out["shapes"][0]["width"] == 0.5 and out["shapes"][0]["head_pt"] == 3.0  # 12 pt x 0.25
    assert out["shapes"][1] == arrow


def test_the_distances_of_titles_and_tick_labels_scale_with_the_page() -> None:
    st = figure_style("default")
    text = {"x_title": st.font_size * 5}
    at_true, small = fps.page_rc(st, text, 1.0), fps.page_rc(st, text, 0.5)
    assert "axes.labelpad" not in at_true  # the true size keeps the preset's, whatever the letters
    assert small["axes.labelpad"] == pytest.approx(2.0)
    assert small["ytick.major.pad"] == pytest.approx(1.75)
    assert fps.page_rc(st, {}) == {}


@pytest.mark.usefixtures("shipped_mpl_defaults")
def test_a_title_that_cannot_reach_the_page_is_drawn_smaller() -> None:
    fig = figure.Figure(figsize=(6, 4))
    FigureCanvasAgg(fig)
    ax = fig.add_axes((0.1, 0.2, 0.8, 0.7))  # 43 pt to the left of the frame
    ax.plot([0, 1], [0, 1])
    ax.tick_params(labelsize=10)
    ax.set_ylabel("CDF", fontsize=26, labelpad=8)
    renderer = fig.canvas.get_renderer()
    fpf.fit_titles(fig, [ax])
    fig.canvas.draw()
    assert ax.yaxis.labelpad >= 0  # the title shrinks; its gap to the numbers keeps its floor
    assert 26 * fpf.MIN_SCALE <= ax.yaxis.label.get_fontsize() < 26
    assert ax.yaxis.label.get_window_extent(renderer).x0 >= -1.5


def test_a_note_under_the_frame_is_never_cut_at_the_page_edge_of_a_small_export() -> None:
    """Fixed text on a small page (F-1212): soil deep Graph4's typed x title stands under the frame;
    at 3.5 in the old (page-scaled) text fitted, the fixed one reaches past the page edge."""
    from quantized.calc.figure_page_note_page import keep_notes_on_page

    fig = figure.Figure(figsize=(2.0, 1.0))
    FigureCanvasAgg(fig)
    ax = fig.add_axes((0.2, 0.12, 0.7, 0.78))
    ax.plot([0, 1], [0, 1])
    note = ax.annotate(
        "soil deep",
        xy=(0.5, -0.02),
        xycoords="axes fraction",
        xytext=(0, -2),
        textcoords="offset points",
        fontsize=11,
        va="top",
        ha="center",
    )
    note._qz_corner = True  # type: ignore[attr-defined]
    page = fig.bbox
    renderer = fig.canvas.get_renderer()
    assert note.get_window_extent(renderer).y0 < page.y0  # cut before
    assert keep_notes_on_page(fig) == 1
    box = note.get_window_extent(renderer)
    assert box.y0 >= page.y0 - 0.01 and box.y1 <= page.y1 and box.x0 >= 0 and box.x1 <= page.x1
    from quantized.calc.figure_page_note_page import MIN_SCALE

    assert note.get_fontsize() >= 11 * MIN_SCALE - 1e-9
