"""Notes and legends of an exported page: outside legends, curves over notes, notes on one spot."""

from __future__ import annotations

import json
from typing import Any

import matplotlib.figure
import numpy as np
import pytest

from quantized.routes.export_page import FigurePageRequest, export_figure_page

_X = np.linspace(0.0, 10.0, 201)


def _figure(
    ys: list[Any],
    notes: list[dict[str, Any]] | None = None,
    legend: dict[str, Any] | None = None,
    y2: list[int] | None = None,
    ylim: tuple[float, float] = (-1.5, 1.5),
) -> dict[str, Any]:
    values = np.column_stack([np.broadcast_to(y, _X.shape) for y in ys]).tolist()
    spec: dict[str, Any] = {
        "dataset": {
            "time": _X.tolist(),
            "values": values,
            "labels": [f"curve {i}" for i in range(len(ys))],
            "units": [""] * len(ys),
            "metadata": {},
        },
        "y_keys": list(range(len(ys))),
        "x_label": "X",
        "y_label": "Y",
        "overrides": {
            "annotations": notes or [],
            "legend": legend or {"show": False},
            "x_lim": [0.0, 10.0],
            "y_lim": list(ylim),
        },
    }
    if y2 is not None:
        spec["y2_keys"], spec["y2_label"] = y2, "R"
        spec["overrides"]["y2_lim"] = list(ylim)
    return spec


def _page(
    monkeypatch: pytest.MonkeyPatch,
    figures: list[dict[str, Any]],
    rects: list[list[float]] | None = None,
    **request: Any,
) -> tuple[Any, bytes]:
    """The page export of ``figures`` (one below the other): its drawn figure and its file."""
    seen: list[Any] = []
    savefig = matplotlib.figure.Figure.savefig

    def keep(fig: Any, *args: Any, **kwargs: Any) -> Any:
        out = savefig(fig, *args, **kwargs)
        seen.append(fig)
        return out

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", keep)
    panels: list[dict[str, Any]] = [
        {"figure": f, "row": i, "col": 0} for i, f in enumerate(figures)
    ]
    for panel, rect in zip(panels, rects or [], strict=False):
        panel["page_rect"] = rect
    body = {
        "rows": len(figures),
        "cols": 1,
        "panels": panels,
        "label_format": "none",
        "width_in": 6.0,
        "height_in": 6.0,
        "filename": "page",
        **request,
    }
    response = export_figure_page(FigurePageRequest(**json.loads(json.dumps(body))))
    return seen[-1], bytes(response.body)


def _points(fig: Any, artist: Any) -> tuple[float, float, float, float]:
    box = artist.get_window_extent(fig.canvas.get_renderer())
    s = 72.0 / fig.dpi
    return (box.x0 * s, box.y0 * s, box.x1 * s, box.y1 * s)


@pytest.mark.parametrize(("fmt", "dpi"), [("pdf", None), ("png", 100), ("png", 300)])
@pytest.mark.parametrize("loc", ["outside top", "outside right"])
def test_an_outside_legend_keeps_its_place_when_a_note_touches_it(
    monkeypatch: pytest.MonkeyPatch, loc: str, fmt: str, dpi: int | None
) -> None:
    note = (
        {"x": 4.2, "y": 1.42, "text": "peak at 5 K", "dot": False}
        if loc == "outside top"
        else {"x": 9.3, "y": 0.0, "text": "tail of the scan", "dot": False}
    )
    upper = _figure([np.sin(_X), np.cos(_X)], [note], {"show": True, "loc": loc})
    options: dict[str, Any] = {"fmt": fmt} if dpi is None else {"fmt": fmt, "dpi": dpi}
    fig, _ = _page(monkeypatch, [upper, _figure([np.sin(_X)])], **options)
    ax = fig.axes[0]
    frame = _points(fig, ax)
    legend = _points(fig, ax.get_legend())
    if loc == "outside top":
        assert frame[3] - frame[1] > 140.0  # the plot keeps its height
        assert legend[1] >= frame[3] - 1.0  # the legend stands above it
    else:
        assert frame[2] - frame[0] > 280.0
        assert legend[0] >= frame[2] - 1.0


