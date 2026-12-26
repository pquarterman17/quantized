"""A legend dragged or resized on screen, where its box there does not fit the exported page: every
name stays on the page, then its side of the plot, then its text; and it is found quickly."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from matplotlib.legend import Legend
from matplotlib.text import Text

from quantized.calc.figure import render_figure
from quantized.calc.figure_legend_hand import screen_box, screen_layout
from quantized.calc.figure_polar import render_polar_figure
from quantized.calc.figure_ring_fit import RIM_GID, run_together

X = np.linspace(0.0, 10.0, 60)
THETA = np.linspace(0.0, 360.0, 60)


@pytest.fixture
def drawn(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    """Every legend drawn: its box as shares of its frame (y down), the names off the page, its
    text size, the frame's share of the page, and whether two radius numbers run together."""
    seen: list[dict[str, Any]] = []
    original = Legend.draw

    def draw(self: Legend, renderer: Any) -> None:
        original(self, renderer)
        box, frame = self.get_window_extent(renderer), self.axes.get_window_extent(renderer)
        page = self.figure.bbox
        names = [t.get_window_extent(renderer) for t in self.get_texts()]
        rim = [t for t in self.axes.texts if t.get_gid() == RIM_GID]
        rings = [t.get_window_extent(renderer) for t in (*self.axes.get_yticklabels(), *rim)
                 if t.get_visible() and t.get_text()]
        seen.append({
            "box": ((box.x0 - frame.x0) / frame.width, (frame.y1 - box.y1) / frame.height,
                    box.width / frame.width, box.height / frame.height),
            "off": sum(b.x0 < -1 or b.y0 < -1 or b.x1 > page.width + 1 or b.y1 > page.height + 1
                       for b in names),
            "size": float(self._fontsize),
            "frame": float(frame.width / page.width),
            "rings": any(run_together(a, b) for i, a in enumerate(rings) for b in rings[i + 1:]),
        })

    draw._supports_rasterization = True  # type: ignore[attr-defined]
    monkeypatch.setattr(Legend, "draw", draw)
    return seen


def _wire(box: tuple[float, float, float, float], **more: Any) -> dict[str, Any]:
    left, top, wide, high = box
    pin = (float(left + wide / 2 > 0.5), float(top + high / 2 > 0.5))
    return {"show": True, "loc": "axes", "anchor": [left, top], "pin": list(pin), "columns": 1,
            "point": [left + pin[0] * wide, top + pin[1] * high], "size": [wide, high], **more}


def _long(n: int) -> list[str]:
    return [f"Moment after field cooling run {i} on SrTiO3 (emu)" for i in range(n)]


def _polar(names: list[str], legend: dict[str, Any], page: tuple[float, float]) -> None:
    series = [(name, np.full(60, 1.0 + i * 0.05)) for i, name in enumerate(names)]
    render_polar_figure(THETA, series, legend=legend, width_in=page[0], height_in=page[1],
                        fmt="png", dpi=100)


def _plot(names: list[str], legend: dict[str, Any], page: tuple[float, float]) -> None:
    series = [(name, np.sin(X + i)) for i, name in enumerate(names)]
    render_figure(X, series, overrides={"legend": legend}, width_in=page[0], height_in=page[1],
                  fmt="png", dpi=100)


@pytest.mark.parametrize("page", [(3.375, 2.6), (3.5, 3.0)])
@pytest.mark.parametrize("n", [16, 20])
def test_every_name_of_a_long_list_beside_a_circle_is_on_the_page(
    drawn: list[dict[str, Any]], n: int, page: tuple[float, float]
) -> None:
    """The narrow box of the screen made them three and four lines each, two frames high."""
    _polar(_long(n), _wire((1.02, 0.0, 0.45, 0.95), width=0.45), page)
    assert drawn[-1]["off"] == 0


def test_more_names_than_the_page_holds_lose_no_more_than_in_an_unsized_box(
    drawn: list[dict[str, Any]],
) -> None:
    box = (0.55, 0.1, 0.4, 0.8)
    _plot(_long(120), _wire(box), (6.0, 4.0))
    plain = drawn[-1]["off"]
    _plot(_long(120), _wire(box, width=0.4), (6.0, 4.0))
    assert drawn[-1]["off"] <= plain <= 15


@pytest.mark.parametrize(("page", "keeps"), [((4.0, 3.0), 0.8), ((5.0, 3.5), 0.97)])
def test_a_moved_legend_stays_on_its_side_and_the_circle_as_large_as_it_can(
    drawn: list[dict[str, Any]], page: tuple[float, float], keeps: float
) -> None:
    """Dragged to the upper right it went to the upper left, over a circle of 0.6 of its size."""
    names = [f"Moment {i} on SrTiO3 (emu)" for i in range(8)]
    _polar(names, {"show": True, "loc": "upper left"}, page)
    alone = drawn[-1]["frame"]
    _polar(names, _wire((0.6, 0.0, 0.4, 0.4)), page)
    left, _, wide, _ = drawn[-1]["box"]
    assert left + wide / 2 > 0.8
    assert drawn[-1]["frame"] >= keeps * alone
    assert not drawn[-1]["rings"]
    assert drawn[-1]["size"] >= 7.2 - 0.01
    assert drawn[-1]["off"] == 0


@pytest.mark.parametrize("top", [-0.16, 1.02])
def test_the_radius_numbers_of_a_circle_that_got_smaller_stay_apart(
    drawn: list[dict[str, Any]], top: float
) -> None:
    """The outermost number is moved inside its ring after the legend is settled."""
    names = [f"Moment {i} (emu)" for i in range(4)]
    _polar(names, _wire((0.35, top, 0.25, 0.14)), (5.0, 3.5))
    assert drawn[-1]["frame"] < 0.45  # it gave way
    assert not drawn[-1]["rings"]


