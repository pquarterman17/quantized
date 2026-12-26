"""Legends above the frame through the real renderers: a small part of the sweep that compared them
with the last release. On the finished figure a legend is whole on the page and on no text, frame
or other legend; the plot keeps 60 % of the height and 90 % of the width it has with the legend
inside; no other text is smaller; and the export draws the figure at most twice more."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any

import numpy as np
import pytest
from matplotlib.figure import Figure

from quantized.calc import figure_legend_seat as seat
from quantized.calc.figure import render_figure
from quantized.calc.figure_legend_hand import usable_legend
from quantized.calc.figure_legend_texts import axes_texts, page_texts
from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_polar import render_polar_figure

X = np.linspace(0.0, 10.0, 40)
SHORT = ["Nuclear", "Total"]
LONG = ["Nuclear profile", "Magnetization parallel", "Magnetization perpendicular", "Total SLD"]
ABOVE = (0.0, -1.0)
INSIDE = (0.02, 0.02)
Box = tuple[float, float, float, float]


class Seen:
    fig: Any = None
    draws = 0


@pytest.fixture
def seen(monkeypatch: pytest.MonkeyPatch) -> Iterator[Seen]:
    """The figure as it was saved, and how often it was drawn."""
    out = Seen()
    save, draw = Figure.savefig, Figure.draw

    def spy(self: Figure, *a: Any, **k: Any) -> Any:
        out.fig = self
        return save(self, *a, **k)

    def count(self: Figure, *a: Any, **k: Any) -> Any:
        out.draws += 1
        return draw(self, *a, **k)

    count._supports_rasterization = True  # type: ignore[attr-defined]
    monkeypatch.setattr(Figure, "savefig", spy)
    monkeypatch.setattr(Figure, "draw", count)
    yield out


def _ov(anchor: tuple[float, float], columns: int) -> dict[str, Any]:
    loc = "outside top" if anchor[1] < 0 else "axes"  # as the app sends it
    return {"legend": {"show": True, "loc": loc, "anchor": list(anchor)},
            "text_fonts": {"legend": {"columns": columns, "by_row": True}}}


def _series(names: list[str], scale: float = 1.0) -> list[tuple[str, Any]]:
    return [(n, scale * (np.sin(X + k) + 2)) for k, n in enumerate(names)]


def _single(ov: dict[str, Any], names: list[str], size: tuple[float, float], **k: Any) -> None:
    render_figure(X, _series(names, k.pop("scale", 1.0)), fmt="png", dpi=100, width_in=size[0],
                  height_in=size[1], x_label="Depth (nm)", y_label="Density", overrides=ov, **k)


def _polar(ov: dict[str, Any], names: list[str], size: tuple[float, float]) -> None:
    render_polar_figure(X * 36, _series(names), fmt="png", dpi=100, width_in=size[0],
                        height_in=size[1], r_label="Intensity", legend=ov["legend"],
                        text_fonts=ov["text_fonts"])


def _page(ov: dict[str, Any], names: list[str], size: tuple[float, float], *, grid: bool,
          **k: Any) -> None:
    rects = [(0.12 + 0.46 * c, 0.12 + 0.47 * r, 0.36, 0.28) for r in range(2) for c in range(2)]
    panels = [
        PagePanel(x=X, series=_series(names), row=i // 2, col=i % 2, title="Panel title",
                  x_label="Depth (nm)", y_label="Density", overrides=ov,
                  **({} if grid else {"page_rect": rects[i]}))
        for i in range(4)
    ]
    render_figure_page(panels, rows=2, cols=2, fmt="png", dpi=100, width_in=size[0],
                       height_in=size[1], label_format="(a)" if grid else "none", **k)


KINDS: dict[str, Callable[..., None]] = {
    "single": _single,
    "titled with a factor": lambda ov, n, s: _single(ov, n, s, title="A title", scale=1e5),
    "second Y": lambda ov, n, s: _single(ov, n, s, y2_mask=[k == 1 for k in range(len(n))]),
    "broken X": lambda ov, n, s: _single({**ov, "x_breaks": [(4.0, 6.0)]}, n, s),
    "polar": _polar,
    "grid": lambda ov, n, s: _page(ov, n, s, grid=True),
    "free page": lambda ov, n, s: _page(ov, n, s, grid=False),
}


def _box(bb: Any) -> Box:
    return float(bb.x0), float(bb.y0), float(bb.x1), float(bb.y1)


def _hit(a: Box, b: Box, by: float = 1.0) -> bool:
    wide = min(a[2], b[2]) - max(a[0], b[0])
    return bool(wide > by and min(a[3], b[3]) - max(a[1], b[1]) > by)


def _measure(fig: Any) -> tuple[list[Box], list[Box], list[Box], list[float]]:
    """Legends, texts, frames and the sizes of the tick numbers."""
    rend = fig.canvas.get_renderer()
    axes = [a for a in fig.axes if a.get_visible()]
    legends = [_box(g.get_window_extent(rend)) for a in axes if (g := a.get_legend())]
    texts = [b for a in axes for b in axes_texts(a, rend)] + page_texts(fig, rend)
    sizes = [t.get_fontsize() for a in axes for t in a.xaxis.get_ticklabels()[:1]]
    return legends, texts, [_box(a.get_window_extent(rend)) for a in axes], sizes


@pytest.mark.parametrize("size", [(3.4, 3.0), (7.0, 4.5)], ids=["3.4in", "7in"])
@pytest.mark.parametrize("names", [SHORT, LONG], ids=["short", "long"])
@pytest.mark.parametrize("kind", KINDS)
def test_above_harms_nothing(
    seen: Seen, kind: str, names: list[str], size: tuple[float, float]
) -> None:
    KINDS[kind](_ov(INSIDE, 1), names, size)
    _, _, was, sizes = _measure(seen.fig)
    draws, seen.draws = seen.draws, 0
    KINDS[kind](_ov(ABOVE, 2), names, size)
    legends, texts, frames, now = _measure(seen.fig)
    wide, high = seen.fig.bbox.width, seen.fig.bbox.height
    held = [a.get_legend() for a in seen.fig.axes if a.get_visible() and a.get_legend()]
    assert legends
    for i, (box, legend) in enumerate(zip(legends, held, strict=True)):
        assert box[0] >= -1 and box[1] >= -1 and box[2] <= wide + 1 and box[3] <= high + 1
        assert not any(_hit(box, t) for t in texts)
        assert not any(_hit(box, other) for other in legends[i + 1:])
        if not legend._qz_inside:
            assert not any(_hit(box, f) for f in frames)
    if len(was) == len(frames):  # (a broken row has as many segments either way)
        for a, b in zip(was, frames, strict=True):
            assert b[3] - b[1] >= 0.6 * (a[3] - a[1]) - 1
            assert b[2] - b[0] >= (0.6 if kind == "polar" else 0.9) * (a[2] - a[0]) - 1
    assert now == pytest.approx(sizes)
    assert seen.draws <= draws + 2


def test_a_page_that_is_measured_small_is_not_measured_again_for_a_legend(
    seen: Seen, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A free page's band rule reads its panels before any legend is seated: placing the texts for
    a legend moved a number by a quarter pixel, and the page's text came out a step smaller."""
    from quantized.calc import figure_page_settle as bands

    order: list[str] = []
    measure, place = bands.measure_page, seat.place_texts
    monkeypatch.setattr(
        bands, "measure_page", lambda *a, **k: (order.append("measure"), measure(*a, **k))[1])
    monkeypatch.setattr(seat, "place_texts", lambda fig: (order.append("seat"), place(fig))[1])
    _page(_ov(ABOVE, 2), SHORT, (7.0, 4.5), grid=False,
          origin_page={"ref_width_in": 7.0, "ref_frac": 1.0})
    assert "measure" in order and "seat" in order
    assert order.index("measure") < order.index("seat")


