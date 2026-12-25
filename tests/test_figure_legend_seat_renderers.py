"""The same legend rules through the real renderers, measured on the figure as it is saved: a tall
legend does not squeeze the plot, nothing raised leaves the page, page letters stay readable, an
"outside" legend stays outside, and a polar legend is seated."""

from __future__ import annotations

from typing import Any

import pytest

pytest.importorskip("matplotlib")

from matplotlib.figure import Figure  # noqa: E402

from quantized.calc.figure import render_figure  # noqa: E402
from quantized.calc.figure_page import PagePanel, render_figure_page  # noqa: E402
from quantized.calc.figure_polar import render_polar_figure  # noqa: E402

X = [0.0, 1.0]


def _series(n: int) -> list[tuple[str, list[float]]]:
    return [(f"Curve number {k}", [k, k + 1.0]) for k in range(n)]


def _look(columns: int) -> dict[str, Any]:
    return {"text_fonts": {"legend": {"columns": columns, "by_row": True}}}


def _above(columns: int, align: float = 0.0) -> dict[str, Any]:
    return {"legend": {"show": True, "loc": "axes", "anchor": [align, -1]}, **_look(columns)}


def _inside(columns: int) -> dict[str, Any]:
    return {"legend": {"show": True, "loc": "axes", "anchor": [0.02, 0.02]}, **_look(columns)}


def _box(artist: Any) -> Any:
    return artist.get_window_extent()


def _measure(monkeypatch: pytest.MonkeyPatch, render: Any) -> list[dict[str, Any]]:
    """Run ``render`` and measure each axes of the figure it saves."""
    seen: list[dict[str, Any]] = []
    save = Figure.savefig

    def spy(fig: Any, *args: Any, **kwargs: Any) -> Any:
        fig.canvas.draw()
        seen.clear()
        for ax in fig.axes:
            legend = ax.get_legend()
            if legend is None:
                continue
            titles = [t for t in (ax.title, ax._left_title, ax._right_title) if t.get_text()]
            angle = [t for t in ax.get_xticklabels() if t.get_text()] if ax.name == "polar" else []
            ticks = [] if ax.name == "polar" else [
                t for a in fig.axes for axis in (a.xaxis, a.yaxis)
                for t in axis.get_ticklabels() if t.get_visible() and t.get_text()]
            seen.append({
                "ticks": [_box(t) for t in ticks],
                "legend": _box(legend).bounds, "frame": _box(ax).bounds, "page": fig.bbox.bounds,
                "titles": [_box(t) for t in titles], "angle": [_box(t) for t in angle],
                "box": _box(legend),
                "letters": [_box(t) for t in (*fig.texts, *(
                    t for a in fig.axes for t in (a._left_title, *a.texts)))
                            if t.get_text().startswith("(")],
            })
        return save(fig, *args, **kwargs)

    monkeypatch.setattr(Figure, "savefig", spy)
    render()
    assert seen, "no legend drawn"
    return list(seen)


def _whole(got: dict[str, Any]) -> list[str]:
    """What is wrong with one measured axes: off the page, or printed over."""
    wrong = []
    _, _, width, height = got["page"]
    box = got["box"]
    if box.x0 < -1 or box.y0 < -1 or box.x1 > width + 1 or box.y1 > height + 1:
        wrong.append("legend off the page")
    for title in got["titles"]:
        if title.y1 > height + 1 or title.y0 < -1:
            wrong.append("title off the page")
        if title.overlaps(box):
            wrong.append("title under the legend")
    above = box.y0 >= got["frame"][1] + got["frame"][3] - 1
    if above and any(t.overlaps(box) for t in got["ticks"]):
        wrong.append("tick label under the legend")
    if any(t.overlaps(box) for t in got["angle"]):
        wrong.append("angle label under the legend")
    if any(t.overlaps(box) for t in got["letters"]):
        wrong.append("page letter under the legend")
    return wrong


@pytest.mark.parametrize("entries,columns", [
    (5, 1), (6, 1), (8, 1), (12, 1), (12, 2), (16, 2), (25, 3), (4, 1),
])
def test_a_tall_legend_does_not_squeeze_the_plot(
    monkeypatch: pytest.MonkeyPatch, entries: int, columns: int
) -> None:
    def draw(over: dict[str, Any]) -> dict[str, Any]:
        def render() -> None:
            render_figure(X, _series(entries), fmt="png", style="aps", title="Panel title",
                          x_label="Depth", y_label="Density", overrides=over)

        return _measure(monkeypatch, render)[0]

    got, ref = draw(_above(columns)), draw(_inside(columns))
    assert got["frame"][3] >= 0.6 * ref["frame"][3], (got["frame"], ref["frame"])
    assert _whole(got) == []


