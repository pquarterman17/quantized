"""The axis title must stay on the page when text grows after the layout.

``mpms_mvst`` exported with error bars, a hinted tick increment and a marked transition: the
layout measured short tick labels (``2, 4`` with a x10^-3 offset) and the figure later drew
``0.002 ... 0.010``, so the Y axis title ended up half off the left edge of the page (it did so
with or without the hint). ``calc.figure_layout`` now checks the finished figure at save time and
solves the layout again.
"""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import matplotlib.image
import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io.qd import import_mpms

FIXTURES = Path(__file__).parent / "fixtures"

client = TestClient(app)


def _body(**extra: Any) -> dict[str, Any]:
    ds = import_mpms(FIXTURES / "mpms_mvst.dat")  # the real MPMS3 M(T) the fault was found on
    t, m = np.asarray(ds.time, dtype=float), np.asarray(ds.values[:, 0], dtype=float)
    return {
        "dataset": {
            "time": t.tolist(),
            "values": [[float(v)] for v in m],
            "labels": ["DC Moment Free Ctr"],
            "units": ["emu"],
            "metadata": {"x_column_name": "Temperature", "x_column_unit": "K"},
        },
        "y_keys": [0],
        "fmt": "png",
        "style": "default",
        "dpi": 100,
        "x_step_hint": 50,
        "y_step_hint": 0.002,
        # error bars and a marked transition (a reference line with a long label): the combination
        # that left the title off the page
        "error_spans": [{"y": {"plus": (0.04 * m).tolist(), "minus": (0.04 * m).tolist()}}],
        "overrides": {
            "ref_lines": [
                {
                    "axis": "x",
                    "value": 11.7,
                    "label": "TN = 11.75 +- 0.33 K (peak of the susceptibility)",
                    "color": "#1f77b4",
                    "width": 1.2,
                    "dash_style": "dashed",
                    "label_pos": "s",
                    "label_side": "a",
                }
            ]
        },
        **extra,
    }


def _figure(body: dict[str, Any]) -> tuple[Any, bytes]:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    matplotlib.figure.Figure.savefig = capturing  # type: ignore[method-assign]
    try:
        r = client.post("/api/export/figure", json=body)
    finally:
        matplotlib.figure.Figure.savefig = real  # type: ignore[method-assign]
    assert r.status_code == 200, r.text
    return kept[-1], r.content


def test_the_title_stays_on_the_page_with_error_bars_a_hint_and_a_marked_line() -> None:
    fig, png = _figure(_body())
    fig.canvas.draw()
    box = fig.get_tightbbox(fig.canvas.get_renderer())
    page = fig.bbox_inches
    assert box.x0 >= page.x0 - 1e-3 and box.x1 <= page.x1 + 1e-3
    assert box.y0 >= page.y0 - 1e-3 and box.y1 <= page.y1 + 1e-3
    img = matplotlib.image.imread(io.BytesIO(png))
    assert float(img[:, :2, :3].min()) > 0.98, (
        "ink in the two leftmost pixel columns: the Y title is cut"
    )


def test_the_same_figure_without_hints_stays_on_the_page_too() -> None:
    fig, _ = _figure(_body(x_step_hint=None, y_step_hint=None))
    fig.canvas.draw()
    box = fig.get_tightbbox(fig.canvas.get_renderer())
    assert box.x0 >= fig.bbox_inches.x0 - 1e-3


def test_json_roundtrip_of_the_request_is_plain() -> None:
    json.dumps(_body())
