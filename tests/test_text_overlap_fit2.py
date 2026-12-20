"""Export text fitting, second round: the 60 % floor, three lines, alike titles, legends over
curves, contour labels, the top axis, a 3-D plot's titles, and room above significance marks."""

from __future__ import annotations

import sys
from pathlib import Path

import matplotlib.pyplot  # noqa: F401  (ensures matplotlib is importable for the tools)
import pytest
from matplotlib.figure import Figure

from quantized.calc.figure_legend_fit import curve_hits
from quantized.calc.figure_render import render_scope

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402
import text_overlap_gallery as gal  # noqa: E402


def _saved(name: str, size: str) -> Figure:
    c = gal.client()
    route, build = gal.CASES[name]
    w, h = gal.SIZES[size]
    body = {**build(w, h), "fmt": "png", "dpi": 100}
    with to.capture() as caps, gal.sized(route, w, h):
        r = c.post(f"/api/export/{route}", json=body)
    assert r.status_code == 200, r.text[:200]
    return caps[-1][0]


@pytest.mark.parametrize("name", ["xy-y2-long", "xy-bigfont", "xy-y3", "xy-longtitle"])
def test_titles_never_take_the_plot_below_60_percent(name: str) -> None:
    fig = _saved(name, "small")
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    before = fig.__dict__["_qz_plot_sizes"]
    for ax, (w0, h0) in zip(fig.axes, before, strict=True):
        bb = ax.get_window_extent(rend)
        assert bb.width >= 0.6 * w0 - 1 and bb.height >= 0.6 * h0 - 1, (name, bb.width / w0)
    assert not [h for h in to.analyse(fig).hits if h.cause == "plot|small [area]"]


def test_a_side_title_has_at_most_three_lines() -> None:
    for size in ("small", "mid"):
        ax = _saved("xy-y2-long", size).axes[0]
        assert ax.yaxis.label.get_text().count("\n") + 1 <= 3


def test_a_title_too_long_for_its_room_is_cut_at_its_end_with_an_ellipsis() -> None:
    words = " ".join(f"Measurement{i}:" for i in range(40))
    c = gal.client()
    with to.capture() as caps:
        r = c.post(
            "/api/export/figure",
            json={**gal.xy(width_in=3.0, height_in=2.2, y_label=words), "fmt": "png", "dpi": 100},
        )
    assert r.status_code == 200
    lab = caps[-1][0].axes[0].yaxis.label
    text = lab.get_text()
    assert text.endswith("…") and text.startswith("Measurement0:")
    assert text.count("\n") + 1 <= 3 and lab.get_fontsize() >= 5.0


def test_the_same_title_of_panels_is_treated_alike() -> None:
    fig = _saved("page-3x1", "small")
    labels = [ax.yaxis.label for ax in fig.axes if ax.get_visible() and ax.yaxis.label.get_text()]
    assert len(labels) == 3
    assert len({round(t.get_fontsize(), 3) for t in labels}) == 1
    assert len({t.get_text().count("\n") for t in labels}) == 1


def test_a_legend_with_no_clear_corner_goes_below_the_plot_and_needs_no_face() -> None:
    fig = _saved("xy-y2", "mid")
    leg = next(c for ax in fig.axes for c in ax.get_children() if hasattr(c, "get_frame"))
    # The reading face is for a legend that cannot move (test_figure_legend_clear_inside).
    with render_scope():
        fig.canvas.draw()
        box = leg.get_window_extent(fig.canvas.get_renderer())  # type: ignore[attr-defined]
    assert curve_hits(fig, box) == 0
    assert box.y1 < fig.axes[0].get_window_extent().y0 and box.y0 >= 0
    assert not leg.get_frame_on()
    assert not [h for h in to.analyse(fig).hits if h.cause.startswith("legend|")]


