"""A legend dragged, or resized, on screen is exported in the box it had there."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pytest
from matplotlib.legend import Legend

from quantized.calc.figure import render_figure
from quantized.calc.figure_legend_hand import screen_box, usable_legend
from quantized.calc.figure_legend_lines import wrap_name
from quantized.calc.figure_legend_screen import facing
from quantized.calc.figure_polar import render_polar_figure

X = np.linspace(0.0, 10.0, 60)
NAMES = ["Moment after field cooling, sample A on SrTiO3 substrate (emu)",
         "Moment after zero-field cooling, sample B reference (emu)"]


@pytest.fixture
def drawn(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    """Every legend drawn: its box as shares of its frame (y down), its lines and its text size."""
    seen: list[dict[str, Any]] = []
    original = Legend.draw

    def draw(self: Legend, renderer: Any) -> None:
        original(self, renderer)
        box, frame = self.get_window_extent(renderer), self.axes.get_window_extent(renderer)
        page = self.figure.bbox
        seen.append({
            "box": ((box.x0 - frame.x0) / frame.width, (frame.y1 - box.y1) / frame.height,
                    box.width / frame.width, box.height / frame.height),
            "names": [t.get_text() for t in self.get_texts()],
            "size": float(self._fontsize),
            "frame": float(frame.width / page.width),
            "on_page": box.x0 >= -1 and box.y0 >= -1 and box.x1 <= page.x1 + 1
            and box.y1 <= page.y1 + 1,
        })

    draw._supports_rasterization = True  # type: ignore[attr-defined]
    monkeypatch.setattr(Legend, "draw", draw)
    return seen


def _wire(box: tuple[float, float, float, float], **more: Any) -> dict[str, Any]:
    left, top, wide, high = box
    pin = (float(left + wide / 2 > 0.5), float(top + high / 2 > 0.5))
    return {"show": True, "loc": "axes", "anchor": [left, top], "pin": list(pin), "columns": 1,
            "point": [left + pin[0] * wide, top + pin[1] * high], "size": [wide, high], **more}


@pytest.mark.parametrize("box", [
    (0.548, 0.693, 0.343, 0.224), (0.04, 0.05, 0.36, 0.26), (0.3, 0.35, 0.4, 0.3),
])
@pytest.mark.parametrize("page", [(6.0, 4.0), (7.0, 5.0), (10.0, 7.5)])
@pytest.mark.parametrize("fmt", ["pdf", "svg", "png"])
def test_a_resized_box_keeps_its_place_and_size(
    drawn: list[dict[str, Any]], box: tuple[float, float, float, float],
    page: tuple[float, float], fmt: str,
) -> None:
    """Also where the file is drawn at another resolution than the page was laid out at."""
    series = [(n, np.sin(X + i)) for i, n in enumerate(NAMES)]
    legend = _wire(box, width=box[2])
    render_figure(X, series, fmt=fmt, overrides={"legend": legend}, dpi=300,
                  width_in=page[0], height_in=page[1])
    assert drawn[-1]["box"] == pytest.approx(box, abs=0.02)
    assert [n.replace("\n", " ").replace("zero- ", "zero-") for n in drawn[-1]["names"]] == NAMES
    assert any("\n" in n for n in drawn[-1]["names"])


def test_a_resized_box_on_a_small_page_grows_into_the_frame(drawn: list[dict[str, Any]]) -> None:
    series = [(n, np.sin(X + i)) for i, n in enumerate(NAMES)]
    box = (0.548, 0.693, 0.343, 0.224)
    render_figure(X, series, overrides={"legend": _wire(box, width=box[2])},
                  width_in=3.5, height_in=2.6)
    left, top, wide, high = drawn[-1]["box"]
    assert left >= -0.01 and top >= -0.01 and left + wide <= 1.01 and top + high <= 1.01
    # it hangs by its corner nearest the frame's edges, the lower right one
    assert (left + wide, top + high) == pytest.approx((0.891, 0.917), abs=0.02)


@pytest.mark.parametrize("page", [(3.5, 3.0), (7.0, 5.0), (10.0, 7.5)])
@pytest.mark.parametrize("way", range(0, 360, 45))
def test_a_legend_beside_the_circle_stays_beside_it_on_its_side(
    drawn: list[dict[str, Any]], way: int, page: tuple[float, float]
) -> None:
    """It was drawn on the data: its text is larger beside the plot than on screen."""
    wide, high = 0.3, 0.09
    ux, uy = math.cos(math.radians(way)), math.sin(math.radians(way))
    # the box's point nearest the centre stands just outside the rim, in this direction
    x, y = 0.5 + 0.56 * ux, 0.5 + 0.56 * uy
    left = x - wide / 2 if abs(ux) < 0.1 else x if ux > 0 else x - wide
    top = y - high / 2 if abs(uy) < 0.1 else y if uy > 0 else y - high
    theta = np.linspace(0.0, 360.0, len(X))
    series = [(n, np.full(len(X), 1.0 + i)) for i, n in enumerate(["Moment A (emu)", "Fit B"])]
    render_polar_figure(theta, series, legend=_wire((left, top, wide, high)),
                        width_in=page[0], height_in=page[1])
    (nx, ny, _px, _py), reach = facing(drawn[-1]["box"])
    assert reach >= 0.9  # the outer curve is the rim, or just inside it
    turn = (math.degrees(math.atan2(ny - 0.5, nx - 0.5)) - way) % 360.0
    assert min(turn, 360.0 - turn) <= 40.0
    assert drawn[-1]["on_page"]


def _polar(legend: dict[str, Any], names: list[str], page: tuple[float, float]) -> None:
    theta = np.linspace(0.0, 360.0, len(X))
    series = [(n, np.full(len(X), 1.0 + 0.1 * i)) for i, n in enumerate(names)]
    render_polar_figure(theta, series, legend=legend, width_in=page[0], height_in=page[1])


@pytest.mark.parametrize("page", [(7.0, 5.0), (10.0, 7.5)])
def test_a_box_wider_than_the_circle_keeps_its_share_as_the_circle_makes_room(
    drawn: list[dict[str, Any]], page: tuple[float, float]
) -> None:
    """The box is a share of the circle, and the circle gets smaller to make room for the box."""
    box = (-0.62, 0.53, 1.64, 0.34)
    names = [f"{i} Moment after field cooling, sample on SrTiO3 substrate" for i in range(8)]
    _polar({**_wire(box, width=box[2]), "columns": 2}, names, page)
    assert drawn[-1]["box"] == pytest.approx(box, abs=0.03)
    assert drawn[-1]["on_page"]


def test_the_circle_stays_readable_on_a_small_page(drawn: list[dict[str, Any]]) -> None:
    page, names = (3.5, 2.6), [f"{i} a sample cooled in field" for i in range(4)]
    _polar({"show": True, "loc": "upper left"}, names, page)
    alone = drawn[-1]["frame"]
    _polar({**_wire((0.14, 0.94, 0.88, 0.07)), "columns": 2}, names, page)
    assert drawn[-1]["frame"] >= 0.55 * alone
    assert drawn[-1]["on_page"]


def test_the_box_on_screen_is_read_from_its_size_or_its_two_corners() -> None:
    place = (0.9, 0.95, 1.0, 1.0)
    sent = usable_legend({"loc": "axes", "anchor": [0.6, 0.75], "point": [0.9, 0.95],
                          "pin": [1, 1]})
    assert screen_box({**sent, "size": [0.3, 0.2]}, place) == pytest.approx((0.6, 0.75, 0.3, 0.2))
    assert screen_box(sent, place) == pytest.approx((0.6, 0.75, 0.3, 0.2))
    assert screen_box({"anchor": [0.6, 0.75], "size": "x"}, (0.6, 0.75, 0.0, 0.0)) is None


def test_a_name_breaks_at_spaces_and_hyphens_and_never_inside_math() -> None:
    assert wrap_name("one two three", 7, len) == "one two\nthree"
    assert wrap_name("zero-field run", 6, len) == "zero-\nfield\nrun"
    assert wrap_name("unbreakable", 3, len) == "unbreakable"
    assert wrap_name("at -5 K", 3, len) == "at\n-5\nK"
    assert wrap_name(r"a $\mu_0 H$ b", 4, len) == "a\n$\\mu_0 H$\nb"
