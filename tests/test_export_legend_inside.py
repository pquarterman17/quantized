"""The radar and Smith exports keep the legend INSIDE the figure, at any width and with a long name.

The legend text extents, measured on the finished figure, must lie within the figure and clear
of the chart's own extent (the axes' tight box), at 3.5, 6 and 13 inches wide.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_render import render_scope

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
LONG = "Transmission line input impedance after de-embedding of the probe pads and cable"
CASES = {
    "radar": json.loads((WIRE / "radar_options.json").read_text(encoding="utf-8"))["cases"][0],
    "smith": json.loads((WIRE / "smith_options.json").read_text(encoding="utf-8"))["cases"][0],
}


def _body(kind: str, width_in: float, long_name: bool) -> dict[str, Any]:
    body = json.loads(json.dumps(CASES[kind]["request"]))
    # no typed height: a narrow figure may grow in height to give the chart its room
    body.update(width_in=width_in, fmt="png", dpi=100)
    if long_name:
        if kind == "radar":
            body["polar"]["radar"]["curve_names"][0] = LONG
        else:
            body["polar"]["smith"]["name"] = LONG
    return body


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> matplotlib.figure.Figure:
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


@pytest.mark.parametrize("long_name", [False, True], ids=["short name", "long name"])
@pytest.mark.parametrize("width_in", [3.5, 6.0, 13.0])
@pytest.mark.parametrize("kind", ["radar", "smith"])
def test_the_legend_is_inside_the_figure_and_clear_of_the_chart(
    monkeypatch: pytest.MonkeyPatch, kind: str, width_in: float, long_name: bool
) -> None:
    fig = _figure(monkeypatch, _body(kind, width_in, long_name))
    (legend,) = fig.legends
    with render_scope():
        fig.canvas.draw()
        renderer = fig.canvas.get_renderer()  # type: ignore[attr-defined]
        box = legend.get_window_extent(renderer)
        chart = fig.axes[0].get_tightbbox(renderer)
        texts = [t.get_window_extent(renderer) for t in legend.get_texts()]
        foot = [t.get_window_extent(renderer) for t in fig.texts]
    w, h = fig.bbox.width, fig.bbox.height
    assert box.x0 >= -1e-6 and box.x1 <= w + 1e-6 and box.y0 >= -1e-6 and box.y1 <= h + 1e-6
    for t in foot:  # the caption and the note under the chart are not cut either
        assert t.x0 >= -1e-6 and t.x1 <= w + 1e-6 and t.y0 >= -1e-6
    for t in texts:  # every line of every name, not only the frame
        assert t.x0 >= -1e-6 and t.x1 <= w + 1e-6
    # clear of the chart's own extent: beside it, or (a narrow figure) under it
    assert box.x0 >= chart.x1 - 1e-6 or box.y1 <= chart.y0 + 1e-6
    # nothing is cut: the whole name is there, wrapped
    joined = " ".join(t.get_text().replace("\n", " ") for t in legend.get_texts())
    assert (LONG if long_name else "") in joined
