"""A 2-D map's look (palette extras, colour bar) -- screen == export, the BACKEND half.

``frontend/src/components/Stage/mapLookFixture.test.ts`` pins, per case, the exact
``/api/export/map-figure`` body MapStage sends beside what the canvas paints for the first row of
the grid (RGBA; alpha 0 = no colour) and the colour bar it draws. The rendered figure must agree.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_map import render_map_figure

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "map_look.json").read_text(encoding="utf-8")
)["cases"]


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/map-figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_heatmap_has_the_colours_the_canvas_paints(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    if not case["exact"]:
        pytest.skip("the ramp is a matplotlib name (the canvas samples a short table of it)")
    if case["contour"] and case["contour"]["kind"] in ("filled", "filledLines", "lines"):
        pytest.skip("no heat map is drawn: the contour test reads the bands and lines")
    fig = _figure(monkeypatch, case["request"])
    mesh = fig.axes[0].collections[0]
    rgba = np.rint(np.asarray(mesh.to_rgba(mesh.get_array())) * 255)
    first = rgba.reshape(2, -1, 4)[0]  # the first data row
    for got, want in zip(first, case["rgba"], strict=True):
        if want[3] == 0:
            assert got[3] == 0
        else:
            assert np.abs(got[:3] - np.array(want[:3])).max() <= 2, (got, want)


@pytest.mark.parametrize(
    "case", [c for c in CASES if c["bar"] is not None], ids=lambda c: c["name"]
)
def test_the_colour_bar_is_where_and_as_the_canvas_draws_it(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig = _figure(monkeypatch, case["request"])
    bar = case["bar"]
    if not bar["show"]:
        assert len(fig.axes) == 1, "a hidden colour bar must not be drawn in the export"
        return
    ax, cax = fig.axes[0], fig.axes[1]
    fig.canvas.draw()
    a, c = ax.get_position(), cax.get_position()
    side = bar["side"]
    assert {
        "right": c.x0 >= a.x1,
        "left": c.x1 <= a.x0,
        "top": c.y0 >= a.y1,
        "bottom": c.y1 <= a.y0,
    }[side]
    horizontal = side in ("top", "bottom")
    assert (cax.get_xlabel() if horizontal else cax.get_ylabel()) == bar["title"]
    if "labels" in bar:
        labels = cax.get_xticklabels() if horizontal else cax.get_yticklabels()
        texts = [t.get_text() for t in labels]
        assert [t.replace("−", "-") for t in texts] == bar["labels"]


def test_no_look_renders_as_before() -> None:
    kw: dict[str, Any] = {"kind": "heatmap", "fmt": "png", "dpi": 60, "style": "default"}
    z = [[1.0, 2.0], [3.0, 4.0]]
    plain = render_map_figure([0, 1], [0, 1], z, **kw)
    assert render_map_figure([0, 1], [0, 1], z, look=None, **kw) == plain
    assert render_map_figure([0, 1], [0, 1], z, look={}, **kw) == plain


def test_a_look_bar_is_refused_when_malformed() -> None:
    body = {**CASES[0]["request"], "look": {"bar": {"side": "diagonal"}}}
    assert client.post("/api/export/map-figure", json=body).status_code == 422
    body = {**CASES[0]["request"], "look": {"under": "red"}}
    assert client.post("/api/export/map-figure", json=body).status_code == 422


@pytest.mark.parametrize(
    "case", [c for c in CASES if c["contour"] is not None], ids=lambda c: c["name"]
)
def test_the_contours_have_the_levels_colours_and_widths_the_canvas_draws(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig = _figure(monkeypatch, case["request"])
    ax = fig.axes[0]
    want = case["contour"]
    if want["bands"] is not None:
        faces = np.rint(np.asarray(ax.collections[0].get_facecolor()) * 255)
        assert len(faces) == len(want["bands"]) == len(want["fill"]) - 1
        for got, rgb in zip(faces, want["bands"], strict=True):
            if rgb is None:
                assert got[3] == 0
            else:
                assert np.abs(got[:3] - np.array(rgb)).max() <= 2, (got, rgb)
    if want["lineColours"] is not None:
        lines = ax.collections[-1]
        assert np.allclose(lines.get_linewidth(), want["widths"])
        assert lines.get_alpha() == pytest.approx(want["alpha"])
        # a dash is absolute points, by the width of the line's tier
        for style, dash in zip(lines.get_linestyle(), want["dashes"], strict=True):
            if dash is None:
                assert style[1] is None
            else:
                assert np.allclose(style[1], dash), (style, dash)
        edges = np.rint(np.asarray(lines.get_edgecolor()) * 255)
        for got, rgb in zip(edges, want["lineColours"], strict=True):
            if isinstance(rgb, list):
                assert np.abs(got[:3] - np.array(rgb)).max() <= 2, (got, rgb)
            elif isinstance(rgb, str):
                assert tuple(got[:3]) == tuple(int(rgb[i : i + 2], 16) for i in (1, 3, 5))
    if want["barTickText"] is not None:
        cax = fig.axes[1]
        fig.canvas.draw()
        assert [t.get_text() for t in cax.get_yticklabels()] == want["barTickText"]
        span = case["request"].get("z_limits") or [want["fill"][0], want["fill"][-1]]
        assert sorted(cax.get_ylim()) == pytest.approx(sorted(span))
    if want["labels"]:
        shown = {t.get_text() for t in ax.texts}
        assert shown and shown <= set(want["labels"])
    else:
        assert not ax.texts


def test_contour_levels_must_be_increasing_and_match_their_tiers() -> None:
    for contour in (
        {"kind": "lines", "levels": [3, 1], "tiers": [1, 1]},
        {"kind": "lines", "levels": [1, 3], "tiers": [1]},
        {"kind": "bad", "levels": [1, 3], "tiers": [1, 1]},
    ):
        body = {**CASES[0]["request"], "look": {"contour": contour}}
        assert client.post("/api/export/map-figure", json=body).status_code == 422


def test_a_3d_view_takes_the_looks_own_stops() -> None:
    x, y = [0.0, 1.0, 2.0], [0.0, 1.0, 2.0]
    z = [[1.0, 2.0, 3.0], [2.0, 3.0, 4.0], [3.0, 4.0, 5.0]]
    stops = [{"at": 0, "color": "#ff0000"}, {"at": 1, "color": "#0000ff"}]
    for kind in ("surface", "waterfall", "scatter3d"):
        body = {"x_axis": x, "y_axis": y, "z_grid": z, "kind": kind, "fmt": "png", "dpi": 40}
        plain = client.post("/api/export/map-figure", json=body)
        own = client.post("/api/export/map-figure", json={**body, "look": {"stops": stops}})
        assert plain.status_code == own.status_code == 200
        assert own.content != plain.content, kind
    bars = {"x_axis": x, "y_axis": y, "z_grid": z, "kind": "bars3d", "fmt": "png", "dpi": 40}
    res = client.post("/api/export/map-figure", json={**bars, "look": {"stops": stops}})
    assert res.status_code == 200


def test_the_looks_registered_colormaps_are_bounded() -> None:
    from matplotlib import colormaps

    from quantized.calc import figure_map_look as fm

    for i in range(fm._MAX_REGISTERED + 5):
        stops = [{"at": 0, "color": "#000000"}, {"at": 1, "color": f"#{i:06x}"}]
        fm.look_cmap_name("viridis", {"stops": stops})
    assert len(fm._REGISTERED) == fm._MAX_REGISTERED
    assert all(n in colormaps for n in fm._REGISTERED)
