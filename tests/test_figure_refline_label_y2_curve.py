"""An exported reference-line label keeps off the OTHER Y axis' curve too, as the canvas does
(``noteCrossed`` looks at every series). The canvas reads the same case:
``frontend/src/lib/noteFace.y2.test.ts``."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.pyplot as plt
import numpy as np

from quantized.calc.figure_refline_curves import crosses, curves_of
from quantized.calc.figure_styles import figure_style
from quantized.calc.figure_y2 import render_with_secondary_axis

_CASE: dict[str, Any] = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "refline_label_y2_curve.json").read_text("utf-8")
)


def test_the_label_stands_off_the_right_axis_curve() -> None:
    fig, ax = plt.subplots(figsize=(4, 3))
    x = np.asarray(_CASE["x"], dtype=float)
    series = [(k, np.asarray(_CASE[k], dtype=float)) for k in ("left", "right")]
    line = {"axis": "x", "value": _CASE["line_x"], "label": "(111)"}
    render_with_secondary_axis(
        fig, ax, x, series, None, [False, True],
        st=figure_style("default"),
        ov={"ref_lines": [line], "y_lim": [0, 1], "y2_lim": [0, 1], "legend": {"show": False}},
        x_log=False, y_log=False, x_scale=None, y_scale=None,
        title="", x_label="", y_label="", x_fmt=None, y_fmt=None, x_step=None, y_step=None,
        y2_label="", y2_scale=None, y2_fmt=None, y2_step=None,
    )
    try:
        fig.canvas.draw()
        renderer = fig.canvas.get_renderer()  # type: ignore[attr-defined]
        label = next(t for t in ax.texts if t.get_text() == "(111)")
        box = label.get_window_extent(renderer)
        right = curves_of(fig.axes[1], renderer.points_to_pixels(1.0))
        assert right
        assert not crosses(right, box.x0, box.y0, box.x1, box.y1)
    finally:
        plt.close(fig)
