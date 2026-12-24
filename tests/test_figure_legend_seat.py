"""An imported legend's columns and place on export: one count, rows in the given order, never off
the page, on another panel or on a text (above the frame), never wider than its frame (inside)."""

from __future__ import annotations

from itertools import product
from typing import Any

import pytest

pytest.importorskip("matplotlib")

from matplotlib.backends.backend_agg import FigureCanvasAgg  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402

from quantized.calc.figure_legend_order import draw_legend  # noqa: E402
from quantized.calc.figure_legend_outside import fit_outside_legends  # noqa: E402
from quantized.calc.figure_legend_seat import seat_above_legends  # noqa: E402
from quantized.calc.figure_overrides import legend_kwargs  # noqa: E402
from quantized.calc.figure_styles import figure_style  # noqa: E402

ENTRIES = ["Nuclear profile", "Magnetization parallel", "Magnetization across", "Total SLD",
           "Fit", "Data", "Residual", "Background"]


def _spec(align: float, columns: int) -> dict[str, Any]:
    return {
        "legend": {"show": True, "loc": "axes", "anchor": [align, -1]},
        "text_fonts": {"legend": {"columns": columns, "by_row": True}},
    }


def _plot(ax: Any, n: int) -> None:
    for k, name in enumerate(ENTRIES[:n]):
        ax.plot([0, 1], [k, k + 1], label=name)


def _legend(fig: Figure, ax: Any, ov: dict[str, Any], n: int) -> Any:
    kw = legend_kwargs(fig, ax, figure_style("aps"), ov["legend"], n_series=n)
    assert kw is not None
    return draw_legend(ax, ov, kw)


def _read(legend: Any) -> list[str]:
    """The names as a reader takes them: line by line, left to right."""
    boxes = [(t.get_window_extent(), t.get_text()) for t in legend.get_texts()]
    size = max((b.height for b, _ in boxes), default=1.0)
    lines: list[list[tuple[Any, str]]] = []
    for box, name in sorted(boxes, key=lambda b: -b[0].y0):
        if not lines or lines[-1][0][0].y0 - box.y0 > size / 2:
            lines.append([])
        lines[-1].append((box, name))
    return [name for line in lines for _, name in sorted(line, key=lambda b: b[0].x0)]


def _texts(fig: Figure, legend: Any) -> list[Any]:
    """Every text outside legends that is drawn."""
    out = [t for t in fig.texts if t.get_text()]
    for ax in fig.axes:
        out += [ax.title, ax.xaxis.label, ax.yaxis.label, ax.xaxis.get_offset_text(),
                ax.yaxis.get_offset_text(), *ax.xaxis.get_ticklabels(which="both"),
                *ax.yaxis.get_ticklabels(which="both")]
    return [t for t in out if t.get_visible() and t.get_text()]


def _build(n: int, columns: int, align: float, title: str, top: str, panels: float | None,
           width: float) -> tuple[Figure, Any, Any]:
    fig = Figure(figsize=(width, width * 0.75), dpi=100)
    FigureCanvasAgg(fig)
    other = None
    if panels is None:
        ax = fig.add_subplot()
    else:  # two stacked panels at fixed places, ``panels`` of the page apart
        high = (0.78 - panels) / 2
        other = fig.add_axes((0.15, 0.13 + high + panels, 0.8, high))
        ax = fig.add_axes((0.15, 0.13, 0.8, high))
        other.plot([0, 1], [0, 1])
        other.set_xlabel("Depth")
    _plot(ax, n)
    if top == "axis":
        ax.twiny().set_xlabel("Turned right axis")
    elif top == "factor":
        ax.set_ylim(0, 2e-6)
    ax.set_title(title)
    ov = _spec(align, columns)
    legend = _legend(fig, ax, ov, n)
    lay = fig.tight_layout if panels is None else None  # as figure_layout hands it on
    fit_outside_legends(fig, lay=lay)
    if lay is not None:
        lay()
    seat_above_legends(fig)
    fig.canvas.draw()
    return fig, ax, legend


def _check(fig: Figure, ax: Any, legend: Any, n: int, other: Any) -> list[str]:
    box, page, frame = legend.get_window_extent(), fig.bbox, ax.get_window_extent()
    wrong = []
    if box.x0 < -1 or box.y0 < -1 or box.x1 > page.width + 1 or box.y1 > page.height + 1:
        wrong.append("off the page")
    above = box.y0 >= frame.y1 - 1
    if above and other is not None and other.get_tightbbox().overlaps(box):
        wrong.append("on the other panel")
    if above:
        hit = [t.get_text() for t in _texts(fig, legend) if t.get_window_extent().overlaps(box)]
        if hit:
            wrong.append(f"on {hit}")
    elif not (box.y1 <= frame.y1 + 1 and box.x1 <= frame.x1 + 1 and box.x0 >= frame.x0 - 1):
        wrong.append("neither above nor inside")
    if _read(legend) != ENTRIES[:n]:
        wrong.append(f"order {_read(legend)}")
    return wrong


