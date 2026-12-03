"""A note or shape with no place on a log axis is not drawn (F-505)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import pytest

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc.figure import render_figure_map  # noqa: E402
from quantized.calc.figure_logguard import off_log, shape_off_log  # noqa: E402
from quantized.calc.figure_shapes import _apply_shapes  # noqa: E402

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "log_off_scale.json").read_text("utf-8")
)["cases"]


def _ax(scale: str) -> Any:
    fig, ax = plt.subplots()
    ax.plot([1, 10], [1, 100])
    ax.set_xscale(scale)
    ax.set_yscale(scale)
    return fig, ax


@pytest.mark.parametrize("case", CASES, ids=lambda c: f"{c['scale']}-{c['x']}-{c['y']}")
def test_the_wire_cases(case: dict[str, Any]) -> None:
    _fig, ax = _ax(case["scale"])
    assert off_log(ax, case["x"], case["y"]) is case["off"]
    line = {"kind": "line", "x1": case["x"], "y1": case["y"], "x2": 5.0, "y2": 5.0}
    assert shape_off_log(ax, line) is case["off"]


def test_a_page_anchored_shape_is_never_off_a_log_axis() -> None:
    _fig, ax = _ax("log")
    assert not shape_off_log(
        ax, {"kind": "line", "anchor": "page", "x1": 0, "y1": 0, "x2": 1, "y2": 1}
    )


def test_the_export_draws_no_line_for_an_off_scale_end_and_one_for_a_good_end() -> None:
    fig, ax = _ax("log")
    before = len(ax.lines) + len(ax.patches)
    _apply_shapes(
        fig,
        ax,
        [
            {"kind": "line", "x1": 2, "y1": 0, "x2": 5, "y2": 5},
            {"kind": "line", "x1": 2, "y1": 3, "x2": 5, "y2": 5},
        ],
    )
    assert len(ax.lines) + len(ax.patches) == before + 1


def test_the_export_leaves_out_a_note_that_has_no_place_on_a_log_axis() -> None:
    x = [1.0, 10.0, 100.0]
    notes = [
        {"x": 5.0, "y": 0.0, "text": "gone"},  # y at zero on a log axis
        {"x": 5.0, "y": 20.0, "text": "kept"},
        {"x": 5.0, "y": 1e6, "text": "far"},  # outside the view, still positive: keeps its place
    ]
    def drawn(**kw: Any) -> int:
        hm = render_figure_map(
            x, [("y", [1.0, 10.0, 100.0])], overrides={"annotations": notes}, **kw
        )
        return len([e for e in hm["elements"] if str(e["id"]).startswith("ann:")])

    assert drawn(y_scale="log") == 2  # the zero one is left out
    assert drawn() == 3  # a linear axis draws all three
