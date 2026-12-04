"""Coloured points beside the other features (wave 53) -- screen == export, the BACKEND half.

``frontend/src/lib/colourPointsFixture.test.ts`` records, per case, the export request and
what the canvas paints: every coloured curve's fills, the size and glyph the user chose, the
number of keys, the legend swatch. Here each request is posted to the real route and the saved
matplotlib figure must draw the same on the first and the second Y axis, with ONE colour bar per
distinct scale, clear of every axis' tick labels and title.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.collections import QuadMesh
from matplotlib.colors import to_hex

from quantized.app import app

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "colour_points.json").read_text(encoding="utf-8")
)["cases"]


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def _hex_close(a: str, b: str, tol: int = 2) -> bool:
    return all(abs(int(a[i : i + 2], 16) - int(b[i : i + 2], 16)) <= tol for i in (1, 3, 5))


def _split(fig: Any) -> tuple[list[Any], list[Any]]:
    bars = [a for a in fig.axes if any(isinstance(c, QuadMesh) for c in a.collections)]
    return [a for a in fig.axes if a not in bars], bars


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_export_draws_what_the_canvas_paints(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig = _figure(monkeypatch, case["request"])
    axes, bars = _split(fig)
    if any(w["rows"] for w in case["canvas"]["curves"]):
        return  # a row's own look has its own test below
    colls = [c for ax in axes for c in ax.collections]
    want = case["canvas"]["curves"]
    assert len(colls) == len(want)  # every coloured curve is drawn, on its own axis
    for coll, w in zip(colls, want, strict=True):
        faces = [to_hex(c) for c in coll.get_facecolors()]
        if w["hollow"]:
            assert faces == []  # an open symbol: no face, the colour is on the edge
            faces = [to_hex(c) for c in coll.get_edgecolors()]
        drawn = [f for f in w["fills"] if f is not None]
        assert len(faces) == len(drawn)
        # The named colormaps are nine anchors on the canvas, 256 entries in matplotlib (an older
        # rule, untouched here); a colour scale is the same stops on both sides.
        tol = 2 if any("color_scale" in (s or {}) for s in case["request"]["series_styles"]) else 12
        assert all(_hex_close(a, b, tol) for a, b in zip(faces, drawn, strict=True))
        if w["px"] is not None:
            assert float(np.sqrt(coll.get_sizes()[0])) == pytest.approx(w["px"])
        if w["shape"] == "square":
            assert len(coll.get_paths()[0].vertices) == 5
        if w["shape"] == "triangle":
            assert len(coll.get_paths()[0].vertices) == 4
    assert len(bars) == case["canvas"]["keys"]  # one bar for each distinct scale, as the keys
    if len(axes) > 1 and bars:  # a colour bar clear of the second axis' tick labels and title
        renderer = fig.canvas.get_renderer()
        inv = fig.transFigure.inverted()
        right = max(a.get_tightbbox(renderer).transformed(inv).x1 for a in axes)
        assert min(b.get_position().x0 for b in bars) >= right - 1e-6
        assert max(b.get_position().x1 for b in bars) <= 1.0 + 1e-6


def _glyph_colours(fig: Any) -> list[tuple[str, str]]:
    """(glyph colour, its row's text colour) of every ColourPoints row of the figure's legend."""
    axes, _ = _split(fig)
    fig.canvas.draw()  # the glyph takes the text colour when it is drawn
    out: list[tuple[str, str]] = []
    for ax in axes:
        legend = ax.get_legend()
        if legend is None:
            continue
        texts = {t.get_text(): to_hex(t.get_color()) for t in legend.get_texts()}
        for handle in legend.legend_handles:
            row = getattr(handle, "qz_row", None)
            if row is not None:
                out.append((to_hex(handle.get_markeredgecolor()), texts[row[1]]))
    return out


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_legend_swatch_is_the_glyph_in_the_legend_text_colour(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig = _figure(monkeypatch, case["request"])
    if any(w["rows"] for w in case["canvas"]["curves"]):
        return
    pairs = _glyph_colours(fig)
    assert len(pairs) == len(case["canvas"]["curves"])
    assert all(
        glyph == text for glyph, text in pairs
    )  # the scale's own colours stay out of the row


def test_a_chosen_legend_text_colour_reaches_the_glyph(monkeypatch: pytest.MonkeyPatch) -> None:
    case = next(c for c in CASES if "square of size 9" in c["name"])
    request = json.loads(json.dumps(case["request"]))
    request["overrides"]["text_fonts"] = {"legend": {"color": "#cc2222"}}
    pairs = _glyph_colours(_figure(monkeypatch, request))
    assert pairs == [("#cc2222", "#cc2222")]


def test_offset_moves_the_coloured_curve_on_the_second_axis(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    case = next(c for c in CASES if "offset" in c["name"])
    fig = _figure(monkeypatch, case["request"])
    axes, _ = _split(fig)
    offsets = [c.get_offsets() for ax in axes for c in ax.collections]
    assert offsets and float(offsets[0][0][1]) == pytest.approx(
        10.0 + 3.0
    )  # B(0) = 10, shifted by 3


def test_a_rows_own_look_on_the_second_axis(monkeypatch: pytest.MonkeyPatch) -> None:
    case = next(c for c in CASES if "row's own" in c["name"])
    fig = _figure(monkeypatch, case["request"])
    axes, _ = _split(fig)
    drawn: dict[int, tuple[str, float, int]] = {}
    for coll in (c for ax in axes for c in ax.collections):
        for (x, _y), face, size in zip(
            coll.get_offsets(), coll.get_facecolors(), coll.get_sizes(), strict=False
        ):
            drawn[round(float(x))] = (
                to_hex(face),
                float(np.sqrt(size)),
                len(coll.get_paths()[0].vertices),
            )
    verts = {"square": 5, "triangle": 4}
    for row in case["canvas"]["curves"][0]["rows"]:
        colour, diameter, vertices = drawn[row["row"]]
        assert colour == row["fill"]
        assert diameter == pytest.approx(row["diam"])
        assert vertices == verts[row["shape"]]