@pytest.mark.parametrize("anchor", [ABOVE, (1.0, -1.0)])
def test_an_origin_pages_numbers_keep_their_size_under_a_legend(
    seen: Seen, anchor: tuple[float, float]
) -> None:
    """The numbers were shrunk to 65 % to bring onto the page a legend that then moved anyway."""
    page = {"ref_width_in": 10.7, "ref_frac": 1, "frame": [0.17, 0.05, 0.86, 0.83],
            "text": {"legend": 20, "y_title": 22, "x_title": 22, "tick": 18}}
    _single(_ov(INSIDE, 1), LONG, (7.0, 4.5), origin_page=page)
    want = _measure(seen.fig)[3]
    _single(_ov(anchor, 1), LONG, (7.0, 4.5), origin_page=page)
    assert _measure(seen.fig)[3] == pytest.approx(want)


def test_a_hung_legend_wider_than_its_panel_stays_off_the_next_one(seen: Seen) -> None:
    """An imported legend at a place inside its frame ran over the next panel and squeezed both
    plots to a line."""
    ov = {"legend": {"show": True, "loc": "axes", "anchor": [0.0, 0.0]}}
    panels = [
        PagePanel(x=X, series=_series(LONG), row=0, col=c, x_label="Depth (nm)", y_label="Density",
                  overrides=ov)
        for c in range(2)
    ]
    render_figure_page(panels, rows=1, cols=2, fmt="png", dpi=100, width_in=3.4, height_in=3.0)
    legends, texts, frames, _ = _measure(seen.fig)
    assert min(f[2] - f[0] for f in frames) > 80
    assert not _hit(legends[0], frames[1]) and not _hit(legends[1], frames[0])
    assert not any(_hit(box, t) for box in legends for t in texts)


@pytest.mark.parametrize("loc", ["outside top", "auto", "axes"])
def test_above_is_read_under_every_name_it_is_sent_by(loc: str) -> None:
    assert usable_legend({"loc": loc, "anchor": [0.5, -1]})["loc"] == "axes"


@pytest.mark.parametrize("legend", [{"loc": "outside top"}, {"loc": "auto", "anchor": [0.1, 0.2]}])
def test_other_places_of_those_names_stay_what_they_were(legend: dict[str, Any]) -> None:
    assert usable_legend(legend) is legend


def test_a_panel_letter_steps_off_the_numbers_of_a_lower_plot(seen: Seen) -> None:
    """A legend above leaves the plot lower; its letter then found no place inside, beside the
    curves, and was printed on the first number of the X axis."""
    names = [f"Magnetization perpendicular {k}" for k in range(1, 7)]
    series = [(n, 1e5 * (0.5 * np.sin(X / 2 + k) + 1 + k)) for k, n in enumerate(names)]
    panels = [
        PagePanel(x=X / 2.5, series=series, row=r, col=c, x_label="Depth (nm)", y_label="Density",
                  overrides=_ov((0.5, -1.0), 2))
        for r in range(3) for c in range(2)
    ]
    render_figure_page(panels, rows=3, cols=2, fmt="png", dpi=100, width_in=10.0, height_in=7.0,
                       label_format="(a)")
    rend = seen.fig.canvas.get_renderer()
    legends, texts, _, _ = _measure(seen.fig)
    letters = [_box(t.get_window_extent(rend)) for a in seen.fig.axes for t in a.texts]
    assert len(letters) == 6
    assert not any(_hit(a, b) for a in letters for b in [*texts, *legends])