def test_a_legend_with_free_room_is_left_alone() -> None:
    fig = _saved("xy-legend", "large")
    leg = next(c for ax in fig.axes for c in ax.get_children() if hasattr(c, "get_frame"))
    assert leg.get_frame().get_alpha() in (None, 0.8)  # matplotlib's own default face
    assert not [h for h in to.analyse(fig).hits if h.cause.startswith("legend|")]


def test_a_legend_wider_than_its_frame_stays_inside_it_and_the_page() -> None:
    fig = _saved("xy-bigfont", "small")
    with render_scope():  # measured as the export drew it (unhinted text)
        fig.canvas.draw()
        rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
        ax = fig.axes[0]
        leg = next(c for c in ax.get_children() if hasattr(c, "get_frame"))
        box, frame = leg.get_window_extent(rend), ax.get_window_extent(rend)
    # inside the frame, or - when the smaller text does not fit across it - in columns below the
    # plot (the fit's documented next step). Which one a borderline legend gets follows the text's
    # width: with the export's unhinted (screen-equal) widths this one no longer fits at 70 %.
    inside = box.x0 >= frame.x0 - 1 and box.x1 <= frame.x1 + 1
    below = box.y1 <= frame.y0 + 1 and box.x0 >= 0 and box.x1 <= fig.bbox.width
    assert inside or below
    assert box.y0 >= 0 and box.y1 <= fig.bbox.height
    assert leg.get_texts()[0].get_fontsize() < 18 * 0.9


def test_contour_labels_keep_one_em_apart() -> None:
    for size in ("small", "mid"):
        fig = _saved("contour-labels", size)
        assert not [h for h in to.analyse(fig).hits if h.cause == "contour|label [text]"], size


def test_top_axis_numbers_do_not_stand_on_each_other_in_a_small_plot() -> None:
    fig = _saved("xy-top-axis", "small")
    assert not [h for h in to.analyse(fig).hits if h.cause == "tick-x|tick-x [text]"]


def test_a_3d_plots_titles_are_on_the_page() -> None:
    fig = _saved("surface3d", "small")
    assert not [h for h in to.analyse(fig).hits if "page" in h.cause]


def test_a_polar_caption_is_on_the_page() -> None:
    fig = _saved("polar-rad", "small")
    assert not [h for h in to.analyse(fig).hits if h.cause.endswith("|page [text]")]


def test_the_value_axis_makes_room_above_a_note_on_the_top_line() -> None:
    from matplotlib.backends.backend_agg import FigureCanvasAgg

    from quantized.calc.figure_headroom_fit import fit_headroom

    with render_scope():
        fig = Figure(figsize=(3.0, 2.2), dpi=100)
        FigureCanvasAgg(fig)
        ax = fig.add_subplot()
        ax.set_ylim(0, 10.0)
        fig.subplots_adjust(left=0.2, bottom=0.2)
        ax.annotate("n.s.", (0.5, 9.6), xytext=(0, 1), textcoords="offset points", va="bottom")
        fig.canvas.draw()
        assert fit_headroom(fig) == 1
        fig.canvas.draw()
        rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
        text = next(t for t in ax.texts if t.get_text() == "n.s.")
        gap = ax.get_window_extent(rend).y1 - text.get_window_extent(rend).y1
        assert gap >= 3.0  # px: clear of the frame line


def test_a_note_clear_of_the_top_line_leaves_the_axis_alone() -> None:
    from matplotlib.backends.backend_agg import FigureCanvasAgg

    from quantized.calc.figure_headroom_fit import fit_headroom

    with render_scope():
        fig = Figure(figsize=(3.0, 2.2), dpi=100)
        FigureCanvasAgg(fig)
        ax = fig.add_subplot()
        ax.set_ylim(0, 10.0)
        ax.annotate("low", (0.5, 4.0))
        fig.canvas.draw()
        assert fit_headroom(fig) == 0 and ax.get_ylim() == (0.0, 10.0)


def test_a_bar_bracket_stands_clear_of_the_n_caption() -> None:
    fig = _saved("bar-valuelabels", "mid")
    assert not [h for h in to.analyse(fig).hits if h.cause.endswith("|line [text]")]
