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


def _drawn(axis: Any) -> list[Any]:
    """The tick labels drawn: matplotlib keeps one for a tick just past the limits too."""
    lo, hi = sorted(axis.get_view_interval())
    pairs = zip(axis.get_majorticklocs(), axis.get_majorticklabels(), strict=False)
    return [t for at, t in pairs if lo - 1e-9 <= at <= hi + 1e-9]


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
        texts = [*self.figure.texts]
        for ax in self.figure.axes:
            texts += [ax.title, ax.xaxis.label, ax.yaxis.label]
            texts += [*_drawn(ax.xaxis), *_drawn(ax.yaxis)] if ax.axison else []
        covered = [
            t.get_text()
            for t in texts
            if t.get_visible()
            and t.get_text().strip()
            and t.get_window_extent(renderer).overlaps(b)
        ]
        angles = self.axes.get_xticklabels() if self.axes.name == "polar" else []
        seen.append(
            {
                "covered": covered,
                "angles": [t.get_text() for t in angles if t.get_text() in covered],
                "frame_h": (y1 - y0) / page.height,
                "frame_x0": x0 / page.width,
                "x0": b.x0 / page.width,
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
    return {"show": True, "loc": "axes", "anchor": anchor, "pin": pin}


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
        if renderer is not _polar:  # a polar box steps off the angle labels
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
    [{"anchor": [0.1], "pin": [0, 0]}, {"anchor": [0, 0], "pin": [2, 0]}, {"pin": [0, 0]}],
)
def test_a_hand_place_without_anchor_and_pin_gets_the_automatic_place(
    boxes: list[dict[str, Any]], bad: dict[str, Any]
) -> None:
    for renderer in (_single, _polar):
        renderer({"show": True, "loc": "auto"}, TWO, PAGES[1])
        auto = boxes[-1]
        renderer({"show": True, "loc": "axes", **bad}, TWO, PAGES[1])
        assert boxes[-1]["left"] == pytest.approx(auto["left"])
        assert boxes[-1]["top"] == pytest.approx(auto["top"])


@pytest.mark.parametrize("renderer", [_single, _y2, _bars, _broken], ids=lambda f: f.__name__)
@pytest.mark.parametrize(
    ("anchor", "pin", "side"),
    [
        ([0.3, 0.0], [0, 1], "above"),
        ([0.3, 1.0], [0, 0], "below"),
        ([1.0, 0.3], [0, 0], "right"),
        ([0.0, 0.3], [1, 0], "left"),
    ],
)
def test_a_box_standing_on_the_frame_line_stays_outside(
    boxes: list[dict[str, Any]], renderer: Any, anchor: list[float], pin: list[int], side: str
) -> None:
    if renderer is _broken and side == "left":  # left of the last segment is the row itself
        return
    renderer({"show": True, "loc": "axes", "anchor": anchor, "pin": pin}, TWO, PAGES[1])
    box = boxes[-1]
    assert box["on_page"]
    edge = {"above": "bottom", "below": "top", "right": "left", "left": "right"}[side]
    line = 1.0 if side in ("below", "right") else 0.0
    assert (box[edge] - line) * (1 if side in ("below", "right") else -1) >= -_TOL


MANY = [(f"channel {i:02d}", np.sin(X + i) + 2) for i in range(25)]


@pytest.mark.parametrize("page", [(6.0, 4.0), (7.0, 4.5), (3.4, 3.0)], ids=lambda p: f"{p[0]}in")
@pytest.mark.parametrize(
    ("anchor", "pin"),
    [([0.98, 0.02], [1, 0]), ([0.7, -0.01], [0, 0]), ([1.056, 0.014], [0, 0]), ([1.02, 0], [0, 0])],
    ids=["inside", "straddling", "right", "beside"],
)
def test_a_tall_hand_legend_is_reflowed_and_leaves_the_plot_its_size(
    boxes: list[dict[str, Any]], page: tuple[float, float], anchor: list[float], pin: list[int]
) -> None:
    _single({"show": True, "loc": "auto"}, MANY, page)
    auto = boxes[-1]
    _single({"show": True, "loc": "axes", "anchor": anchor, "pin": pin}, MANY, page)
    assert boxes[-1]["on_page"]
    assert boxes[-1]["frame_h"] >= 0.9 * auto["frame_h"]


@pytest.mark.parametrize("page", [(3.4, 3.0), (7.0, 4.5), (10.0, 7.0)], ids=lambda p: f"{p[0]}in")
@pytest.mark.parametrize(
    ("anchor", "pin"),
    [([0.3, -0.04], [0, 1]), ([0.3, 1.05], [0, 0]), ([1.02, 0.3], [0, 0])],
    ids=["above", "below", "right"],
)
def test_a_broken_axis_makes_room_for_a_legend_outside(
    boxes: list[dict[str, Any]], page: tuple[float, float], anchor: list[float], pin: list[int]
) -> None:
    legend = {"show": True, "loc": "axes", "anchor": anchor, "pin": pin}
    _broken(legend, TWO, page)
    render_figure(
        X, TWO, fmt="png", width_in=page[0], height_in=page[1], title="A title",
        x_label="Field (Oe)", y_label="Moment (emu)",
        overrides={"legend": legend, "x_breaks": [[4.0, 6.0]]},
    )
    assert boxes[-1]["covered"] == []
    assert boxes[-1]["on_page"]


def test_a_broken_axis_measures_against_the_last_segment(boxes: list[dict[str, Any]]) -> None:
    _broken({"show": True, "loc": "axes", "anchor": [0.02, 0.02], "pin": [0, 0]}, TWO, PAGES[1])
    assert boxes[-1]["x0"] > 0.5  # the screen draws it in the last panel
    assert boxes[-1]["left"] == pytest.approx(0.02, abs=_TOL)


# The running app's own polar places (screen box 0.275 x 0.088 of the circle's square)
POLAR = [
    (-0.11, 0.018), (0.71, 0.017), (0.014, 0.894), (0.71, 0.894), (0.363, 0.0), (0.217, -0.087),
]


@pytest.mark.parametrize(
    "page", [(6.0, 4.0), (3.4, 3.0), (7.0, 4.5), (10.0, 7.0)], ids=lambda p: f"{p[0]}in"
)
@pytest.mark.parametrize("place", POLAR, ids=["nw", "ne", "sw", "se", "n", "above"])
def test_a_polar_legend_covers_no_angle_label(
    boxes: list[dict[str, Any]], page: tuple[float, float], place: tuple[float, float]
) -> None:
    _polar(_hand(*place, 0.275, 0.088), TWO, page)
    assert boxes[-1]["angles"] == []
    assert boxes[-1]["on_page"]


@pytest.mark.parametrize("page", [(6.0, 4.0), (7.0, 4.5), (3.4, 3.0)], ids=lambda p: f"{p[0]}in")
@pytest.mark.parametrize("renderer", [_single, _broken], ids=lambda f: f.__name__)
@pytest.mark.parametrize("series", [TWO, MANY], ids=["two", "25 rows"])
def test_a_legend_hung_inside_the_frame_stays_on_the_page(
    boxes: list[dict[str, Any]], renderer: Any, page: tuple[float, float], series: Any
) -> None:
    renderer({"show": True, "loc": "auto"}, series, page)
    auto = boxes[-1]
    renderer({"show": True, "loc": "axes", "anchor": [0.6, 0.02]}, series, page)
    assert boxes[-1]["on_page"]
    assert boxes[-1]["frame_h"] >= 0.9 * auto["frame_h"]


MOMENTS = [("Moment A (emu)", np.sin(X) + 2), ("Moment B (emu)", np.cos(X) * 25 + 40)]
# Placements as a real drag in the app stored them (right edge pinned on the right-hand side)
DRAGGED = {"ne": ([0.9067, 0.0184], [1, 0]), "se": ([0.9067, 1.0017], [1, 1])}


@pytest.mark.parametrize("page", [(3.4, 3.0), (6.0, 4.0)], ids=lambda p: f"{p[0]}in")
@pytest.mark.parametrize("place", DRAGGED)
def test_a_dragged_polar_legend_with_no_width_left_steps_past_the_angle_label(
    boxes: list[dict[str, Any]], page: tuple[float, float], place: str
) -> None:
    anchor, pin = DRAGGED[place]
    _polar({"show": True, "loc": "axes", "anchor": anchor, "pin": pin}, MOMENTS, page)
    assert boxes[-1]["angles"] == []
    assert boxes[-1]["on_page"]


@pytest.mark.parametrize("page", [(3.4, 3.0), (7.0, 4.5), (10.0, 7.0)], ids=lambda p: f"{p[0]}in")
@pytest.mark.parametrize("renderer", [_single, _y2, _broken], ids=lambda f: f.__name__)
@pytest.mark.parametrize("rows", [9, 16, 25])
@pytest.mark.parametrize(
    ("anchor", "pin"),
    [([0.3, -0.04], [0, 1]), ([0.3, 1.02], [0, 0]), ([1.03, 0.0], [0, 0]), ([1.02, 1.05], [0, 0])],
    ids=["above", "below", "right", "corner"],
)
def test_room_for_a_tall_legend_never_fails_nor_crushes_the_plot(
    boxes: list[dict[str, Any]],
    renderer: Any,
    page: tuple[float, float],
    rows: int,
    anchor: list[float],
    pin: list[int],
) -> None:
    renderer({"show": True, "loc": "axes", "anchor": anchor, "pin": pin}, MANY[:rows], page)
    assert boxes[-1]["on_page"]
    assert boxes[-1]["frame_h"] >= 0.2


@pytest.mark.parametrize("page", [(3.4, 3.0), (7.0, 4.5)], ids=lambda p: f"{p[0]}in")
@pytest.mark.parametrize("loc", ["hand", "outside"])
def test_a_reflow_keeps_the_title_and_the_look(
    monkeypatch: pytest.MonkeyPatch, page: tuple[float, float], loc: str
) -> None:
    seen: list[tuple[str, list[tuple[str, str]], int]] = []
    original = Legend.draw

    def draw(self: Legend, renderer: Any) -> None:
        original(self, renderer)
        texts = [(str(t.get_color()), str(t.get_fontweight())) for t in self.get_texts()]
        seen.append((self.get_title().get_text(), texts, int(self._ncols)))

    draw._supports_rasterization = True  # type: ignore[attr-defined]
    monkeypatch.setattr(Legend, "draw", draw)
    legend: dict[str, Any] = {"show": True, "title": "Sample"}
    if loc == "hand":
        legend |= {"loc": "axes", "anchor": [1.03, 0.0], "pin": [0, 0]}
    else:
        legend |= {"loc": "auto"}
    fonts = {"legend": {"color": "#cc0000", "bold": True}}
    render_figure(
        X, MANY, fmt="png", width_in=page[0], height_in=page[1],
        overrides={"legend": legend, "text_fonts": fonts},
    )
    title, texts, columns = seen[-1]
    assert columns > 1  # it was reflowed
    assert title == "Sample"
    assert set(texts) == {("#cc0000", "bold")}


@pytest.mark.parametrize("renderer", [_single, _broken], ids=lambda f: f.__name__)
@pytest.mark.parametrize("page", [(3.4, 3.0), (7.0, 4.5)], ids=lambda p: f"{p[0]}in")
def test_a_wide_legend_inside_the_frame_takes_fewer_columns(
    boxes: list[dict[str, Any]], renderer: Any, page: tuple[float, float]
) -> None:
    six = BIG + [("a long measured channel name 5", np.sin(X) + 3)]
    legend = {"show": True, "loc": "axes", "anchor": [0.015, 0.017], "pin": [0, 0]}
    renderer({**legend, "columns": 3}, six, page)
    box = boxes[-1]
    assert box["on_page"]
    if not (renderer is _broken and page == (3.4, 3.0)):  # there a panel is narrower than a name
        assert box["right"] <= 1.0 + _TOL
    assert box["covered"] == []


@pytest.mark.parametrize("page", [(6.0, 4.0), (7.0, 4.5), (10.0, 7.0)], ids=lambda p: f"{p[0]}in")
@pytest.mark.parametrize("rows", [8, 12, 16])
@pytest.mark.parametrize(
    ("anchor", "pin"), [([0.015, 0.017], [0, 0]), ([0.985, 0.017], [1, 0])], ids=["nw", "ne"]
)
def test_a_tall_polar_legend_steps_clear_without_shrinking(
    monkeypatch: pytest.MonkeyPatch,
    boxes: list[dict[str, Any]],
    page: tuple[float, float],
    rows: int,
    anchor: list[float],
    pin: list[int],
) -> None:
    sizes: list[float] = []
    inner = Legend.draw

    def draw(self: Legend, renderer: Any) -> None:
        inner(self, renderer)
        sizes.append(float(self.get_texts()[0].get_fontsize()))

    draw._supports_rasterization = True  # type: ignore[attr-defined]
    monkeypatch.setattr(Legend, "draw", draw)
    _polar({"show": True, "loc": "axes", "anchor": anchor, "pin": pin}, MANY[:rows], page)
    assert boxes[-1]["angles"] == []
    assert boxes[-1]["on_page"]
    assert sizes[-1] == pytest.approx(9.0)


def _polar_drawn(
    monkeypatch: pytest.MonkeyPatch, rows: int, anchor: list[float], page: tuple[float, float]
) -> tuple[int, float, float]:
    """Columns, text size and the way (points) of a legend put by hand on a polar plot."""
    seen: list[tuple[int, float, float]] = []
    inner = Legend.draw

    def draw(self: Any, renderer: Any) -> None:
        inner(self, renderer)
        way = float(self._qz_way[0]) / self.figure.dpi * 72.0
        seen.append((int(self._ncols), float(self.get_texts()[0].get_fontsize()), way))

    draw._supports_rasterization = True  # type: ignore[attr-defined]
    monkeypatch.setattr(Legend, "draw", draw)
    _polar({"show": True, "loc": "axes", "anchor": anchor, "pin": [0, 0]}, MANY[:rows], page)
    return seen[-1]


@pytest.mark.parametrize("anchor", [[0.1, 0.55], [0.55, 0.55], [0.12, 0.2]])
def test_a_legend_put_on_the_circle_stays_there_as_it_is(
    monkeypatch: pytest.MonkeyPatch, boxes: list[dict[str, Any]], anchor: list[float]
) -> None:
    """Covering the circle and the curves is the person's choice: it was laid out in columns or
    moved beside the circle for it."""
    cols, size, way = _polar_drawn(monkeypatch, 3, anchor, (7.0, 6.0))
    assert (cols, size) == (1, 9.0)
    assert way <= 36.0
    assert boxes[-1]["covered"] == []


def test_the_pinned_point_wins_over_the_corner_older_releases_read(
    boxes: list[dict[str, Any]],
) -> None:
    pinned = {"show": True, "loc": "axes", "anchor": [0.98, 0.1], "pin": [1, 0]}
    _single(pinned, TWO, (6.0, 4.0))
    want = dict(boxes[-1])
    _single({**pinned, "anchor": [0.4, 0.1], "point": [0.98, 0.1]}, TWO, (6.0, 4.0))
    for side in ("left", "right", "top", "bottom"):
        assert boxes[-1][side] == pytest.approx(want[side], abs=1e-6)
