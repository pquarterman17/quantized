"""A legend Origin draws above its frame stays there (decode, wire, export)."""

from __future__ import annotations

from typing import Any

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.calc.figure_legend_above import above_columns, row_major
from quantized.calc.figure_overrides import legend_kwargs
from quantized.io.origin_project.legend_place import (
    above_at,
    columns_of,
    note_legend_place,
)

FRAME = (100.0, 200.0, 900.0, 800.0)


def test_columns_are_the_entries_of_one_line() -> None:
    assert columns_of([r"\l(1) a \l(2) b" "\r\n" r"\l(3) c"]) == 2
    assert columns_of([r"\l(1) a", r"\l(2) b"]) == 1
    assert columns_of([]) == 1


def test_above_is_told_by_the_box_centre_and_aligns_on_the_frame() -> None:
    assert above_at((100, 100, 300, 180), FRAME) == 0.0
    assert above_at((700, 100, 900, 180), FRAME) == 1.0
    assert above_at((400, 100, 600, 180), FRAME) == 0.5
    assert above_at((50, 100, 950, 180), FRAME) == 0.5  # wider than the frame
    assert above_at((400, 150, 600, 300), FRAME) is None  # centre inside
    assert above_at((400, 100, 600, 180), FRAME, [(0, 0, 1000, 190)]) is None  # in another panel


def test_opj_layers_get_the_fields_and_lose_the_private_box() -> None:
    fig: dict[str, Any] = {
        "frame": dict(zip(("left", "top", "right", "bottom"), FRAME, strict=True)),
        "legend_pos": {"x": 1, "y": 2},
        "_legend_raw": [r"\l(1) a \l(2) b"],
        "_legend_box": (400, 100, 600, 180),
    }
    note_legend_place([fig])
    assert (fig["legend_above"], fig["legend_columns"]) == (0.5, 2)
    assert "_legend_box" not in fig


def test_rows_read_as_origin_reads_them() -> None:
    # matplotlib fills column by column: 5 rows in 3 columns are (0 3)(1 4)(2)
    assert row_major([0, 1, 2, 3, 4], 3) == [0, 3, 1, 4, 2]


def test_only_a_negative_second_number_means_above() -> None:
    assert above_columns({"loc": "axes", "anchor": [1, -4]}) == 4
    assert above_columns({"loc": "axes", "anchor": [0.2, 0.0]}) == 0
    assert above_columns({"loc": "upper right"}) == 0


@pytest.mark.parametrize("columns", [1, 3])
def test_the_exported_legend_stands_over_the_axes(columns: int) -> None:
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    from quantized.calc.figure_legend_order import draw_legend
    from quantized.calc.figure_legend_outside import fit_outside_legends
    from quantized.calc.figure_styles import figure_style

    fig = Figure(figsize=(6, 4))
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    for name in ("a", "b", "c"):
        ax.plot([0, 1], [0, 1], label=name)
    spec = {"show": True, "loc": "axes", "anchor": [1.0, -columns]}
    kw = legend_kwargs(fig, ax, figure_style("aps"), spec, n_series=3)
    assert kw is not None
    draw_legend(ax, {"legend": spec}, kw)
    fig.tight_layout()
    fit_outside_legends(fig)
    fig.canvas.draw()
    box, frame = ax.get_legend().get_window_extent(), ax.get_window_extent()
    assert box.y0 >= frame.y1
    assert box.x1 == pytest.approx(frame.x1, abs=1.0)
    assert ax.get_legend()._ncols == columns


def test_a_row_of_columns_inside_the_frame_never_runs_past_it() -> None:
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    from quantized.calc.figure_legend_order import draw_legend
    from quantized.calc.figure_styles import figure_style

    fig = Figure(figsize=(4.5, 3))
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    for name in ("Nuclear profile", "Magnetization parallel", "Magnetization across"):
        ax.plot([0, 1], [0, 1], label=name)
    spec = {"show": True, "loc": "axes", "anchor": [0.1, 0.9], "columns": 3}
    kw = legend_kwargs(fig, ax, figure_style("aps"), spec, n_series=3)
    assert kw is not None
    drawn = draw_legend(ax, {"legend": spec}, kw)
    assert drawn._ncols == 3
    assert drawn.get_window_extent().x1 <= ax.get_window_extent().x1 + 1


@pytest.mark.realdata
def test_realdata_pnr_graph27_legend_is_one_row_above_its_panel() -> None:
    path = origin_corpus_dir() / "PNR.opj"
    if not has_project(path):
        pytest.skip("PNR.opj not present")
    from quantized.io.origin_project.figures import extract_figures

    figs = [f for f in extract_figures(path.read_bytes()) if f["name"] == "Graph27"]
    placed = {f["layer"]: (f.get("legend_above"), f.get("legend_columns")) for f in figs}
    assert placed[4] == (0.5, 4)
    assert all(above is None for layer, (above, _) in placed.items() if layer != 4)


def test_a_legend_above_the_frame_clears_a_top_axis() -> None:
    matplotlib = pytest.importorskip("matplotlib")
    matplotlib.use("Agg")
    from matplotlib import pyplot as plt

    from quantized.calc.figure_legend_above import lift_above_legends

    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    ax.plot([0, 1], [0, 1], label="a")
    top = ax.twiny()
    top.set_xlabel("turned right axis")
    ax.legend(loc="lower right", bbox_to_anchor=(1, 1.02), borderaxespad=0.0)
    lift_above_legends(fig)
    fig.draw_without_rendering()
    box = ax.get_legend().get_window_extent()
    texts = [*top.xaxis.get_ticklabels(which="both"), top.xaxis.label]
    assert not any(t.get_text() and t.get_window_extent().overlaps(box) for t in texts)
    plt.close(fig)
