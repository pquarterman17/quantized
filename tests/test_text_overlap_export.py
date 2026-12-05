"""Exported figures: titles and tick numbers that collide are fitted; a clear figure is untouched.

Uses the dev detector ``tools/text_overlap.py`` (text against text, frames, the page edge) on the
real export routes, and the fit modules directly on small figures.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest
from matplotlib.figure import Figure

from quantized.calc.figure_render import render_scope, savefig_bytes
from quantized.calc.figure_tick_fit import fit_ticks
from quantized.calc.figure_title_fit import fit_titles, wrap_title

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402
import text_overlap_gallery as gal  # noqa: E402

LONG = "Book7: Nuclear, Book2: Nuclear, Book6: Nuclear, Book10: Nuclear, Book11: Nuclear"


def _fig(w: float = 4.0, h: float = 3.0, **kw: Any) -> Figure:
    from matplotlib.backends.backend_agg import FigureCanvasAgg

    fig = Figure(figsize=(w, h), dpi=100, **kw)
    FigureCanvasAgg(fig)
    return fig


def test_wrap_keeps_every_word_and_respects_the_width() -> None:
    measure = len  # one unit per character
    out = wrap_title(LONG, 30, measure)
    assert out.replace("\n", " ").replace(",", "").split() == LONG.replace(",", "").split()
    assert all(len(line) <= 30 for line in out.split("\n"))
    assert "\n" in out


def test_wrap_leaves_math_and_typed_breaks_alone() -> None:
    assert wrap_title("$a b c d e$ f", 3, len) == "$a b c d e$ f"
    assert wrap_title("one\ntwo three", 3, len) == "one\ntwo three"


def test_a_long_y_title_is_fitted_into_the_page() -> None:
    with render_scope():
        fig = _fig()
        ax = fig.add_subplot()
        ax.plot([0, 1], [0, 1])
        ax.set_ylabel(LONG)
        fig.subplots_adjust(left=0.22)
        before = max(h.pt for h in to.analyse(fig).hits)  # the detector sees it first
        assert before > 20
        assert fit_titles(fig) == 1
        assert not [h for h in to.analyse(fig).hits if h.cause.startswith("ylabel")]
    assert (
        LONG.replace(",", "").split() == ax.get_ylabel().replace("\n", " ").replace(",", "").split()
    )


def test_a_title_that_collides_with_nothing_is_not_touched() -> None:
    with render_scope():
        fig = _fig()
        ax = fig.add_subplot()
        ax.plot([0, 1], [0, 1])
        ax.set_ylabel("Intensity (cps)")
        fig.subplots_adjust(left=0.2, bottom=0.2)
        before = ax.get_ylabel()
        assert fit_titles(fig) == 0 and fit_ticks(fig) == 0
    assert ax.get_ylabel() == before


def test_the_corner_numbers_turn_inward_and_none_is_dropped() -> None:
    with render_scope():
        fig = _fig(4.0, 3.0)
        ax = fig.add_subplot()
        ax.plot([0, 1], [0, 1])
        ax.set_xlim(0.0, 1.0)
        ax.set_ylim(0.0, 1.0)
        ax.tick_params(labelsize=22)
        assert [h for h in to.analyse(fig).hits if h.cause == "tick-x|tick-y [text]"]
        assert fit_ticks(fig) >= 1
        assert not [h for h in to.analyse(fig).hits if h.cause == "tick-x|tick-y [text]"]
        shown = [t for t in ax.get_xticklabels() if t.get_visible()]
        assert len(shown) >= 3


def test_crowded_numbers_along_an_axis_are_thinned() -> None:
    with render_scope():
        fig = _fig(2.0, 2.0)
        ax = fig.add_subplot()
        ax.plot([0, 1], [0, 1])
        ax.set_xticks([0, 0.05, 0.1, 0.15, 0.2, 0.25, 1.0])
        ax.tick_params(labelsize=14)
        assert [h for h in to.analyse(fig).hits if h.cause == "tick-x|tick-x [text]"]
        fit_ticks(fig)
        assert not [h for h in to.analyse(fig).hits if h.cause == "tick-x|tick-x [text]"]


def test_a_clear_figure_is_written_byte_for_byte() -> None:
    with render_scope():
        fig = _fig()
        ax = fig.add_subplot()
        ax.plot([0, 1], [0, 1])
        ax.set_xlabel("x")
        ax.set_ylabel("y")
        fig.subplots_adjust(left=0.2, bottom=0.2)
        plain = _fig()
        pa = plain.add_subplot()
        pa.plot([0, 1], [0, 1])
        pa.set_xlabel("x")
        pa.set_ylabel("y")
        plain.subplots_adjust(left=0.2, bottom=0.2)
        want = b""
        from io import BytesIO

        buf = BytesIO()
        plain.savefig(buf, format="png", dpi=100)
        want = buf.getvalue()
        assert savefig_bytes(fig, "png", dpi=100) == want


@pytest.mark.parametrize("name", ["xy-longtitle", "xy-y2-long", "page-2x2", "page-3x1"])
def test_exported_figures_have_no_title_collision(name: str) -> None:
    c = gal.client()
    row = gal.run_case(c, name, "mid", None)
    assert row["status"] == 200
    bad = [h for h in row["hits"] if h["cause"].split("|")[0] in ("ylabel", "title", "xlabel")]
    assert not bad, bad


@pytest.mark.parametrize("name", ["xy", "xy-y2", "xy-log", "page-2x2-small", "stat-box", "bar"])
def test_exported_figures_have_no_tick_collision(name: str) -> None:
    c = gal.client()
    row = gal.run_case(c, name, "small", None)
    assert row["status"] == 200
    bad = [h for h in row["hits"] if h["cause"].startswith("tick-x|tick")]
    assert not bad, bad


def _fonts_of_labels(body: dict[str, Any]) -> list[tuple[str, float]]:
    """(text, font size) of every title the route draws, read from the figure it saved."""
    c = gal.client()
    with to.capture() as caps:
        r = c.post("/api/export/figure", json={**body, "fmt": "png", "dpi": 100})
    assert r.status_code == 200, r.text[:200]
    fig = caps[-1][0]
    ax = fig.axes[0]
    return [(t.get_text(), t.get_fontsize()) for t in (ax.yaxis.label, ax.title)]


def test_a_set_title_size_is_wrapped_and_never_shrunk() -> None:
    body = gal.xy(
        width_in=3.0,
        height_in=2.2,
        y_label=LONG,
        title="A long title of the figure that goes on and on and on and on",
        axis_label_styles={"y": {"size": 12}},
        text_fonts={"title": {"size": 14}},
    )
    (ylabel, ysize), (title, tsize) = _fonts_of_labels(body)
    assert ysize == 12 and tsize == 14  # a size the user set is kept
    assert "\n" in ylabel  # and it is wrapped instead
    kept = ylabel.replace("\n", " ").replace(",", "").replace("…", "").split()
    want = LONG.replace(",", "").split()
    assert kept[:-1] == want[: len(kept) - 1]  # if it is cut, only its end goes
    assert want[len(kept) - 1].startswith(kept[-1])


def test_a_typed_figure_text_size_keeps_its_titles_unshrunk() -> None:
    """A ``label_size`` typed for the whole figure is the user's, as a title's own size is."""
    body = gal.xy(
        width_in=3.0, height_in=2.2, y_label=LONG, x_label="Q (1/nm)", overrides={"label_size": 11}
    )
    (ylabel, ysize), _ = _fonts_of_labels(body)
    assert ysize == 11 and "\n" in ylabel


def test_an_automatic_title_size_is_shrunk_when_wrapping_is_not_enough() -> None:
    body = gal.xy(width_in=3.0, height_in=2.2, y_label=LONG, x_label="Q (1/nm)")
    (ylabel, ysize), _ = _fonts_of_labels(body)
    assert ysize < 10 and "\n" in ylabel


def test_an_automatic_legend_keeps_clear_of_a_note() -> None:
    """matplotlib scores a ``loc="best"`` legend against texts too (3.11 does; pinned here, since an
    automatic legend over a note is a defect). A legend the user placed is left where it is."""

    def build(at: tuple[float, float] | None) -> Figure:
        fig = _fig(5.0, 3.5)
        ax = fig.add_subplot()
        ax.plot([0, 10], [0, 10], label="a curve")
        ax.legend(loc="best")
        fig.subplots_adjust(left=0.15, bottom=0.15)
        if at is not None:
            ax.text(*at, "a peak note", ha="center", va="center", fontsize=10)
        return fig

    with render_scope():
        plain = build(None)
        plain.canvas.draw()
        box = plain.axes[0].get_legend().get_window_extent()
        centre = (
            plain.axes[0]
            .transData.inverted()
            .transform(((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2))
        )
        fig = build((float(centre[0]), float(centre[1])))  # the note stands where the legend went
        hits = [h for h in to.analyse(fig).hits if h.cause == "legend|note [text]"]
    assert not hits, hits


@pytest.mark.parametrize("name", ["polar", "polar-rad"])
def test_polar_angle_numbers_stand_clear_of_the_circle(name: str) -> None:
    c = gal.client()
    for size in ("small", "mid"):
        row = gal.run_case(c, name, size, None)
        assert row["status"] == 200
        bad = [
            h
            for h in row["hits"]
            if h["a"].startswith("tick-r:") and "°" in h["a"] + h["b"] and h["b"] == "circle"
        ]
        assert not bad, (size, bad)


def test_a_colour_bar_with_crowded_numbers_is_thinned() -> None:
    c = gal.client()
    row = gal.run_case(c, "contour-labels", "small", None)
    assert row["status"] == 200
    assert not [h for h in row["hits"] if h["cause"].startswith("tick-y|tick-y")], row["hits"]


def _names_of_x_axis(name: str, size: str = "mid") -> list[str]:
    c = gal.client()
    with to.capture() as caps:
        r = c.post(
            f"/api/export/{gal.CASES[name][0]}",
            json={**gal.CASES[name][1](*gal.SIZES[size]), "fmt": "png", "dpi": 100},
        )
    assert r.status_code == 200
    ax = caps[-1][0].axes[0]
    ax.figure.canvas.draw()
    return [t.get_text().replace("\n", " ") for t in ax.get_xticklabels() if t.get_visible()]


@pytest.mark.parametrize("name", ["stat-box-longnames", "stat-violin-longnames"])
@pytest.mark.parametrize("size", ["small", "mid", "large"])
def test_category_names_are_never_dropped(name: str, size: str) -> None:
    shown = _names_of_x_axis(name, size)
    for want in gal.LONGNAMES:
        assert want in shown, (want, shown)


def test_every_piece_of_a_broken_axis_keeps_a_number() -> None:
    c = gal.client()
    with to.capture() as caps:
        c.post(
            "/api/export/figure",
            json={**gal.CASES["xy-ybreak"][1](5.0, 3.6), "fmt": "png", "dpi": 100},
        )
    fig = caps[-1][0]
    fig.canvas.draw()
    texts = [t.get_text() for ax in fig.axes for t in ax.get_yticklabels() if t.get_visible()]
    assert "340" in texts or any(float(t.replace("\u2212", "-")) >= 330 for t in texts if t), texts


def test_a_long_title_gets_room_before_it_is_shrunk() -> None:
    c = gal.client()
    with to.capture() as caps:
        c.post(
            "/api/export/figure",
            json={**gal.CASES["xy-longtitle"][1](5.0, 3.6), "fmt": "png", "dpi": 100},
        )
    ax = caps[-1][0].axes[0]
    assert ax.yaxis.label.get_fontsize() == 10.0  # not shrunk
    assert ax.get_position().x0 > 0.125 + 0.01  # the plot's left edge moved inward


def test_top_axis_neighbours_never_read_the_same() -> None:
    c = gal.client()
    with to.capture() as caps:
        c.post(
            "/api/export/figure",
            json={**gal.CASES["xy-top-axis"][1](5.0, 3.6), "fmt": "png", "dpi": 100},
        )
    fig = caps[-1][0]
    fig.canvas.draw()
    top = [
        t.get_text()
        for ax in fig.axes
        for ch in ax.child_axes
        for t in ch.xaxis.get_ticklabels(which="both")
        if t.get_text()
    ]
    assert len(top) >= 3 and len(set(top)) == len(top), top


def test_the_two_axis_titles_of_one_frame_read_at_one_size() -> None:
    """A long Y title that must shrink takes the short X title down with it (and the reverse), so
    the plot does not read as two text sizes; a title the user sized stays as set."""
    for kw, small in (
        ({"y_label": LONG, "x_label": "Q (1/nm)"}, True),
        ({"x_label": LONG, "y_label": "I"}, False),  # wrapped, not shrunk: still one size
    ):
        body = gal.xy(width_in=3.0, height_in=2.2, **kw)
        c = gal.client()
        with to.capture() as caps:
            r = c.post("/api/export/figure", json={**body, "fmt": "png", "dpi": 100})
        assert r.status_code == 200, r.text[:200]
        ax = caps[-1][0].axes[0]
        sizes = {ax.xaxis.label.get_fontsize(), ax.yaxis.label.get_fontsize()}
        assert len(sizes) == 1 and (sizes.pop() < 10 or not small), kw
    body = gal.xy(
        width_in=3.0, height_in=2.2, y_label=LONG, x_label="Q (1/nm)",
        axis_label_styles={"x": {"size": 12}},
    )
    with to.capture() as caps:
        gal.client().post("/api/export/figure", json={**body, "fmt": "png", "dpi": 100})
    assert caps[-1][0].axes[0].xaxis.label.get_fontsize() == 12
