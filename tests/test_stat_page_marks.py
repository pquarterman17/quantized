"""An Origin box page's colour legend and significance stars in the export (F-420 to F-429)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import pytest
from fastapi.testclient import TestClient

matplotlib.use("Agg")

from quantized.app import create_app  # noqa: E402
from quantized.calc.figure_stat_page_marks import draw_page_marks, legend_rows  # noqa: E402

WIRE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_page_marks.json").read_text(
        encoding="utf-8"
    )
)
GROUPS = [[1.0, 2.0, 3.0, 4.0, 9.0], [2.0, 3.0, 4.0], [1.0, 5.0, 6.0], [2.0, 2.5, 3.0]]


def _axes(n: int) -> Any:
    import matplotlib.pyplot as plt

    fig = plt.figure(figsize=(6, 4))
    ax = fig.add_axes((0.1, 0.1, 0.8, 0.8))
    ax.set_ylim(-1, 11)
    ax.set_xlim(0.5, n + 0.5)
    return ax


@pytest.mark.parametrize("case", WIRE["cases"])
def test_a_star_sits_at_the_fixtures_fraction_of_the_plot(case: dict[str, float]) -> None:
    ax = _axes(int(case["n"]))
    star = {"x": case["x"], "y": 5.0, "text": "***", "anchor": "bc"}
    draw_page_marks(ax, int(case["n"]), {"stars": [star]})
    ax.figure.canvas.draw()
    px = ax.transData.transform((case["x"], 5.0))[0]
    frac = (px - ax.bbox.x0) / ax.bbox.width
    assert frac == pytest.approx(case["fraction"], abs=1e-9)
    (text,) = ax.texts
    assert text.get_ha() == "center"
    assert text.get_gid() == "page-star"


def test_tc_hangs_the_text_below_and_bc_stands_on_it() -> None:
    ax = _axes(3)
    marks = {"stars": [
        {"x": 1.5, "y": 2.0, "text": "*", "anchor": "tc"},
        {"x": 2.5, "y": 2.0, "text": "**", "anchor": "bc"},
    ]}
    draw_page_marks(ax, 3, marks)
    assert [t.get_va() for t in ax.texts] == ["top", "bottom"]


@pytest.mark.parametrize("name", ["legend", "legend_wrap"])
def test_legend_entry_k_is_colour_k(name: str) -> None:
    spec = WIRE[name]
    rows = legend_rows(spec["labels"], spec["palette"])
    assert [c for _, c in rows] == spec["colors"]
    assert [t for t, _ in rows] == spec["labels"]
    assert legend_rows(["a", "b"], None) == [("a", "C0"), ("b", "C1")]


def test_the_legend_is_drawn_boxed_in_the_upper_left_with_its_swatches() -> None:
    ax = _axes(3)
    draw_page_marks(ax, 3, {"legend": legend_rows(["5 m", "15 m"], ["#ff0000", "#00ff00"])})
    leg = ax.get_legend()
    assert leg is not None and leg.get_gid() == "stat-color-legend"
    assert [t.get_text() for t in leg.get_texts()] == ["5 m", "15 m"]
    assert leg.get_frame_on()


@pytest.mark.parametrize(
    "star",
    [
        {"x": 0.49, "y": 1.0, "text": "*", "anchor": "tc"},
        {"x": 3.51, "y": 1.0, "text": "*", "anchor": "tc"},
        {"x": float("nan"), "y": 1.0, "text": "*", "anchor": "tc"},
        {"x": 1.0, "y": float("inf"), "text": "*", "anchor": "tc"},
        {"x": 1.0, "y": 1.0, "text": "*", "anchor": "cc"},
    ],
)
def test_a_star_off_the_axis_or_malformed_is_refused_never_moved(star: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        draw_page_marks(_axes(3), 3, {"stars": [star]})


def test_nothing_is_drawn_without_marks() -> None:
    ax = _axes(3)
    draw_page_marks(ax, 3, None)
    draw_page_marks(ax, 3, {"legend": [], "stars": []})
    assert not ax.texts and ax.get_legend() is None


def _post(client: TestClient, **extra: Any) -> Any:
    body = {"kind": "box", "data": GROUPS, "labels": list("abcd"), "fmt": "svg", **extra}
    return client.post("/api/export/statplot-figure", json=body)


def test_the_route_draws_stars_and_a_legend_in_the_palette_and_refuses_the_rest() -> None:
    client = TestClient(create_app())
    star = {"x": 2.5, "y": 8.0, "text": "***", "anchor": "bc"}
    ok = _post(
        client, page_stars=[star], color_legend=["5 m", "15 m"], palette=["#aa0000", "#00aa00"],
        color_levels=[0, 1, 0, 1], y_domain=[0, 10],
    )
    assert ok.status_code == 200, ok.text
    svg = ok.text
    assert 'id="page-star"' in svg and 'id="stat-color-legend"' in svg
    assert "#aa0000" in svg and "5 m" in svg
    assert _post(client, page_stars=[{**star, "x": 9.0}]).status_code == 422  # off the box axis
    assert _post(client, kind="qq", data=[1.0, 2.0, 3.0, 4.0], page_stars=[star]).status_code == 422
    assert _post(client, page_stars=[{**star, "anchor": "x"}]).status_code == 422
    facet = {"label": "f", "data": GROUPS, "labels": list("abcd")}
    assert _post(client, page_stars=[star], facets=[facet]).status_code == 422


def test_a_star_outside_the_value_axis_is_not_drawn() -> None:
    client = TestClient(create_app())
    inside = {"x": 2.5, "y": 8.0, "text": "***", "anchor": "bc"}
    outside = {**inside, "y": 80.0}
    drawn = _post(client, page_stars=[inside], y_domain=[0, 10])
    clipped = _post(client, page_stars=[outside], y_domain=[0, 10])
    assert drawn.status_code == clipped.status_code == 200
    # matplotlib draws no annotation whose point is off the axes
    assert 'id="page-star"' in drawn.text
    assert 'id="page-star"' not in clipped.text


def test_the_rendered_axis_keeps_the_box_axis_the_stars_are_measured_on(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """After the whole render the star is still at (x - 0.5) / n of the plot."""
    from quantized.calc import figure_statplots as fs

    seen: dict[str, Any] = {}
    real = fs.savefig_bytes

    def spy(fig: Any, *a: Any, **k: Any) -> bytes:
        seen["fig"] = fig
        return real(fig, *a, **k)

    monkeypatch.setattr(fs, "savefig_bytes", spy)
    star = {"x": 2.5, "y": 8.0, "text": "***", "anchor": "bc"}
    fs.render_statplot_figure(
        "box", GROUPS, labels=list("abcd"), fmt="png", y_domain=(0, 10),
        page_marks={"stars": [star], "legend": []},
    )
    ax = seen["fig"].axes[0]
    assert ax.get_xlim() == pytest.approx((0.5, 4.5))
    px = ax.transData.transform((2.5, 8.0))[0]
    assert (px - ax.bbox.x0) / ax.bbox.width == pytest.approx((2.5 - 0.5) / 4)


@pytest.mark.parametrize("loc", ["upper left", "upper right", "lower left", "lower right"])
def test_the_legend_stands_in_the_corner_the_client_chose(loc: str) -> None:
    ax = _axes(3)
    draw_page_marks(ax, 3, {"legend": legend_rows(["a", "b"], None), "legend_loc": loc})
    leg = ax.get_legend()
    assert leg is not None
    assert leg._loc == {"upper right": 1, "upper left": 2, "lower left": 3, "lower right": 4}[loc]


def test_a_legend_corner_that_is_not_one_of_the_four_is_refused() -> None:
    with pytest.raises(ValueError, match="legend_loc"):
        marks = {"legend": legend_rows(["a", "b"], None), "legend_loc": "center"}
        draw_page_marks(_axes(3), 3, marks)
    client = TestClient(create_app())
    bad = _post(client, color_legend=["a", "b"], legend_loc="center")
    assert bad.status_code == 422
    ok = _post(client, color_legend=["a", "b"], legend_loc="lower right", y_domain=[0, 10])
    assert ok.status_code == 200


BRACKET = {"x1": 1.2, "y1": 3.1, "x2": 2.0, "y2": 3.1, "bar": 3.6}


def test_a_bracket_is_two_arms_to_the_bar_and_the_bar() -> None:
    ax = _axes(3)
    draw_page_marks(ax, 3, {"brackets": [BRACKET]})
    (line,) = [ln for ln in ax.lines if ln.get_gid() == "page-bracket"]
    assert list(line.get_xdata()) == [1.2, 1.2, 2.0, 2.0]
    assert list(line.get_ydata()) == [3.1, 3.6, 3.6, 3.1]
    assert ax.get_xlim() == pytest.approx((0.5, 3.5))


@pytest.mark.parametrize(
    "bad",
    [
        {**BRACKET, "x1": 0.2}, {**BRACKET, "x2": 3.6}, {**BRACKET, "x2": 1.2},
        {**BRACKET, "bar": float("nan")}, {**BRACKET, "y1": float("inf")},
    ],
)
def test_a_bracket_off_the_axis_or_malformed_is_refused(bad: dict[str, float]) -> None:
    with pytest.raises(ValueError):
        draw_page_marks(_axes(3), 3, {"brackets": [bad]})


def test_a_bracket_with_an_end_off_the_value_axis_is_hidden_never_cut() -> None:
    from quantized.calc.figure_stat_page_marks import hide_out_of_range_brackets

    ax = _axes(3)  # y axis -1 .. 11
    draw_page_marks(ax, 3, {"brackets": [BRACKET, {**BRACKET, "bar": 40.0}]})
    ax.set_ylim(0, 10)
    hide_out_of_range_brackets(ax)
    shown = [ln.get_visible() for ln in ax.lines if ln.get_gid() == "page-bracket"]
    assert shown == [True, False]


def test_the_route_draws_brackets_and_refuses_them_on_facets_and_off_the_axis() -> None:
    client = TestClient(create_app())
    ok = _post(client, page_brackets=[BRACKET], y_domain=[0, 10], fmt="svg")
    assert ok.status_code == 200, ok.text
    assert 'id="page-bracket"' in ok.text
    assert _post(client, page_brackets=[{**BRACKET, "x2": 9.0}]).status_code == 422
    facet = {"label": "f", "data": GROUPS, "labels": list("abcd")}
    assert _post(client, page_brackets=[BRACKET], facets=[facet]).status_code == 422
    hidden = _post(client, page_brackets=[{**BRACKET, "bar": 40.0}], y_domain=[0, 10], fmt="svg")
    # an out-of-range bracket is hidden whole, never cut
    assert 'id="page-bracket"' not in hidden.text


def test_an_entry_with_a_fill_of_its_own_is_drawn_in_it_not_in_the_palette() -> None:
    """The key shows the colour the boxes are drawn in: a box page's per-level fill wins."""
    palette = ["#aa0000", "#00aa00", "#0000aa"]
    rows = legend_rows(["a", "b", "c"], palette, ["#403990", None, "#FBDD85cc"])
    assert rows == [("a", "#403990"), ("b", "#00aa00"), ("c", "#FBDD85cc")]
    assert legend_rows(["a"], None, [None]) == [("a", "C0")]
    assert legend_rows(["a", "b"], None, ["#112233"]) == [("a", "#112233"), ("b", "C1")]  # short


