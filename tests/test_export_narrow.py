"""The narrow-figure rule (a journal column, 3.5 in) of the radar and Smith exports.

The chart's rim is at least 55 % of the figure's width, with short and with long names, and no
two labels overlap; a figure with no typed height grows in height to get there, a typed height
is kept (the legend names are cut with an ellipsis and a response note says so).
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
from quantized.calc.figure_narrow import MIN_DIAMETER
from quantized.calc.figure_render import render_scope
from quantized.routes.export_figures import FIGURE_WARNINGS_HEADER

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
LONG = "Transmission line input impedance after de-embedding of the probe pads and cable"
CASES = {
    "radar": json.loads((WIRE / "radar_options.json").read_text(encoding="utf-8"))["cases"][0],
    "smith": json.loads((WIRE / "smith_options.json").read_text(encoding="utf-8"))["cases"][0],
}


def _export(
    monkeypatch: pytest.MonkeyPatch, kind: str, *, long_name: bool, height_in: float | None = None
) -> tuple[matplotlib.figure.Figure, str]:
    body = json.loads(json.dumps(CASES[kind]["request"]))
    body.update(width_in=3.5, fmt="png", dpi=100)
    if height_in is not None:
        body["height_in"] = height_in
    if long_name:
        if kind == "radar":
            body["polar"]["radar"]["curve_names"][0] = LONG
        else:
            body["polar"]["smith"]["name"] = LONG
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1], r.headers.get(FIGURE_WARNINGS_HEADER, "")


def _diameter(fig: matplotlib.figure.Figure, kind: str) -> float:
    ax = fig.axes[0]
    if kind == "smith":
        d = np.hypot(*(ax.transData.transform((1.0, 0.0)) - ax.transData.transform((-1.0, 0.0))))
    else:
        top = ax.transData.transform((np.radians(90.0), 1.0))  # the first spoke stands up
        d = 2.0 * np.hypot(*(top - ax.transData.transform((0.0, 0.0))))
    return float(d / fig.bbox.width)


def _boxes(fig: matplotlib.figure.Figure) -> list[tuple[str, Any]]:
    renderer = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    ax = fig.axes[0]
    artists = [*ax.texts, ax.title, *fig.texts, *[t for lg in fig.legends for t in lg.get_texts()]]
    return [(t.get_text(), t.get_window_extent(renderer)) for t in artists if t.get_text()]


@pytest.mark.parametrize("long_name", [False, True], ids=["short names", "long names"])
@pytest.mark.parametrize("kind", ["radar", "smith"])
def test_at_3_5_in_the_chart_has_its_room_and_no_label_overlaps(
    monkeypatch: pytest.MonkeyPatch, kind: str, long_name: bool
) -> None:
    fig, _ = _export(monkeypatch, kind, long_name=long_name)
    with render_scope():
        fig.canvas.draw()
        assert _diameter(fig, kind) >= MIN_DIAMETER - 1e-6
        boxes = _boxes(fig)
    for i, (ta, a) in enumerate(boxes):
        for tb, b in boxes[i + 1 :]:
            overlap = (
                a.x0 < b.x1 - 0.5 and b.x0 < a.x1 - 0.5 and a.y0 < b.y1 - 0.5 and b.y0 < a.y1 - 0.5
            )
            assert not overlap, f"{ta!r} overlaps {tb!r}"
    assert fig.get_figheight() > 2.6  # no typed height: the figure grew in height


@pytest.mark.parametrize("kind", ["radar", "smith"])
def test_a_typed_height_is_kept_and_the_legend_names_are_cut_and_noted(
    monkeypatch: pytest.MonkeyPatch, kind: str
) -> None:
    fig, warnings = _export(monkeypatch, kind, long_name=True, height_in=2.6)
    assert fig.get_figheight() == pytest.approx(2.6)
    with render_scope():
        fig.canvas.draw()
        (legend,) = fig.legends
        height = legend.get_window_extent().height / fig.bbox.height
    assert height <= 0.25 + 1e-6
    assert "\u2026" in "".join(t.get_text() for t in legend.get_texts())
    assert "legend names shortened" in warnings


@pytest.mark.parametrize("kind", ["radar", "smith"])
def test_a_wide_figure_is_drawn_in_one_pass_at_its_own_size(
    monkeypatch: pytest.MonkeyPatch, kind: str
) -> None:
    body = json.loads(json.dumps(CASES[kind]["request"]))
    body.update(width_in=6.0, height_in=4.0, fmt="png", dpi=100)
    r = client.post("/api/export/figure", json=body)
    assert r.status_code == 200
    assert (
        FIGURE_WARNINGS_HEADER not in r.headers
        or "shortened" not in r.headers[FIGURE_WARNINGS_HEADER]
    )
