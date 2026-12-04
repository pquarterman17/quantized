"""The look of a bar (fill, pattern, border, bar width) in the publication renderer (wave 50).

The canvas side is ``frontend/src/lib/barLook.ts``; ``tests/fixtures/wire/bar_look.json`` is the one
fixture both read, so a number cannot drift on one side only.
"""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pytest
from matplotlib.colors import to_hex, to_rgba
from matplotlib.patches import Patch, Rectangle

from quantized.calc.figure_bar_look import (
    BAR_FRACTION_MAX,
    BAR_FRACTION_MIN,
    bar_fraction,
    read_look,
)
from quantized.calc.figure_bars import BAR_FRACTION, draw_series
from quantized.calc.figure_fill_apply import apply_fill
from quantized.calc.figure_legend_order import draw_legend
from quantized.calc.figure_patterns import hatch_string, snap_gap

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "bar_look.json").read_text("utf-8")
)


def _bars(spec: dict, x=None, y=None):  # type: ignore[no-untyped-def]
    _fig, ax = plt.subplots()
    x = np.array([1.0, 2.0, 4.0]) if x is None else x
    y = np.array([3.0, 2.0, 1.0]) if y is None else y
    art, color = draw_series(ax, x, y, "Y", {"color": "#336699"}, {"bars": True, **spec})
    return ax, art, color


def test_the_shared_gap_table_is_the_canvas_one() -> None:
    for gap, count in FIXTURE["snap"]:
        assert snap_gap(gap) == count, gap
    assert (
        snap_gap("x") == snap_gap(None) == snap_gap(float("nan")) == 1
    )  # a bad gap is the default


def test_every_pattern_name_has_a_hatch_and_none_has_not() -> None:
    assert FIXTURE["patterns"][0] == "none"
    for name, hatch in FIXTURE["hatch"].items():
        assert hatch_string({"fill_pattern": name, "pattern_gap": 12}) == hatch
    assert hatch_string({"fill_pattern": "none"}) is None
    assert hatch_string({"fill_pattern": "swirl"}) is None
    assert hatch_string({}) is None


@pytest.mark.parametrize("gap", [12.0, 6.0, 4.0])
@pytest.mark.parametrize("name", ["forward", "backward", "horizontal", "vertical", "grid"])
def test_a_rendered_pattern_has_the_gap_that_was_asked_for(name: str, gap: float) -> None:
    """Measured in the picture: a hatch string says nothing about the distance between its lines."""
    dpi = 300
    fig = plt.figure(figsize=(2, 2), dpi=dpi)
    patch = Rectangle((0, 0), 1, 1, transform=fig.transFigure, facecolor="white", linewidth=0)
    patch.set_hatch(hatch_string({"fill_pattern": name, "pattern_gap": gap}))
    patch.set_hatchcolor("black")
    patch.set_hatch_linewidth(0.75)
    fig.add_artist(patch)
    fig.canvas.draw()
    ink = np.asarray(fig.canvas.buffer_rgba())[..., 0] < 128  # type: ignore[attr-defined]
    plt.close(fig)
    if name == "vertical":
        ink = ink.T

    def period(x: int) -> float:
        starts = np.flatnonzero(ink[1:, x] & ~ink[:-1, x])
        return float(np.median(np.diff(starts))) * 72 / dpi if len(starts) > 2 else 0.0

    seen = [p for p in map(period, range(11, 2 * dpi - 11, 7)) if p]
    assert np.median(seen) == pytest.approx(gap, abs=0.5)


def test_an_area_with_a_look_is_a_box_in_the_legend_as_on_screen() -> None:
    spec = {"fill": "under", "fill_color": "#ffd27f", "fill_alpha": 0.5, "fill_pattern": "grid"}
    spec["pattern_color"] = "#7f469b"
    _fig, ax = plt.subplots()
    xv, yv = np.array([1.0, 2.0, 3.0]), np.array([1.0, 3.0, 2.0])
    line, color = draw_series(ax, xv, yv, "area", {"color": "#336699", "linewidth": 1.5}, spec)
    ax.plot(xv, yv + 1, label="plain")
    apply_fill(ax, xv, yv, [("area", yv)], 0, spec, color)
    legend = draw_legend(ax, {}, {})
    box, plain = legend.legend_handles
    assert isinstance(box, Patch) and not isinstance(plain, Patch)
    assert to_rgba(box.get_facecolor()) == to_rgba("#ffd27f", 0.5) and box.get_hatch() == "+"
    assert to_hex(box.get_edgecolor()) == "#336699" and box.get_linewidth() == 1.5
    assert [t.get_text() for t in legend.get_texts()] == ["area", "plain"]