@pytest.mark.parametrize("y0", [0.02, 0.1, 0.14, 0.17, 0.2])
def test_a_free_pages_raised_title_stays_on_the_page(
    monkeypatch: pytest.MonkeyPatch, y0: float
) -> None:
    def draw(over: dict[str, Any]) -> dict[str, Any]:
        panel = PagePanel(x=X, series=_series(4), row=0, col=0, title="Top title",
                          page_rect=(0.15, y0, 0.8, 0.6), overrides=over)

        def render() -> None:
            render_figure_page([panel], rows=1, cols=1, fmt="png", width_in=4, height_in=4,
                               dpi=100)

        return _measure(monkeypatch, render)[0]

    got, ref = draw(_above(2)), draw(_inside(2))
    top = got["page"][3]
    # a title the page already cuts without the legend is the panel's own place
    if all(t.y1 <= top + 1 for t in ref["titles"]):
        assert _whole(got) == []


@pytest.mark.parametrize("label_pos", ["nw", "outside"])
@pytest.mark.parametrize("size", [(3.4, 3.0), (7.0, 6.0)])
@pytest.mark.parametrize("gap", [None, 0.02, 0.15])
def test_page_letters_stay_clear_of_a_legend(
    monkeypatch: pytest.MonkeyPatch, label_pos: str, size: tuple[float, float], gap: float | None
) -> None:
    """``gap`` None: a grid page; else two panels at fixed places that far apart."""
    high = None if gap is None else (0.8 - gap) / 2
    panels = [
        PagePanel(x=X, series=_series(4), row=row, col=0, overrides=_above(2),
                  page_rect=None if high is None else (0.15, 0.08 + row * (high + gap), 0.8, high))
        for row in (0, 1)
    ]

    def render() -> None:
        render_figure_page(panels, rows=2, cols=1, fmt="png", width_in=size[0],
                           height_in=size[1], dpi=100, label_pos=label_pos)

    for got in _measure(monkeypatch, render):
        assert _whole(got) == []


@pytest.mark.parametrize("loc,entries", [("outside right", 4), ("outside top", 4), ("auto", 10)])
def test_an_outside_legend_with_imported_columns_stays_outside(
    monkeypatch: pytest.MonkeyPatch, loc: str, entries: int
) -> None:
    over = {"legend": {"show": True, "loc": loc}, **_look(2)}

    def render() -> None:
        render_figure(X, _series(entries), fmt="png", width_in=7, height_in=4.5, dpi=100,
                      overrides=over)

    got = _measure(monkeypatch, render)[0]
    left, low, width, height = got["frame"]
    box = got["box"]
    assert box.x0 >= left + width - 1 or box.y0 >= low + height - 1, (box.bounds, got["frame"])
    assert _whole(got) == []


def _polar(monkeypatch: pytest.MonkeyPatch, legend: dict[str, Any], columns: int,
           title: str) -> dict[str, Any]:
    names = ("alpha", "beta", "gamma", "delta")
    series = [(name, [1.0, 2.0 + k, 1.5]) for k, name in enumerate(names)]

    def render() -> None:
        render_polar_figure([0.0, 120.0, 240.0], series, fmt="png", width_in=5, height_in=4.5,
                            dpi=100, title=title, legend=legend,
                            text_fonts=_look(columns)["text_fonts"])

    return _measure(monkeypatch, render)[0]


@pytest.mark.parametrize("columns", [1, 2, 4])
@pytest.mark.parametrize("title", ["", "Polar title"])
def test_a_polar_legend_above_is_seated(
    monkeypatch: pytest.MonkeyPatch, columns: int, title: str
) -> None:
    got = _polar(monkeypatch, {"show": True, "loc": "axes", "anchor": [0.5, -1]}, columns, title)
    assert _whole(got) == []


def test_a_polar_auto_legend_with_columns_stays_beside_the_circle(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    got = _polar(monkeypatch, {"show": True, "loc": "auto"}, 2, "")
    left, _, width, _ = got["frame"]
    assert got["box"].x0 >= left + width - 1
    assert _whole(got) == []