TABLE = list(product((1, 4, 8), (1, 2, 4, 6), (0.0, 1.0), ("", "Panel title"),
                     ("", "axis", "factor"), (None, 0.02, 0.2), (3.4, 7.0)))


@pytest.mark.parametrize("part", range(8))
def test_table_of_legends_above_a_frame(part: int) -> None:
    bad = []
    for case in TABLE[part::8 * 6]:  # every 6th row of the table, spread over all of its axes
        n, columns, align, title, top, panels, width = case
        fig, ax, legend = _build(*case)
        other = fig.axes[0] if panels is not None else None
        if found := _check(fig, ax, legend, n, other):
            bad.append((case, found))
    assert not bad, bad


def test_a_legend_with_room_stands_above_in_the_stated_columns() -> None:
    fig, ax, legend = _build(4, 2, 1.0, "Panel title", "axis", None, 7.0)
    box, frame = legend.get_window_extent(), ax.get_window_extent()
    assert legend._ncols == 2 and box.y0 >= frame.y1
    assert box.x1 == pytest.approx(frame.x1, abs=1.0)
    assert ax.title.get_window_extent().y0 >= box.y1  # the title over the legend
    assert _check(fig, ax, legend, 4, None) == []


def test_another_panels_texts_do_not_lift_it() -> None:
    fig, ax, legend = _build(1, 1, 0.5, "", "", 0.02, 7.0)
    box, frame = legend.get_window_extent(), ax.get_window_extent()
    assert box.y0 < frame.y1 or box.y0 - frame.y1 < 0.1 * frame.height


def test_no_room_above_stands_inside() -> None:
    fig, ax, legend = _build(8, 1, 0.0, "", "", 0.02, 3.4)
    assert legend.get_window_extent().y1 <= ax.get_window_extent().y1 + 1


def test_a_legend_above_that_the_user_placed_keeps_its_place() -> None:
    fig = Figure(figsize=(4, 3), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    _plot(ax, 2)
    ax.set_xlabel("x")
    ax.legend(loc="lower center", bbox_to_anchor=(0.5, 1.02))
    fig.canvas.draw()
    before = ax.get_legend().get_window_extent().bounds
    seat_above_legends(fig)
    assert ax.get_legend().get_window_extent().bounds == pytest.approx(before)


@pytest.mark.parametrize("columns", [4, 6])
def test_columns_inside_the_frame_drop_before_the_plot_is_squeezed(columns: int) -> None:
    fig = Figure(figsize=(3.4, 2.6), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    _plot(ax, 4)
    ov = {"legend": {"show": True, "loc": "axes", "anchor": [0.02, 0.02]},
          "text_fonts": {"legend": {"columns": columns, "by_row": True}}}
    legend = _legend(fig, ax, ov, 4)
    fig.tight_layout()
    fig.canvas.draw()
    box, frame = legend.get_window_extent(), ax.get_window_extent()
    assert box.x1 <= frame.x1 + 1 and frame.width > 0.7 * fig.bbox.width
    assert _read(legend) == ENTRIES[:4]


def test_a_changed_count_reads_row_by_row_in_the_given_order() -> None:
    from quantized.calc.figure_legend_row import reflow

    fig, ax, legend = _build(8, 4, 0.0, "", "", None, 7.0)
    for columns in (2, 3, 5, 8, 1):
        reflow(legend, legend._fontsize, columns)
        fig.canvas.draw()
        assert _read(legend) == ENTRIES


# a dragged imported legend keeps its columns: they must not take it off the page
def test_a_dragged_row_of_columns_stays_on_the_page() -> None:
    fig = Figure(figsize=(6, 3), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    _plot(ax, 4)
    ov = {"legend": {"show": True, "loc": "custom", "anchor": [0.18, 0.1]},
          "text_fonts": {"legend": {"columns": 4, "by_row": True}}}
    legend = _legend(fig, ax, ov, 4)
    fig.tight_layout()
    seat_above_legends(fig)
    fig.canvas.draw()
    box = legend.get_window_extent()
    assert box.x0 >= -1 and box.y0 >= -1 and box.x1 <= fig.bbox.width + 1
    assert ax.get_window_extent().width > 0.7 * fig.bbox.width  # and the plot keeps its width
    assert _read(legend) == ENTRIES[:4]


# a refit must not add a blank title line: the row would not fit a gap it fits at full size
def test_a_refit_never_makes_the_legend_taller_than_its_rows() -> None:
    from quantized.calc.figure_legend_row import reflow

    fig, _ax, legend = _build(4, 4, 0.5, "", "", None, 7.0)
    fig.canvas.draw()
    full = legend.get_window_extent().height
    reflow(legend, legend._fontsize * 0.7, 4)
    fig.canvas.draw()
    assert legend.get_window_extent().height < full