def test_a_plain_filled_curve_keeps_its_line_in_the_legend() -> None:
    _fig, ax = plt.subplots()
    xv, yv = np.array([1.0, 2.0, 3.0]), np.array([1.0, 3.0, 2.0])
    _line, color = draw_series(ax, xv, yv, "area", {"color": "#336699"}, {"fill": "under"})
    apply_fill(ax, xv, yv, [("area", yv)], 0, {"fill": "under"}, color)
    assert not isinstance(draw_legend(ax, {}, {}).legend_handles[0], Patch)


def test_a_series_with_no_look_key_is_drawn_exactly_as_before() -> None:
    _ax, art, _c = _bars({})
    p = art.patches[0]
    assert p.get_alpha() == 0.7 and p.get_hatch() is None
    assert to_hex(p.get_facecolor()[:3]) == "#336699"
    assert read_look({"bars": True, "color": "#336699"}) is None
    assert read_look({"fill_color": "bogus", "edge_width": -3, "fill_pattern": "swirl"}) is None


def test_fill_pattern_border_and_pattern_colour_reach_the_patches() -> None:
    _ax, art, _c = _bars(
        {
            "fill_color": "#FFFFFF",
            "fill_pattern": "backward",
            "pattern_color": "#7F469B",
            "pattern_width": 1.5,
            "pattern_gap": 4,
            "edge_color": "#000000",
            "edge_width": 1.0,
        }
    )
    p = art.patches[0]
    assert p.get_hatch() == "\\\\" * 3  # 12 / 4 = three repeats of a diagonal
    assert to_hex(p.get_hatchcolor()) == "#7f469b"
    assert p.get_hatch_linewidth() == 1.5
    assert to_hex(p.get_edgecolor()) == "#000000" and p.get_linewidth() == 1.0
    assert to_rgba(p.get_facecolor())[:3] == (1.0, 1.0, 1.0)
    assert p.get_alpha() is None  # the translucency lives in the face; edge and hatch are opaque


def test_no_fill_and_no_border_are_none() -> None:
    _ax, art, _c = _bars({"fill_color": "none", "edge_color": "none", "fill_pattern": "cross"})
    p = art.patches[0]
    assert p.get_facecolor()[3] == 0.0
    assert p.get_linewidth() == 0.0
    assert p.get_hatch() == "xx"  # an unset gap is the default, twelve points


def test_a_look_series_draws_the_border_the_canvas_draws() -> None:
    # only a pattern set: the border is the series colour at the series' line width, as on screen
    _ax, art, _c = _bars({"fill_pattern": "grid"})
    p = art.patches[0]
    assert to_hex(p.get_edgecolor()) == "#336699" and p.get_linewidth() == 1.5


def test_the_opacity_is_the_fills_and_defaults_to_the_bars_own() -> None:
    _ax, art, _c = _bars({"fill_color": "#FF0000"})
    assert art.patches[0].get_facecolor()[3] == pytest.approx(0.7)
    _ax, art, _c = _bars({"fill_color": "#FF0000", "fill_alpha": 1.0})
    assert art.patches[0].get_facecolor()[3] == 1.0


def test_bar_width_is_a_share_of_the_slot() -> None:
    _ax, art, _c = _bars({"bar_width": 0.3})
    assert {round(p.get_width(), 9) for p in art.patches} == {0.3}
    _ax, art, _c = _bars({"bar_width": 7})  # out of range: the 0.6 of before
    assert {round(p.get_width(), 9) for p in art.patches} == {BAR_FRACTION}
    assert bar_fraction({"bar_width": BAR_FRACTION_MIN}, 0.6) == BAR_FRACTION_MIN
    assert bar_fraction({"bar_width": BAR_FRACTION_MAX}, 0.6) == BAR_FRACTION_MAX
    assert bar_fraction({"bar_width": True}, 0.6) == 0.6


def test_bad_values_read_as_absent_never_raise() -> None:
    look = read_look(
        {"fill_color": "red", "fill_alpha": 3, "fill_pattern": "cross", "pattern_width": "x"}
    )
    assert look is not None and look.fill is None and look.alpha is None and look.hatch == "xx"
    assert look.pattern_width == 0.75


