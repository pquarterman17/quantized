"""A colour-by scatter draws a symbol on the frame whole, as the plain curve path does; its colour
bar is titled; a plot with no symbol on the frame is drawn exactly as before."""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

import quantized.calc.figure_colorscatter as fcs
from quantized.app import app

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "graph_encoding_export.json"
DARK = (68, 1, 84)  # viridis at the low end: the colour of the lowest value


def _request(size: float, lim: tuple[float, float] | None, **style: Any) -> dict[str, Any]:
    d: dict[str, Any] = json.loads(FIXTURE.read_text(encoding="utf-8"))["request"]
    d.pop("encoding")
    xs = d["dataset"]["time"]
    d["overrides"] = {**d["overrides"], "x_lim": list(lim or (min(xs), max(xs)))}
    d["series_styles"] = [
        {"line": "none", "marker": True, "marker_size": size, "color_by": 3, **style}
    ]
    d["fmt"] = "png"
    d["dpi"] = 100
    return d


def _export(body: dict[str, Any]) -> tuple[bytes, Any]:
    with to.capture() as caps:
        r = client.post("/api/export/figure", json=body)
    assert r.status_code == 200, r.text
    return r.content, caps[-1][0]


def _dark_left_of_frame(png: bytes, fig: Any) -> int:
    img = np.asarray(Image.open(io.BytesIO(png)).convert("RGB")).astype(int)
    left = int(fig.axes[0].get_window_extent().x0)
    near = (np.abs(img - np.array(DARK)).sum(axis=2) < 40)[:, : left - 1]
    return int(near.sum())


def test_a_colour_by_symbol_on_the_frame_is_whole() -> None:
    png, fig = _export(_request(14, None))
    assert _dark_left_of_frame(png, fig) > 0  # the point at x=0 reaches past the frame line
    assert len(fig.axes[0].collections) == 1  # the copies live for one draw only


def test_a_row_state_scatter_and_a_gradient_scatter_are_whole_too() -> None:
    stops = {"color_stops": ["#440154", "#fde725"], "color_lim": [10, 300], "colorbar": True}
    png, fig = _export(_request(14, None, **stops))
    assert _dark_left_of_frame(png, fig) > 0


def test_a_plot_without_a_symbol_on_the_frame_is_byte_identical(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    body = _request(8, (-3.0, 15.0))
    after, _ = _export(body)
    monkeypatch.setattr(fcs, "note_marked_scatter", lambda sc: None)
    before, _ = _export(body)
    assert after == before


def test_the_colour_bar_names_the_column_and_unit() -> None:
    _, fig = _export(_request(8, (-3.0, 15.0)))
    bar = fig.axes[-1]
    assert bar.get_ylabel() == "T (K)"


def test_the_scale_title_wins_over_the_column_name() -> None:
    stops = {
        "color_stops": ["#440154", "#fde725"],
        "color_lim": [10, 300],
        "colorbar_label": "Temperature",
    }
    _, fig = _export(_request(8, (-3.0, 15.0), **stops))
    assert fig.axes[-1].get_ylabel() == "Temperature"


def test_the_whole_symbol_test_fails_without_the_fix(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(fcs, "note_marked_scatter", lambda sc: None)
    png, fig = _export(_request(14, None))
    assert _dark_left_of_frame(png, fig) == 0


def test_an_automatic_legend_keeps_clear_of_a_scatter_symbol() -> None:
    """A point at the legend's corner is text on data: the legend takes a free place."""
    _, fig = _export(_request(14, None))
    ax = fig.axes[0]
    leg = ax.get_legend()
    box = leg.get_window_extent()
    pts = ax.collections[0].get_offset_transform().transform(ax.collections[0].get_offsets())
    r = 7.0 * fig.dpi / 72.0
    hit = (
        (pts[:, 0] > box.x0 - r) & (pts[:, 0] < box.x1 + r)
        & (pts[:, 1] > box.y0 - r) & (pts[:, 1] < box.y1 + r)
    )
    assert not hit.any()
