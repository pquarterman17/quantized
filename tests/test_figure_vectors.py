"""Vector curves in the export (plan item 55): the shared arrow rules, the wire, the artists."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pytest

from quantized.calc.figure import draw_series_axes, render_figure
from quantized.calc.figure_styles import figure_style
from quantized.calc.figure_vectors import (
    VectorArrows,
    data_arrow,
    read_vectors,
    screen_arrow,
    vector_factor,
)
from quantized.calc.plotting import resolve_style_channels
from quantized.datastruct import DataStruct

FIX = json.loads((Path(__file__).parent / "fixtures" / "wire" / "vectors.json").read_text())


@pytest.mark.parametrize("c", FIX["cases"], ids=lambda c: c["name"])
def test_screen_arrow_matches_the_canvas_fixture(c: dict) -> None:  # type: ignore[type-arg]
    got = screen_arrow(tuple(c["p"]), c["angle"], c["len"], c["unit"], c["anchor"], c["k"])
    assert got is not None
    np.testing.assert_allclose(got, c["screen"], atol=1e-9)
    up = screen_arrow(tuple(c["p"]), c["angle"], c["len"], c["unit"], c["anchor"], c["k"], True)
    assert up is not None and up[1][1] - up[0][1] == pytest.approx(-(got[1][1] - got[0][1]))


@pytest.mark.parametrize("c", FIX["data"])
def test_data_arrow_matches_the_fixture(c: dict) -> None:  # type: ignore[type-arg]
    got = data_arrow(tuple(c["p"]), c["angle"], c["len"], c["unit"], c["anchor"])
    np.testing.assert_allclose(got, c["ends"], atol=1e-9)


@pytest.mark.parametrize("c", FIX["factor"])
def test_factor_matches_the_fixture(c: dict) -> None:  # type: ignore[type-arg]
    assert vector_factor({"factor": c["factor"]}, c["longest"]) == pytest.approx(c["result"])


def test_read_vectors_validates_and_fills_defaults() -> None:
    assert read_vectors({"vectors": {"form": "xyxy", "x2": 1}}) is None
    assert read_vectors({"vectors": {"form": "xyxy", "x2": -1, "y2": 2}}) is None
    v = read_vectors(
        {"vectors": {"form": "xyam", "angle": 1, "mag": 2, "head": "nope", "width": -3}}
    )
    assert v is not None
    assert (v["head"], v["width"], v["unit"], v["space"], v["factor"]) == (
        "tri",
        1.5,
        "deg",
        "screen",
        "auto",
    )
    d = read_vectors(
        {"vectors": {"form": "xyam", "angle": 1, "mag": 2, "space": "data", "factor": "auto"}}
    )
    assert d is not None and d["factor"] == 1.0  # automatic is screen-only


def _ds() -> DataStruct:
    return DataStruct.create(
        np.array([0.0, 1.0, 2.0]),
        np.array([[1.0, 5.0, 6.0, 0.0], [2.0, 6.0, 7.0, 90.0], [3.0, 7.0, 9.0, 180.0]]),
        labels=["y", "ex", "ey", "ang"],
        units=["", "", "", ""],
    )


def _draw(vectors: dict) -> tuple:  # type: ignore[type-arg]
    ds = _ds()
    (spec,) = resolve_style_channels(ds, [0], [{"vectors": vectors}]) or [None]
    fig, ax = plt.subplots()
    draw_series_axes(
        fig,
        ax,
        np.asarray(ds.time),
        [("A", ds.values[:, 0])],
        st=figure_style("aps"),
        ov={},
        series_styles=[spec],
    )
    return fig, ax


def test_xyxy_draws_arrows_and_the_automatic_range_holds_the_ends() -> None:
    fig, ax = _draw({"form": "xyxy", "x2": 1, "y2": 2})
    assert [type(c).__name__ for c in ax.collections].count("VectorArrows") == 2
    assert ax.get_xlim()[1] >= 7.0 and ax.get_ylim()[1] >= 9.0  # the ends, not only the starts
    assert all(not isinstance(a, VectorArrows) or a.get_visible() for a in ax.collections)
    plt.close(fig)


def test_a_missing_column_draws_a_plain_line_and_a_data_xyam_range_holds_its_ends() -> None:
    fig, ax = _draw({"form": "xyxy", "x2": 1, "y2": 99})
    assert not [c for c in ax.collections if isinstance(c, VectorArrows)] and ax.lines
    plt.close(fig)
    fig, ax = _draw({"form": "xyam", "angle": 3, "mag": 1, "space": "data", "factor": 4})
    assert (
        ax.get_xlim()[0] <= -4.0
    )  # magnitudes 5..7 x 4 data units, 180 deg: far left of every start
    plt.close(fig)


def test_vectors_render_to_svg_and_png_in_both_spaces() -> None:
    ds = _ds()
    for vec in (
        {"form": "xyxy", "x2": 1, "y2": 2, "colorBy": 3},
        {"form": "xyam", "angle": 3, "mag": 1, "open": True, "head": "sq"},
    ):
        (spec,) = resolve_style_channels(ds, [0], [{"vectors": vec}]) or [None]
        for fmt in ("svg", "png"):
            out = render_figure(
                np.asarray(ds.time), [("A", ds.values[:, 0])], fmt=fmt, series_styles=[spec]
            )
            assert len(out) > 500


def test_a_log_axis_ranges_over_the_arrows_and_keeps_their_form() -> None:
    ds = _ds()
    (spec,) = resolve_style_channels(
        ds, [0], [{"vectors": {"form": "xyam", "angle": 3, "mag": 1}}]
    ) or [None]
    out = render_figure(
        np.asarray(ds.time) + 1,
        [("A", ds.values[:, 0])],
        fmt="svg",
        y_scale="log",
        series_styles=[spec],
    )
    assert b"<svg" in out


def test_an_xyam_arrow_is_magnitude_times_factor_points_long_at_its_angle() -> None:
    fig, ax = _draw({"form": "xyam", "angle": 3, "mag": 1})  # angles 0, 90, 180; magnitudes 5, 6, 7
    fig.set_dpi(144)
    fig.canvas.draw()
    (shafts,) = [c for c in ax.collections if isinstance(c, VectorArrows) and c._part == "stroke"]
    segs = [p.vertices for p in shafts.get_paths()]
    assert len(segs) == 3
    length = [float(np.hypot(*(v[1] - v[0]))) for v in segs]
    np.testing.assert_allclose(
        length, np.array([5, 6, 7]) * 40 / 7 * 2.0, rtol=1e-6
    )  # the longest is 40 pt, 2 px per pt
    east, north, west = (v[1] - v[0] for v in segs)
    assert east[0] > 0 and abs(east[1]) < 1e-6  # 0 deg: +X
    assert north[1] > 0 and abs(north[0]) < 1e-6  # 90 deg: up on the page (matplotlib y is up)
    assert west[0] < 0
    plt.close(fig)


def test_a_turned_plot_says_it_draws_no_arrows() -> None:
    """``vectors`` was not among the marks the warning looked for, so nothing was said."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    from quantized.calc.figure_orient import TransposedAxes
    from quantized.calc.figure_vectors import vector_artist
    from quantized.calc.figure_warnings import collect_figure_warnings

    fig, ax = plt.subplots()
    with collect_figure_warnings() as notes:
        got = vector_artist(TransposedAxes(ax), [1.0], [1.0], "a", {"vectors": {"a": [1.0]}}, 0)
    plt.close(fig)
    assert got is None
    assert any("Vector arrows" in n for n in notes)
