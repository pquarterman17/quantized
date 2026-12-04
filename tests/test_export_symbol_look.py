"""What a closed symbol shows inside, and the jitter (item 55, C16 and C26): the BACKEND half.

``frontend/src/lib/symbolLooksFixture.test.ts`` records the jitter number of the first rows and the
request the app sends in ``symbol_looks.json``. Here the Python twin gives the same numbers and the
exported figure draws the layers.
"""

from __future__ import annotations

import json
from pathlib import Path as FsPath
from typing import Any

import matplotlib.colors
import matplotlib.figure
import matplotlib.lines
import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_symbol_look import jitter_unit, valid_interior, valid_jitter

client = TestClient(app)
DOC = json.loads(
    (FsPath(__file__).parent / "fixtures" / "wire" / "symbol_looks.json").read_text("utf-8")
)


def test_the_jitter_of_a_row_is_the_canvas_number() -> None:
    rows = DOC["jitter"]["rows"]
    got_x = [round(jitter_unit(i, 1), 9) for i in rows]
    got_y = [round(jitter_unit(i, 2), 9) for i in rows]
    assert got_x == pytest.approx(DOC["jitter"]["x"], abs=1e-9)
    assert got_y == pytest.approx(DOC["jitter"]["y"], abs=1e-9)
    assert all(0 <= v < 1 for v in got_x + got_y)


def test_the_accepted_values_are_the_canvas_ones() -> None:
    assert all(valid_interior(v) for v in DOC["insides"])
    for bad in ("", "solid", "half", "Plus", 1, None, ["plus"]):
        assert not valid_interior(bad)
    assert (
        valid_jitter(0.25) and valid_jitter(0) and not valid_jitter(0.26) and not valid_jitter(-1)
    )
    assert not valid_jitter(True) and not valid_jitter("0.1")