def test_an_area_takes_the_fill_and_pattern_but_has_no_border_unless_asked() -> None:
    from quantized.calc.figure_fill_apply import apply_fill

    _fig, ax = plt.subplots()
    x = np.arange(4.0)
    y = np.array([1.0, 3.0, 2.0, 4.0])
    plain = {"fill": "under"}
    apply_fill(ax, x, y, [("Y", y)], 0, plain, "#336699")
    assert ax.collections[0].get_alpha() == 0.25  # as before
    look = {"fill": "under", "fill_color": "#C0C0C0", "fill_pattern": "forward", "pattern_gap": 3}
    apply_fill(ax, x, y, [("Y", y)], 0, look, "#336699")
    c = ax.collections[1]
    assert c.get_hatch() == "//" * 4
    assert to_hex(c.get_facecolor()[0][:3]) == "#c0c0c0"
    assert c.get_linewidth()[0] == 0.0
    edged = {**look, "edge_color": "#000000", "edge_width": 2}
    apply_fill(ax, x, y, [("Y", y)], 0, edged, "#336699")
    assert ax.collections[2].get_linewidth()[0] == 0.0  # an area has no border, on either side


def _post(styles: list[dict]) -> bytes:  # type: ignore[type-arg]
    from fastapi.testclient import TestClient

    from quantized.app import app

    body = {
        "dataset": {
            "time": [1, 2, 3, 4],
            "values": [[3, 1], [2, 2], [4, 3], [1, 4]],
            "labels": ["A", "B"],
            "units": ["", ""],
            "metadata": {},
        },
        "y_keys": [0, 1],
        "fmt": "png",
        "dpi": 100,
        "series_styles": styles,
        "overrides": {"legend": {"show": True, "loc": "upper left"}},
        "filename": "bars",
    }
    r = TestClient(app).post("/api/export/figure", json=body)
    assert r.status_code == 200, r.text
    return r.content


def test_the_real_route_draws_the_pattern_and_leaves_a_plain_bar_figure_unchanged() -> None:
    import io

    from PIL import Image

    plain = [{"color": "#336699", "bars": True}, {"color": "#cc3333", "bars": True}]
    patterned = [
        {
            **plain[0],
            "fill_color": "#FFFFFF",
            "fill_alpha": 1,
            "fill_pattern": "forward",
            "pattern_color": "#7F469B",
            "pattern_gap": 4,
            "pattern_width": 1.5,
        },
        plain[1],
    ]
    base = _post(plain)
    assert _post(plain) == base  # deterministic, so the next comparison means something
    img = np.asarray(Image.open(io.BytesIO(_post(patterned))).convert("RGB"), dtype=int)
    purple = (np.abs(img - np.array([127, 70, 155])).sum(axis=2) < 60).sum()
    assert purple > 200  # the hatch lines are in the pattern colour
    assert (np.asarray(Image.open(io.BytesIO(base)).convert("RGB"), dtype=int) != img).any()


def _stat_post(looks: list | None) -> bytes:  # type: ignore[type-arg]
    from fastapi.testclient import TestClient

    from quantized.app import app

    body = {
        "groups": ["a", "b", "c"],
        "series": ["S1", "S2"],
        "values": [[3, 2], [4, 1], [2, 5]],
        "errors": None,
        "stacked": False,
        "fmt": "png",
        "dpi": 100,
        "palette": ["#336699", "#cc3333"],
        "filename": "stat",
    }
    if looks is not None:
        body["series_looks"] = looks
    r = TestClient(app).post("/api/export/categorical-figure", json=body)
    assert r.status_code == 200, r.text
    return r.content


def test_a_stat_bar_chart_takes_a_look_per_series_and_a_plain_one_is_unchanged() -> None:
    import io

    from PIL import Image

    plain = _stat_post(None)
    assert _stat_post([None, None]) == plain  # a request with no look is the one it was
    wire = [
        {
            "fill_color": "#FFFFFF",
            "fill_pattern": "forward",
            "pattern_color": "#7F469B",
            "pattern_gap": 4,
        },
        {"color": "#00AA44", "edge_color": "#000000", "edge_width": 1},
    ]
    img = np.asarray(Image.open(io.BytesIO(_stat_post(wire))).convert("RGB"), dtype=int)
    purple = (np.abs(img - np.array([127, 70, 155])).sum(axis=2) < 60).sum()
    green = (
        np.abs(img - np.array([64, 196, 119])).sum(axis=2) < 40
    ).sum()  # #00AA44 at 0.75 on white
    assert purple > 100 and green > 500  # the pattern lines, and the series' own colour
