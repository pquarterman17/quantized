"""An imported Origin heat-map page in the map export (``calc.figure_map_page``,
``/api/export/map-figure`` ``page``); the screen leg reads the same wire fixture
(``frontend/src/lib/mapPageView.test.ts``)."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib
import numpy as np
import pytest
from fastapi.testclient import TestClient

matplotlib.use("Agg")
from matplotlib import pyplot as plt  # noqa: E402

from quantized.app import create_app  # noqa: E402
from quantized.calc.figure_map import render_map_figure  # noqa: E402
from quantized.calc.figure_map_page import apply_page, page_cmap, page_ticks  # noqa: E402

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "map_page_view.json").read_text("utf-8")
)


@pytest.mark.parametrize("case", FIXTURE["ticks"], ids=lambda c: c["name"])
def test_ticks_equal_the_screens(case: dict) -> None:
    got = page_ticks(case["lo"], case["hi"], case["step"])
    if case["ticks"] is None:
        assert got is None
    else:
        np.testing.assert_allclose(got, case["ticks"], atol=1e-12)


def test_palette_interpolates_as_the_screen_does() -> None:
    cm = page_cmap({"palette": FIXTURE["palette"]["colors"]})
    assert cm is not None
    for s in FIXTURE["palette"]["samples"]:
        rgb = np.array(cm(float(s["t"]))[:3]) * 255.0
        np.testing.assert_allclose(rgb, s["rgb"], atol=FIXTURE["palette"]["tolerance"] + 0.5)
    assert page_cmap(None) is None and page_cmap({"palette": ["#000000"]}) is None


def test_the_frame_ticks_and_notes_are_applied_to_the_axes() -> None:
    pg = FIXTURE["page"]
    x, y = np.array(pg["x_axis"], float), np.array(pg["y_axis"], float)
    z = np.arange(16, dtype=float).reshape(4, 4)
    fig, ax = plt.subplots()
    ax.pcolormesh(x, y, z, shading="auto")
    apply_page(
        ax,
        {"frame": pg["frame"], "x_step": 1.0, "y_step": 1.0, "notes": pg["notes"]},
        x=x, y=y, z=z, cmap="viridis", clim=(0.0, 15.0), font_size=10.0,
    )  # fmt: skip
    assert ax.get_xlim() == (0.5, 4.5)
    assert ax.get_ylim() == (4.5, 0.5)  # y reversed: 1 at the top
    np.testing.assert_allclose(ax.get_xticks(), pg["x_ticks"])
    np.testing.assert_allclose(ax.get_yticks(), pg["y_ticks"])
    (note,) = ax.texts
    assert note.get_position() == (1.2, 1.2) and note.get_ha() == "left" and note.get_va() == "top"
    assert note.get_color() == "#ffffff"  # cell (1, 1) is the darkest viridis end
    plt.close(fig)


def _grid() -> tuple[list[float], list[float], list[list[float]]]:
    ax = [1.0, 2.0, 3.0, 4.0]
    return ax, ax, [[float(i + j) for i in range(4)] for j in range(4)]


@pytest.mark.parametrize("fmt", ["png", "pdf", "svg"])
def test_render_with_a_page_returns_a_figure(fmt: str) -> None:
    x, y, z = _grid()
    page = {
        "frame": [0.5, 4.5, 4.5, 0.5], "x_step": 1.0, "y_step": 1.0,
        "palette": ["#f7fbff", "#08306b"], "notes": [{"x": 1.2, "y": 1.2, "text": "0.97"}],
    }  # fmt: skip
    out = render_map_figure(x, y, z, kind="heatmap", fmt=fmt, page=page, z_limits=[0.0, 6.0])
    assert len(out) > 1000


def test_the_route_takes_a_page_and_refuses_a_malformed_one() -> None:
    x, y, z = _grid()
    body = {"x_axis": x, "y_axis": y, "z_grid": z, "kind": "heatmap", "fmt": "png"}
    client = TestClient(create_app())
    ok = client.post(
        "/api/export/map-figure",
        json={**body, "page": {"frame": [0.5, 4.5, 4.5, 0.5], "palette": ["#000000", "#ffffff"]}},
    )
    assert ok.status_code == 200 and ok.content[:4] == b"\x89PNG"
    for bad in ({"frame": [1, 2, 3]}, {"palette": ["red", "blue"]}, {"x_step": -1}):
        assert client.post("/api/export/map-figure", json={**body, "page": bad}).status_code == 422


# -- the tools on a framed page, forward and reversed (the screen leg: mapPageTools.test.ts) ----

_AXIS = np.array([1.0, 2.0, 3.0])
_Z = np.array([[10.0 * j + i for i in range(3)] for j in range(3)])
_FRAMES = {"forward": [0.5, 3.5, 0.5, 3.5], "reversed": [0.5, 3.5, 3.5, 0.5]}


def _framed(frame: list[float], **page: object):  # type: ignore[no-untyped-def]
    fig, ax = plt.subplots()
    mesh = ax.pcolormesh(_AXIS, _AXIS, _Z, shading="auto")
    ax.set_xlim(_AXIS[0], _AXIS[-1])
    ax.set_ylim(_AXIS[0], _AXIS[-1])
    apply_page(
        ax, {"frame": frame, "x_step": 1.0, "y_step": 1.0, **page},
        x=_AXIS, y=_AXIS, z=_Z, cmap="viridis", clim=(0.0, 22.0), font_size=10.0,
    )  # fmt: skip
    return fig, ax, mesh


@pytest.mark.parametrize("frame", _FRAMES.values(), ids=_FRAMES.keys())
def test_slices_labels_and_polygon_sit_on_the_data_whatever_the_frames_direction(frame) -> None:  # type: ignore[no-untyped-def]
    from quantized.calc.figure_map import _draw_marks
    from quantized.calc.figure_map_polygon import draw_polygon

    fig, ax, _ = _framed(frame)
    lim = (ax.get_xlim(), ax.get_ylim())
    _draw_marks(ax, [[0.5, 2.0, 3.5, 2.0]], [{"x": 2.0, "y": 1.0, "text": "lab"}], 10.0)
    draw_polygon(ax, [[1.5, 1.5], [3.5, 1.5], [3.5, 3.5]])
    assert (ax.get_xlim(), ax.get_ylim()) == lim  # a mark never moves the frame, reversed or not
    line = [ln for ln in ax.lines if list(ln.get_ydata()) == [2.0, 2.0]]
    assert line and list(line[0].get_xdata()) == [
        0.5,
        3.5,
    ]  # the slice runs the frame's width at its row
    assert [t.get_position() for t in ax.texts if t.get_text() == "lab"] == [(2.0, 1.0)]
    plt.close(fig)


@pytest.mark.parametrize("frame", _FRAMES.values(), ids=_FRAMES.keys())
def test_cell_labels_sit_on_their_own_cells_with_their_own_values(frame) -> None:  # type: ignore[no-untyped-def]
    from quantized.calc.figure_cell_labels import draw_cell_labels

    fig, ax, mesh = _framed(frame)
    native = {"x_axis": _AXIS.tolist(), "y_axis": _AXIS.tolist(), "values": _Z.tolist()}
    for spec in (
        {"format": "general", "precision": 3, "native": native, "outer": True},
        {"format": "general", "precision": 3},  # the displayed grid
    ):
        before = len(ax.texts)
        draw_cell_labels(
            fig, ax, mesh, "heatmap", _AXIS, _AXIS, _Z, spec, font_size=6.0, log10=False
        )
        new = ax.texts[before:]
        assert len(new) == 9
        for t in new:
            v = int(float(t.get_text()))
            assert t.get_position() == pytest.approx((_AXIS[v % 10], _AXIS[v // 10]))
    plt.close(fig)


@pytest.mark.parametrize("frame", _FRAMES.values(), ids=_FRAMES.keys())
def test_the_scale_bar_is_as_long_as_its_label_in_the_x_the_frame_shows(frame) -> None:  # type: ignore[no-untyped-def]
    from quantized.calc.figure_map_scalebar import draw_scale_bar

    fig, ax, _ = _framed(frame)
    draw_scale_bar(
        ax, {"length": 1.0, "corner": "br", "color": "#ffffff", "unit": "mm"}, font_size=8.0
    )
    fig.canvas.draw()
    (bar,) = [a for a in ax.artists if a.get_gid() == "map-scalebar"]
    xs = bar._bar.get_xdata()  # display pixels
    box = ax.get_window_extent()
    assert abs(xs[1] - xs[0]) == pytest.approx(
        box.width / 3.0, rel=0.02
    )  # 1 unit of a 3-unit frame
    plt.close(fig)


@pytest.mark.parametrize("frame", _FRAMES.values(), ids=_FRAMES.keys())
def test_contour_lines_run_where_the_values_are(frame) -> None:  # type: ignore[no-untyped-def]
    z = np.add.outer(_AXIS, _AXIS)  # z = x + y
    fig, ax = plt.subplots()
    ax.pcolormesh(_AXIS, _AXIS, z, shading="auto")
    apply_page(
        ax, {"frame": frame, "contour_levels": [3.5]},
        x=_AXIS, y=_AXIS, z=z, cmap="viridis", clim=(2.0, 6.0), font_size=10.0,
    )  # fmt: skip
    (cs,) = ax.collections[-1:]
    pts = np.vstack([p.vertices for p in cs.get_paths()])
    assert np.allclose(pts.sum(axis=1), 3.5)  # every vertex is on x + y = 3.5, in data coordinates
    assert ax.get_ylim() == (frame[2], frame[3])
    plt.close(fig)


@pytest.mark.parametrize(
    ("levels", "cells", "bands"),
    [
        ([-4.0, 3.3306690738754696e-16, 4.0], [0.0, 3.3306690738754696e-16], [0, 1]),
        ([-4.0, 0.0, 4.0], [0.0], [1]),
        ([-8.0, -7.333333333333333, 0.1, 8.0], [-7.333333333333333, 0.1, 8.0], [1, 2, 2]),
        ([0.0, 1.0, 50.0, 100.0], [0.0, 0.5, 1.0, 50.0, 99.0, 100.0], [0, 0, 1, 2, 2, 2]),
    ],
)
def test_a_banded_export_compares_each_value_with_the_stored_levels(
    levels: list[float], cells: list[float], bands: list[int]
) -> None:
    from matplotlib.figure import Figure

    from quantized.calc.figure_map_page import band_mesh

    colours = ["#ff0000", "#00ff00", "#0000ff"][: len(levels) - 1]
    ax = Figure().subplots()
    mesh = ax.pcolormesh(np.array([cells]))
    band_mesh(mesh, {"palette": colours, "band_levels": levels}, (levels[0], levels[-1]))
    drawn = [tuple(round(float(v)) for v in c[:3]) for c in mesh.to_rgba(np.array(cells))]
    assert drawn == [tuple(int(i == k) for i in range(3)) for k in bands]
    assert mesh.qz_band  # type: ignore[attr-defined]


def test_banded_levels_keep_their_places_over_a_colour_range_the_user_changed() -> None:
    from matplotlib.figure import Figure

    from quantized.calc.figure_map_page import band_mesh

    ax = Figure().subplots()
    mesh = ax.pcolormesh(np.array([[1.0, 3.0]]))
    band_mesh(mesh, {"palette": ["#ff0000", "#00ff00"], "band_levels": [0.0, 1.0, 4.0]}, (0, 8))
    assert list(mesh.norm.boundaries) == [0.0, 2.0, 8.0]  # type: ignore[attr-defined]


@pytest.mark.parametrize("levels", [[0.0, 1.0], [0.0, 0.5, 0.5, 1.0], [0.0, 0.5, 0.4, 1.0]])
def test_band_levels_that_do_not_fit_the_palette_are_refused(levels: list[float]) -> None:
    from quantized.calc.figure_map_page import page_cmap

    with pytest.raises(ValueError, match="band_levels"):
        page_cmap({"palette": ["#ff0000", "#00ff00", "#0000ff"], "band_levels": levels})


def test_a_banded_bar_of_many_colours_is_ticked_at_round_values() -> None:
    from matplotlib.figure import Figure

    from quantized.calc.figure_map_contour import band_bar_kwargs, style_band_bar
    from quantized.calc.figure_map_page import band_mesh

    colours = [f"#{i:02x}{i:02x}ff" for i in range(256)]
    page = {"palette": colours, "band_levels": [i / 256 for i in range(257)]}
    fig = Figure()
    ax = fig.subplots()
    mesh = ax.pcolormesh(np.array([[0.0, 1.0]]))
    band_mesh(mesh, page, (0.0, 1.0))
    bar = fig.colorbar(mesh, ax=ax, **band_bar_kwargs(mesh))
    style_band_bar(bar, None)
    fig.canvas.draw()
    labels = [t.get_text() for t in bar.ax.get_yticklabels()]
    assert labels == ["0", "0.2", "0.4", "0.6", "0.8", "1"]
    assert not len(bar.ax.yaxis.get_minorticklocs())