def _note_and_right_curve(fig: Any) -> tuple[float, float]:
    """(zorder of the note's text, highest zorder of the right axis' curve) as drawn."""
    host = fig.axes[0]
    (note,) = [t for t in host.texts if t.get_text() == "Py"]
    curves = [a for ax in fig.axes for a in [*ax.lines, *ax.artists]]
    (curve,) = [a for a in curves if a.get_label() == "curve 1"]
    assert curve.axes is host, "the right axis' curve still paints over the note"
    return note.get_zorder(), curve.get_zorder()


def test_a_note_stands_above_a_right_axis_curve_that_crosses_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    note = {"x": 4.0, "y": 0.45, "text": "Py", "corner": True}
    figure = _figure([0 * _X - 1.0, 0 * _X + 0.4], [note], y2=[1])
    fig, _ = _page(monkeypatch, [figure], [[0.1, 0.1, 0.75, 0.75]], fmt="png", dpi=100)
    above, below = _note_and_right_curve(fig)
    assert above > below


def test_a_double_y_plot_whose_note_no_curve_crosses_is_painted_as_before(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    note = {"x": 4.0, "y": 1.3, "text": "Py", "corner": True}
    figure = _figure([0 * _X - 1.0, 0 * _X + 0.4], [note], y2=[1])
    fig, _ = _page(monkeypatch, [figure], [[0.1, 0.1, 0.75, 0.75]], fmt="png", dpi=100)
    assert [a.get_label() for a in fig.axes[1].lines] == ["curve 1"]


def _boxes(fig: Any, text: str) -> list[tuple[float, float, float, float]]:
    return [_points(fig, t) for t in fig.axes[0].texts if t.get_text() == text]


def _overlap(a: tuple[float, ...], b: tuple[float, ...]) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


@pytest.mark.parametrize("place", ["beside the legend", "over the frame's edge"])
def test_two_identical_notes_on_one_spot_stay_one(
    monkeypatch: pytest.MonkeyPatch, place: str
) -> None:
    # hanging over the frame's right edge: onto a placed legend, or onto clear paper
    x, y = (9.9, 1.3) if place == "beside the legend" else (9.9, 0.2)
    note = {"x": x, "y": y, "text": "(a)", "corner": True}
    legend = {"show": True, "loc": "axes", "anchor": [0.84, 0.04]}
    figure = _figure([0 * _X - 1.0], [note, dict(note)], legend)
    fig, _ = _page(monkeypatch, [figure], [[0.1, 0.1, 0.75, 0.75]], fmt="png", dpi=100)
    first, second = _boxes(fig, "(a)")
    assert first == pytest.approx(second, abs=0.1)


@pytest.mark.parametrize("pulled", [True, False])
def test_a_note_the_import_pulled_inside_stands_beside_the_note_it_lies_on(
    monkeypatch: pytest.MonkeyPatch, pulled: bool
) -> None:
    other = {"x": 4.0, "y": 0.0, "text": "SiO2", "corner": True}
    note = {"x": 4.3, "y": 0.0, "text": "(h)", "corner": True, "pulled": pulled}
    figure = _figure([0 * _X - 1.0], [other, note])
    fig, _ = _page(monkeypatch, [figure], [[0.1, 0.1, 0.75, 0.75]], fmt="png", dpi=100)
    ((a,), (b,)) = _boxes(fig, "SiO2"), _boxes(fig, "(h)")
    # notes Origin itself put on one another are left so
    assert bool(_overlap(a, b)) == (not pulled)


def test_a_cornered_legend_takes_the_place_that_covers_no_curve(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    note = {"x": 8.7, "y": 1.45, "text": "T = 300 K", "corner": True}
    ys = [0 * _X + 0.85, 0 * _X + 0.7, 0 * _X + 0.55]
    figure = _figure(ys, [note], {"show": True, "loc": "upper right"})
    fig, _ = _page(
        monkeypatch, [figure], [[0.12, 0.12, 0.8, 0.8]], fmt="png", dpi=150, height_in=4.0
    )
    ax = fig.axes[0]
    legend = ax.get_legend().get_window_extent(fig.canvas.get_renderer())
    text = ax.texts[0].get_window_extent(fig.canvas.get_renderer())
    assert not legend.overlaps(text)
    for line in ax.lines:
        level = ax.transData.transform((0.0, line.get_ydata()[0]))[1]
        assert not legend.y0 < level < legend.y1, "the legend covers a curve"


@pytest.mark.parametrize("pair_first", [True, False])
def test_a_right_axis_keeps_its_numbers_beside_a_panel_on_the_same_rectangle(
    monkeypatch: pytest.MonkeyPatch, pair_first: bool
) -> None:
    pair = _figure([0 * _X, 0 * _X + 0.5], y2=[1], ylim=(0.0, 1200.0))
    plain = _figure([0 * _X], ylim=(0.0, 1200.0))
    figures = [pair, plain] if pair_first else [plain, pair]
    rect = [0.15, 0.15, 0.65, 0.7]
    fig, _ = _page(monkeypatch, figures, [rect, rect], fmt="png", dpi=100)
    (right,) = [a for a in fig.axes if a.get_ylabel() == "R"]
    lo, hi = right.get_ylim()
    ticks = [t for t in right.yaxis.get_major_ticks() if lo <= t.get_loc() <= hi]
    assert len(ticks) > 2
    assert all(t.label2.get_visible() for t in ticks)


@pytest.mark.parametrize("sliver", [True, False])
def test_a_note_whose_edge_runs_into_its_neighbour_steps_clear(
    monkeypatch: pytest.MonkeyPatch, sliver: bool
) -> None:
    """Two columns Origin set side by side ("Py", "Ru") whose text is wider here. A real overlap
    Origin itself made is left as it is."""
    def place(x2: float) -> list[tuple[float, float, float, float]]:
        spots = ((3.0, "Py"), (x2, "Ru"))
        notes = [{"x": x, "y": 0.0, "text": t, "corner": True} for x, t in spots]
        fig, _ = _page(monkeypatch, [_figure([np.full(_X.shape, 1.2)], notes)])
        return [_points(fig, t) for t in fig.axes[0].texts if t.get_text() in ("Py", "Ru")]

    far = place(8.0)
    unit = (far[1][0] - far[0][0]) / 5.0  # points per data unit
    width = far[0][2] - far[0][0]
    one, two = place(3.0 + (width - (2.0 if sliver else 9.0)) / unit)
    assert (two[0] >= one[2]) == sliver


def test_a_note_off_the_frame_stays_there_though_it_runs_into_its_neighbour(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def place(x2: float) -> dict[str, tuple[float, float, float, float]]:
        spots = (("Sample A", 3.0, 1.9), ("(b)", x2, 1.9), ("T = 5 K", 1.0, 0.0))
        notes = [{"x": x, "y": y, "text": t, "corner": True} for t, x, y in spots]
        fig, _ = _page(monkeypatch, [_figure([np.full(_X.shape, 1.2)], notes)])
        return {t.get_text(): _points(fig, t) for t in fig.axes[0].texts}

    far = place(8.0)
    unit = (far["(b)"][0] - far["Sample A"][0]) / 5.0
    width = far["Sample A"][2] - far["Sample A"][0]
    near = place(3.0 + (width - 2.0) / unit)
    assert near["Sample A"] == pytest.approx(far["Sample A"], abs=0.1)


def test_a_page_with_narrow_gaps_keeps_its_text_size_and_leaves_shared_x_numbers_below(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    figures = [_figure([np.sin(_X)]) for _ in range(3)]
    rects = [[0.12, 0.04 + i * 0.29, 0.8, 0.27] for i in range(3)]
    fig, _ = _page(monkeypatch, figures, rects, fmt="png", dpi=60, width_in=6, height_in=4)
    fig.canvas.draw()
    assert [a.xaxis.label.get_fontsize() for a in fig.axes] == [10.0, 10.0, 10.0]
    shown = [any(t.get_visible() and t.get_text() for t in a.get_xticklabels()) for a in fig.axes]
    assert shown == [False, False, True]
