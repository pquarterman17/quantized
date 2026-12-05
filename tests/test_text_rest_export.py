"""Export text fitting, what the first round left: 3-D titles inside their column, radius numbers
clear of the circle and the rings, an imported (placed) legend with a face over the data, and a
legend of a small multi-axis plot below the plot in columns instead of at 5 pt."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from matplotlib.figure import Figure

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


@pytest.mark.parametrize("size", ["small", "mid", "large"])
def test_the_3d_z_title_lies_inside_the_plot_column(size: str) -> None:
    fig = _saved("surface3d", size)
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    ax = next(a for a in fig.axes if a.name == "3d")
    right, bottom, top = fig.__dict__["_qz_col3d"]
    bb = ax.zaxis.label.get_window_extent(rend)
    page = fig.bbox
    assert bb.x1 <= right * page.x1 + 0.6 and bb.x0 >= -0.5
    assert bottom * page.y1 - 0.6 <= bb.y0 and bb.y1 <= top * page.y1 + 0.6


@pytest.mark.parametrize("name", ["polar", "polar-rad", "radar", "smith"])
@pytest.mark.parametrize("size", ["small", "mid", "large"])
def test_radius_numbers_do_not_rest_on_the_circle_or_the_rings(name: str, size: str) -> None:
    fig = _saved(name, size)
    bad = [
        h
        for h in to.analyse(fig).hits
        if "tick-r" in h.cause or h.a.startswith("note:") and "|line" in h.cause
    ]
    assert not bad, bad


def test_a_polar_number_that_cannot_stand_inside_is_dropped_not_overprinted() -> None:
    fig = _saved("polar", "small")
    texts = [t.get_text() for t in fig.axes[0].texts]
    assert "200" not in texts  # no room under the rim between the 100 ring and the circle
    assert not [h for h in to.analyse(fig).hits if h.cause.endswith("[text]")]


def test_the_detector_ignores_the_numbers_of_an_axis_that_is_off() -> None:
    fig = _saved("smith", "mid")
    assert not [h for h in to.analyse(fig).hits if "tick-x" in h.cause]


def _placed_legend_body() -> dict[str, object]:
    xs = [i / 10 for i in range(60)]
    ds = gal.ds(ch=2, n=60)
    body = gal.xy(width_in=5.0, height_in=3.6, dataset=ds, y_keys=[0, 1])
    body["x_lim"] = [0, 6]
    body["overrides"] = {"legend": {"show": True, "loc": "upper right"}}
    assert xs
    return body


def _legend_of(fig: Figure) -> object:
    ax = fig.axes[0]
    return next(c for c in ax.get_children() if type(c).__name__ == "Legend")


def test_a_placed_legend_on_the_data_gets_the_paper_face() -> None:
    c = gal.client()
    body = {**_placed_legend_body(), "fmt": "png", "dpi": 100}
    with to.capture() as caps:
        r = c.post("/api/export/figure", json=body)
    assert r.status_code == 200
    leg = _legend_of(caps[-1][0])
    covered = to.analyse(caps[-1][0])
    assert leg.get_frame_on() or not [h for h in covered.hits if "legend|curve" in h.cause]  # type: ignore[attr-defined]


def test_a_legend_with_a_background_of_its_own_keeps_it() -> None:
    c = gal.client()
    body = {**_placed_legend_body(), "fmt": "png", "dpi": 100}
    body["overrides"] = {
        "legend": {"show": True, "loc": "upper right"},
        "text_fonts": {"legend": {"bg": "#ffeecc", "bg_alpha": 1.0}},
    }
    with to.capture() as caps:
        r = c.post("/api/export/figure", json=body)
    assert r.status_code == 200
    face = _legend_of(caps[-1][0]).get_frame().get_facecolor()  # type: ignore[attr-defined]
    assert tuple(round(v, 2) for v in face[:3]) == (1.0, 0.93, 0.8) and face[3] == 1.0


def test_a_small_plot_with_three_axes_puts_its_legend_below_not_at_5_pt() -> None:
    fig = _saved("xy-y3", "small")
    ax = fig.axes[0]
    leg = _legend_of(fig)
    sizes = [t.get_fontsize() for t in leg.get_texts()]  # type: ignore[attr-defined]
    assert min(sizes) >= 6.0, sizes
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    below = leg.get_window_extent(rend)  # type: ignore[attr-defined]
    assert below.y1 <= ax.get_window_extent(rend).y0 + 1  # under the plot, not over the curves
    assert below.x0 >= -0.5 and below.x1 <= fig.bbox.x1 + 0.5 and below.y0 >= -0.5
    assert not [h for h in to.analyse(fig).hits if h.cause.startswith("legend")]


def test_a_big_font_title_is_not_pushed_off_the_page_by_a_legend_below() -> None:
    fig = _saved("xy-bigfont", "small")
    assert not [h for h in to.analyse(fig).hits if h.cause.startswith("ylabel|page")]


def _drawn_tick_boxes(fig: Figure) -> dict[str, list[object]]:
    from quantized.calc.figure_axes3d_ticks import _drawn_boxes, _shown

    ax = next(a for a in fig.axes if a.name == "3d")
    boxes = _drawn_boxes(fig, ax)
    return {n: _shown(getattr(ax, f"{n}axis"), boxes) for n in "xyz"}  # type: ignore[misc]


def _clash(shown: list[object]) -> int:
    bbs = [s[2] for s in shown]  # type: ignore[index]
    return sum(
        min(a.x1, b.x1) - max(a.x0, b.x0) > 1 and min(a.y1, b.y1) - max(a.y0, b.y0) > 1
        for i, a in enumerate(bbs)
        for b in bbs[i + 1 :]
    )


def test_3d_tick_numbers_at_the_small_size_do_not_overlap() -> None:
    shown = _drawn_tick_boxes(_saved("surface3d", "small"))
    assert all(_clash(v) == 0 for v in shown.values()), shown
    assert [s[1] for s in shown["z"]] == ["−0.5", "0.5"]  # thinned by value, ends kept


def test_3d_tick_numbers_that_clear_each_other_are_all_kept() -> None:
    shown = _drawn_tick_boxes(_saved("surface3d", "large"))
    assert "0.00" in [s[1] for s in shown["z"]]
    assert all(_clash(v) == 0 for v in shown.values())