def _figure(monkeypatch: pytest.MonkeyPatch, style: dict[str, Any], rows: int = 3) -> Any:
    kept: list[Any] = []
    real_save = matplotlib.figure.Figure.savefig

    def save(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real_save(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", save)
    body = {
        "dataset": {
            "time": list(range(rows)),
            "values": [[1.0 + i, 5.0 - i] for i in range(rows)],
            "labels": ["S", "T"],
            "units": ["", ""],
            "metadata": {},
        },
        "y_keys": [0, 1],
        "fmt": "png",
        "dpi": 80,
        "series_styles": [style, {}],
    }
    assert client.post("/api/export/figure", json=body).status_code == 200
    monkeypatch.undo()
    return kept[-1]


def _layers(fig: Any) -> list[Any]:
    return [
        ln
        for ln in fig.axes[0].get_lines()
        if ln.get_label() == "_nolegend_" and ln.get_marker() != "None"
    ]


BASE = {"marker": True, "marker_size": 10, "marker_shape": "square", "color": "#112233"}


def test_an_untouched_symbol_gets_no_layers(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _layers(_figure(monkeypatch, BASE)) == []
    for bad in ({"marker_interior": "bogus"}, {"jitter_x": 0.9}, {"marker_interior": "solid"}):
        assert _layers(_figure(monkeypatch, {**BASE, **bad})) == []


def _hex(c: Any) -> str:
    return matplotlib.colors.to_hex(c, keep_alpha=False)


def test_a_half_is_the_fill_colour_with_the_edge_colour_over_the_other_side(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    style = {
        **BASE,
        "marker_interior": "halfleft",
        "marker_edge": "#000000",
        "marker_face": "#ffaa00",
    }
    fig = _figure(monkeypatch, style)
    body, over, outline = _layers(fig)
    assert _hex(body.get_markerfacecolor()) == "#ffaa00"
    assert _hex(over.get_markerfacecolor()) == "#000000"
    assert (
        _hex(outline.get_markeredgecolor()) == "#000000" and outline.get_markerfacecolor()[3] == 0
    )
    # the edge colour covers the RIGHT half (the canvas: the fill colour is the named, left half)
    verts = over.get_marker().vertices[:-1]
    assert verts[:, 0].min() >= -1e-9 and verts[:, 0].max() > 0.4
    for half, axis, sign in (("halfright", 0, -1), ("halftop", 1, -1), ("halfbottom", 1, 1)):
        v = (
            _layers(_figure(monkeypatch, {**style, "marker_interior": half}))[1]
            .get_marker()
            .vertices[:-1]
        )
        assert (v[:, axis].max() <= 1e-9) if sign < 0 else (v[:, axis].min() >= -1e-9), half
    # the original line keeps its markers (the gap reads them) but draws none
    original = [ln for ln in fig.axes[0].get_lines() if ln.get_label() == "S"][0]
    assert original.get_markerfacecolor()[3] == 0 and original.get_markeredgecolor()[3] == 0


def test_a_plus_cross_line_and_dot_are_drawn_over_the_body(monkeypatch: pytest.MonkeyPatch) -> None:
    for inside, roles in (("plus", 3), ("cross", 3), ("hline", 3), ("vline", 3), ("dot", 3)):
        layers = _layers(
            _figure(monkeypatch, {**BASE, "marker_interior": inside, "marker_edge": "#000000"})
        )
        assert len(layers) == roles, inside
    plus = _layers(_figure(monkeypatch, {**BASE, "marker_interior": "plus"}))[1]
    v = plus.get_marker().vertices
    ends = {(round(x, 6) + 0.0, round(y, 6) + 0.0) for x, y in v[:4]}  # the chords of the square
    assert ends == {(-0.5, 0.0), (0.5, 0.0), (0.0, -0.5), (0.0, 0.5)}
    # an open symbol: no body
    hollow = _layers(
        _figure(monkeypatch, {**BASE, "marker_interior": "plus", "marker_fill": "hollow"})
    )
    assert len(hollow) == 2
    # all layers are in one scale: the same marker size, anchored to the outline's reach
    sizes = {
        round(ln.get_markersize(), 6)
        for ln in _layers(_figure(monkeypatch, {**BASE, "marker_interior": "cross"}))
    }
    assert len(sizes) == 1 and sizes.pop() == pytest.approx(10.0)


def test_a_diamond_keeps_its_size(monkeypatch: pytest.MonkeyPatch) -> None:
    layers = _layers(
        _figure(monkeypatch, {**BASE, "marker_shape": "diamond", "marker_interior": "plus"})
    )
    assert {round(ln.get_markersize(), 5) for ln in layers} == {
        round(10 * np.sqrt(2), 5)
    }  # 2 x reach 0.7071 x 10 pt


def test_the_edge_width_and_an_open_shape(monkeypatch: pytest.MonkeyPatch) -> None:
    layers = _layers(
        _figure(monkeypatch, {**BASE, "marker_interior": "plus", "marker_edge_width": 3})
    )
    assert layers[-1].get_markeredgewidth() == 3
    plus_shape = {**BASE, "marker_shape": "plus", "jitter_x": 0.05}
    only = _layers(_figure(monkeypatch, plus_shape))
    assert len(only) == 1  # an open glyph: its strokes, jittered; no inside is drawn for it
    assert (
        _layers(_figure(monkeypatch, {**plus_shape, "jitter_x": 0, "marker_interior": "dot"})) == []
    )


def test_jitter_moves_each_row_by_its_number_of_the_final_axes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fig = _figure(monkeypatch, {**BASE, "jitter_x": 0.1, "jitter_y": 0.05}, rows=6)
    ax = fig.axes[0]
    fig.canvas.draw()
    body = _layers(fig)[0]
    xs = np.array([0, 1, 2, 3, 4, 5.0])
    ys = np.array([1.0 + i for i in range(6)])
    shown = ax.transData.transform(np.column_stack(body.get_data()))
    base = ax.transData.transform(np.column_stack([xs, ys]))
    box = ax.bbox
    want_dx = np.array([(2 * jitter_unit(i, 1) - 1) * 0.1 * box.width for i in range(6)])
    want_dy = np.array([-(2 * jitter_unit(i, 2) - 1) * 0.05 * box.height for i in range(6)])
    np.testing.assert_allclose(shown[:, 0] - base[:, 0], want_dx, atol=1e-6)
    np.testing.assert_allclose(shown[:, 1] - base[:, 1], want_dy, atol=1e-6)
    fig.canvas.draw()  # a second draw moves them to the same place (no accumulation)
    again = ax.transData.transform(np.column_stack(body.get_data()))
    np.testing.assert_allclose(again, shown, atol=1e-6)
    # the line and the data stay
    line = [ln for ln in ax.get_lines() if ln.get_label() == "S"][0]
    np.testing.assert_allclose(line.get_xdata(), xs)


def test_the_legend_swatch_draws_the_same_layers(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _figure(monkeypatch, {**BASE, "marker_interior": "halfleft", "marker_edge": "#000000"})
    legend = fig.axes[0].get_legend()
    assert [t.get_text() for t in legend.get_texts()] == ["S", "T"]
    fig.canvas.draw()
    inside = [
        a
        for a in legend.get_children()[0].findobj(matplotlib.lines.Line2D)
        if a.get_marker() != "None"
    ]
    assert len(inside) >= 3  # the body, the other half and the outline, in the legend box
