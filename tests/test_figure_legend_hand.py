"""A legend placed by hand exports where it stood on screen (``legend.loc`` ``hand``)."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import numpy as np
import pytest
from matplotlib.legend import Legend

from quantized.calc.figure import render_figure
from quantized.calc.figure_polar import render_polar_figure

X = np.linspace(0.0, 10.0, 60)
TWO = [("signal A", np.sin(X) + 2), ("signal B", np.cos(X) + 2)]
BIG = [(f"a long measured channel name {i}", np.sin(X + i) + 2) for i in range(5)]
PAGES = [(3.4, 2.6), (6.0, 4.0), (10.0, 7.0)]
# Where the box stood on screen, frame fractions (x right, y DOWN): top-left corner and size
GRID = [(x, y) for x in (0.02, 0.36, 0.7) for y in (0.02, 0.43, 0.84)]
EDGES = [(0.0, 0.43), (0.72, 0.43), (0.36, 0.0), (0.36, 0.86)]
OUTSIDE = [(0.36, -0.18), (1.01, 0.3), (-0.06, 0.4), (0.4, 0.95)]
SIZE = (0.28, 0.14)


def screen_to_hand(left: float, top: float, w: float, h: float) -> tuple[list[float], list[int]]:
    """The wire a drag records: the edge nearest its frame edge is pinned (lib/legendHand.ts)."""
    def pin(a: float, length: float) -> int:
        return 1 if a + length <= 0 else 0 if a >= 1 else int(1.0 - (a + length) < a)

    px, py = pin(left, w), pin(top, h)
    return [left + px * w, top + py * h], [px, py]


@pytest.fixture
def boxes(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[dict[str, Any]]]:
    """Every first legend drawn: its box as frame fractions, in pixels, and the page."""
    seen: list[dict[str, Any]] = []
    original = Legend.draw

    def draw(self: Legend, renderer: Any) -> None:
        original(self, renderer)
        frames = [
            a.get_window_extent(renderer)
            for a in getattr(self, "_qz_frame_axes", None) or [self.axes]
        ]
        x0, x1 = min(f.x0 for f in frames), max(f.x1 for f in frames)
        y0, y1 = min(f.y0 for f in frames), max(f.y1 for f in frames)
        b, page = self.get_window_extent(renderer), self.figure.bbox
        seen.append(
            {
                "left": (b.x0 - x0) / (x1 - x0),
                "right": (b.x1 - x0) / (x1 - x0),
                "top": (y1 - b.y1) / (y1 - y0),
                "bottom": (y1 - b.y0) / (y1 - y0),
                "on_page": b.x0 >= -0.5
                and b.y0 >= -0.5
                and b.x1 <= page.width + 0.5
                and b.y1 <= page.height + 0.5,
            }
        )

    # without this mark matplotlib wraps the patched function onto any Legend subclass made
    # while it is in place, which then keeps appending to this test's list
    draw._supports_rasterization = True  # type: ignore[attr-defined]
    monkeypatch.setattr(Legend, "draw", draw)
    yield seen


def _hand(left: float, top: float, w: float = SIZE[0], h: float = SIZE[1]) -> dict[str, Any]:
    anchor, pin = screen_to_hand(left, top, w, h)
    return {"show": True, "loc": "hand", "anchor": anchor, "pin": pin}


def _single(legend: dict[str, Any], series: Any, page: tuple[float, float], **kw: Any) -> None:
    render_figure(
        X, series, fmt="png", width_in=page[0], height_in=page[1], x_label="Field (Oe)",
        y_label="Moment (emu)", overrides={"legend": legend, **kw.pop("ov", {})}, **kw,
    )


def _waterfall(legend: dict[str, Any], series: Any, page: tuple[float, float]) -> None:
    _single(legend, series, page, ov={"legend_top_first": len(series)})


def _y2(legend: dict[str, Any], series: Any, page: tuple[float, float]) -> None:
    _single(legend, series, page, y2_mask=[i == 1 for i in range(len(series))], y2_label="Second")


def _broken(legend: dict[str, Any], series: Any, page: tuple[float, float]) -> None:
    _single(legend, series, page, ov={"x_breaks": [[4.0, 6.0]]})


def _exchanged(legend: dict[str, Any], series: Any, page: tuple[float, float]) -> None:
    _single(legend, series, page, ov={"exchange_xy": True})


def _bars(legend: dict[str, Any], series: Any, page: tuple[float, float]) -> None:
    _single(legend, series, page, series_styles=[{"bars": "grouped"} for _ in series])


def _polar(legend: dict[str, Any], series: Any, page: tuple[float, float]) -> None:
    render_polar_figure(
        X * 36, series, fmt="png", width_in=page[0], height_in=page[1], legend=legend
    )


RENDERERS = [_single, _waterfall, _y2, _broken, _exchanged, _bars, _polar]
_TOL = 0.004


def _check_axis(lo: float, hi: float, lo_screen: float, size: float, on_page: bool) -> None:
    """One direction of a placement: ``lo``/``hi`` the exported edges, frame fractions."""
    hi_screen = lo_screen + size
    near_far = 1.0 - hi_screen < lo_screen
    if 0.0 <= lo_screen and hi_screen <= 1.0:
        if hi - lo <= 1.0:
            assert lo >= -_TOL and hi <= 1.0 + _TOL, "inside on screen, out of the frame here"
        want = hi_screen if near_far else lo_screen
        got = hi if near_far else lo
        # the distance to the nearest edge, unless the box had to give some of it up to fit
        fits = (want - (hi - lo) >= -_TOL) if near_far else (want + (hi - lo) <= 1.0 + _TOL)
        if fits:
            assert got == pytest.approx(want, abs=_TOL)
    elif hi_screen <= 0.0:
        assert hi <= _TOL or not on_page, "above/left of the frame on screen, inside here"
    elif lo_screen >= 1.0:
        assert lo >= 1.0 - _TOL or not on_page, "below/right of the frame on screen, inside here"


@pytest.mark.parametrize("renderer", RENDERERS, ids=lambda f: f.__name__.strip("_"))
@pytest.mark.parametrize("page", PAGES, ids=lambda p: f"{p[0]}in")
@pytest.mark.parametrize("series", [TWO, BIG], ids=["small", "large"])
def test_inside_placements(
    boxes: list[dict[str, Any]], renderer: Any, page: tuple[float, float], series: Any
) -> None:
    for left, top in GRID + EDGES:
        boxes.clear()
        renderer(_hand(left, top), series, page)
        box = boxes[-1]
        assert box["on_page"], (left, top)
        _check_axis(box["left"], box["right"], left, SIZE[0], box["on_page"])
        _check_axis(box["top"], box["bottom"], top, SIZE[1], box["on_page"])


@pytest.mark.parametrize("renderer", RENDERERS, ids=lambda f: f.__name__.strip("_"))
@pytest.mark.parametrize("page", PAGES, ids=lambda p: f"{p[0]}in")
def test_outside_placements_stay_on_the_page(
    boxes: list[dict[str, Any]], renderer: Any, page: tuple[float, float]
) -> None:
    for left, top in OUTSIDE:
        boxes.clear()
        renderer(_hand(left, top), TWO, page)
        box = boxes[-1]
        assert box["on_page"], (left, top)
        # still crossing or past the same frame line it crossed on screen
        if top < 0:
            assert box["top"] < 0
        if left > 1:
            assert box["right"] > 1 - _TOL
        if left < 0:
            assert box["left"] < _TOL


def test_the_old_wire_put_a_top_placement_at_the_bottom(boxes: list[dict[str, Any]]) -> None:
    """The fault: a screen top-left near the top, sent as ``custom``, lands below the middle."""
    _single({"show": True, "loc": "custom", "anchor": [0.15, 0.05]}, TWO, PAGES[1])
    assert boxes[-1]["top"] > 0.9  # ``custom`` keeps its own meaning (Figure Builder)
    boxes.clear()
    _single(_hand(0.15, 0.05), TWO, PAGES[1])
    assert boxes[-1]["top"] == pytest.approx(0.05, abs=_TOL)
    assert boxes[-1]["left"] == pytest.approx(0.15, abs=_TOL)


@pytest.mark.parametrize(
    "bad",
    [{"anchor": [0.1, 0.1]}, {"anchor": [0.1], "pin": [0, 0]}, {"anchor": [0, 0], "pin": [2, 0]}],
)
def test_a_hand_place_without_anchor_and_pin_is_refused(bad: dict[str, Any]) -> None:
    with pytest.raises(ValueError, match="hand-placed"):
        _single({"show": True, "loc": "hand", **bad}, TWO, PAGES[1])