def test_the_circle_does_not_shrink_where_the_name_is_readable_without_it(
    drawn: list[dict[str, Any]],
) -> None:
    """One long name on a single-column page, put beside the circle, has no room there."""
    page = (3.375, 2.6)
    _polar(_long(1), {"show": True, "loc": "upper left"}, page)
    alone = drawn[-1]["frame"]
    _polar(_long(1), _wire((1.02, 0.05, 0.45, 0.055)), page)
    assert drawn[-1]["frame"] >= 0.97 * alone
    assert drawn[-1]["size"] >= 7.2 - 0.01
    assert drawn[-1]["off"] == 0


def test_a_narrow_box_gets_wider_before_its_text_gets_small(drawn: list[dict[str, Any]]) -> None:
    """Twenty names in the width of the screen are higher than the page; wider, they fit it."""
    _polar(_long(20), _wire((0.55, 0.1, 0.4, 0.8), width=0.4), (6.0, 4.0))
    assert drawn[-1]["size"] >= 7.2 - 0.01
    assert drawn[-1]["off"] == 0
    assert drawn[-1]["box"][0] >= 1.0


@pytest.mark.parametrize("polar", [False, True])
@pytest.mark.parametrize("size", [[1e9, 1e9], [50.0, 50.0], [0.4, 1e9], [50.0, 0.5]])
def test_a_damaged_size_leaves_a_sensible_box(
    drawn: list[dict[str, Any]], polar: bool, size: list[float]
) -> None:
    legend = {**_wire((0.55, 0.1, 0.4, 0.8), width=0.4), "size": size}
    (_polar if polar else _plot)(_long(3), legend, (6.0, 4.0))
    assert drawn[-1]["off"] == 0
    assert drawn[-1]["box"][2] < 2.0 and drawn[-1]["box"][3] < 1.0
    assert drawn[-1]["size"] >= 7.2 - 0.01


def test_a_width_and_a_size_have_the_same_bound() -> None:
    assert screen_layout({"width": 1e9}) == (None, None)
    assert screen_layout({"width": 2.5}) == (None, 2.5)
    assert screen_box({"size": [2.5, 1e9]}, (0.5, 0.5, 0.0, 0.0)) is None
    assert screen_box({"size": [2.5, 1.0]}, (0.5, 0.5, 0.0, 0.0)) == (0.5, 0.5, 2.5, 1.0)


@pytest.mark.parametrize(("polar", "n", "page", "before"), [
    (True, 3, (6.0, 4.0), 1053), (True, 20, (6.0, 4.0), 1589), (True, 60, (12.0, 9.0), 1926),
    (False, 3, (6.0, 4.0), 230), (False, 120, (6.0, 4.0), 1879),
])
def test_a_resized_legend_is_fitted_without_measuring_its_words_again(
    monkeypatch: pytest.MonkeyPatch, polar: bool, n: int, page: tuple[float, float], before: int
) -> None:
    """One export measured every word at each size, column count and place it tried, up to 60 000
    times. ``before``: the texts measured when an exported legend wrapped no name."""
    count, original = [0], Text.get_window_extent

    def measured(self: Text, *args: Any, **kw: Any) -> Any:
        count[0] += 1
        return original(self, *args, **kw)

    monkeypatch.setattr(Text, "get_window_extent", measured)
    legend = _wire((0.55, 0.1, 0.4, 0.8), width=0.4)
    (_polar if polar else _plot)(_long(n), legend, page)
    assert count[0] <= 1.5 * before


@pytest.mark.parametrize("page", [(7.0, 9.0), (8.0, 8.0)])
@pytest.mark.parametrize(("left", "top"), [(1.0, 0.0), (1.0, 0.8), (-0.36, 0.0)])
@pytest.mark.parametrize("name", ["Film {} on SrTiO3 (001)", "run {}"])
def test_a_legend_dragged_beside_a_circle_takes_the_free_corner_at_full_size(
    drawn: list[dict[str, Any]], page: tuple[float, float], left: float, top: float, name: str
) -> None:
    """The circle shrank to 0.8 and the text to 7.2 pt on a page with a corner to spare."""
    names = [name.format(i) for i in range(4)]
    _polar(names, {"show": True, "loc": "upper left"}, page)
    alone = drawn[-1]
    _polar(names, _wire((left, top, 0.34, 0.16)), page)
    got = drawn[-1]
    assert got["size"] == pytest.approx(alone["size"])
    assert got["frame"] == pytest.approx(alone["frame"], rel=0.01)
    assert got["off"] == 0
    x, y, wide, high = got["box"]
    # on the side it was put on, and off the circle: its nearest point is past the outer ring
    assert (x + wide / 2 > 0.5) == (left > 0.5) and (y + high / 2 > 0.5) == (top > 0.4)
    dx, dy = max(x - 0.5, 0.5 - x - wide, 0.0), max(y - 0.5, 0.5 - y - high, 0.0)
    assert np.hypot(dx, dy) >= 0.5


def test_a_legend_put_halfway_up_the_side_does_not_jump_to_a_corner(
    drawn: list[dict[str, Any]],
) -> None:
    _polar([f"Film {i} on SrTiO3 (001)" for i in range(4)], _wire((1.02, 0.4, 0.34, 0.16)),
           (6.0, 6.0))
    x, y, _, high = drawn[-1]["box"]
    assert x >= 1.0 and 0.3 < y + high / 2 < 0.7