def test_the_route_draws_the_legend_in_the_fills_and_refuses_a_malformed_one() -> None:
    client = TestClient(create_app())
    base = {
        "color_legend": ["5 m", "15 m"], "palette": ["#aa0000", "#00aa00"],
        "color_levels": [0, 1, 0, 1], "y_domain": [0, 10],
    }
    ok = _post(client, **base, color_legend_fills=["#403990", None])
    assert ok.status_code == 200, ok.text
    plain = _post(client, **base)
    assert "#403990" in ok.text and "#403990" not in plain.text  # the legend's own swatch
    for bad in (["red", None], ["#12345", None], ["#1234567", None], ["#aabbcc"] * 13):
        r = _post(client, **{**base, "color_legend_fills": bad})
        assert r.status_code == 422, bad


def test_the_value_axis_gets_room_for_a_star_over_its_bar_so_none_hangs_on_a_whisker() -> None:
    from quantized.calc.figure_stat_page_marks import star_headroom

    ax = _axes(3)
    star = {"x": 2.0, "y": 10.0, "text": "*", "anchor": "bc"}
    bracket = {"x1": 1.0, "y1": 10.1, "x2": 3.0, "y2": 10.1, "bar": 10.4}
    draw_page_marks(ax, 3, {"stars": [star], "brackets": [bracket]})
    lo, hi = ax.get_ylim()
    assert hi > 11 and lo == -1  # only the end the star needs moves
    room_pt = (hi - 10.4) / (hi - lo) * 4 * 72 * 0.55
    assert room_pt >= 14.5  # the star's box (1.15 em and a gap) fits over the bar
    top = ax.get_ylim()
    star_headroom(ax)
    assert ax.get_ylim() == top  # asking again changes nothing


def test_an_axis_with_room_already_is_left_alone() -> None:
    ax = _axes(3)
    ax.set_ylim(0, 20)
    star = {"x": 2.0, "y": 10.0, "text": "*", "anchor": "bc"}
    bracket = {"x1": 1.0, "y1": 10.1, "x2": 3.0, "y2": 10.1, "bar": 10.4}
    draw_page_marks(ax, 3, {"stars": [star], "brackets": [bracket]})
    assert ax.get_ylim() == (0, 20)
