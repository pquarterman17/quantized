"""The export measures a title as wide as the screen's canvas does, at every dpi.

``tests/fixtures/wire/text_metric_parity.json`` holds each title's width in em from Arimo's
LINEAR (unhinted) advances: what the canvas' ``measureText`` reports. The frontend test
``textMetricParity.test.ts`` reads the same file. matplotlib's default TrueType hinting rounded
every glyph advance to whole pixels at the export's dpi, so a title measured 2-10 % off the
screen's and by a different amount at 100 and at 300 dpi; the export's fit decided differently
from the screen's on a borderline title.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from quantized.calc.figure_render import render_scope

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "text_metric_parity.json"
DATA = json.loads(FIXTURE.read_text(encoding="utf-8"))
PX_PT = 0.75  # one CSS px in points


def _width_px(text: str, size_px: float, dpi: int) -> float:
    """The export's width of ``text`` set at ``size_px`` CSS px, in CSS px."""
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure
    from matplotlib.font_manager import FontProperties

    fig = Figure(dpi=dpi)
    canvas = FigureCanvasAgg(fig)
    rend = canvas.get_renderer()
    props = FontProperties(family="Arimo", size=size_px * PX_PT)
    w = rend.get_text_width_height_descent(text, props, False)[0]
    return float(w) / dpi * 72.0 / PX_PT


@pytest.mark.parametrize("dpi", [72, 100, 150, 300])
def test_export_width_matches_canvas_width(dpi: int) -> None:
    with render_scope():
        for case in DATA["cases"]:
            for size in (11.0, 13.0, 16.0):
                want = case["em"] * size
                got = _width_px(case["text"], size, dpi)
                assert abs(got / want - 1) <= DATA["tolerance"], (
                    case["text"],
                    size,
                    dpi,
                    got,
                    want,
                )


@pytest.mark.parametrize("dpi", [72, 100, 300])
def test_borderline_titles_fit_alike_at_every_dpi(dpi: int) -> None:
    """A room 1 % under / over the title: the export decides as the canvas does (width <= room)."""
    with render_scope():
        for case in DATA["cases"]:
            for r in case["rooms"]:
                fits = _width_px(case["text"], r["size_px"], dpi) <= r["room_px"]
                assert fits == r["fits"], (case["text"], r, dpi)
