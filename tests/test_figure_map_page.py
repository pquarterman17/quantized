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
