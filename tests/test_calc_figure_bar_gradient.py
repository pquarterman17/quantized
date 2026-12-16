"""A colour-map fill on the export's bars (ledger F-1360): the direction table against the canvas's
(``tests/fixtures/wire/bar_gradient.json``), the validation, and the picture of a bar chart."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from quantized.calc.figure_bar_gradient import DIRECTIONS, ramp_t, read_gradient
from quantized.calc.figure_bar_look import read_look

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "bar_gradient.json").read_text("utf-8")
)
RAMP = "".join(f"{255 - i:02x}00{i:02x}" for i in range(256))  # entry i = (255 - i, 0, i)


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda c: f"d{c['dir']}-{c['u']}-{c['v']}")
def test_the_direction_table_matches_the_canvas(case: dict) -> None:
    assert ramp_t(case["dir"], case["u"], case["v"]) == pytest.approx(case["t"], abs=1e-6)


def test_a_valid_gradient_reads_its_colours() -> None:
    d, colours = read_gradient({"fill_gradient": {"dir": 2, "stops": RAMP.upper()}}) or (0, ())
    assert (
        d == 2 and len(colours) == 256 and colours[0] == (255, 0, 0) and colours[255] == (0, 0, 255)
    )


@pytest.mark.parametrize(
    "bad",
    [
        {"dir": DIRECTIONS, "stops": RAMP},
        {"dir": -1, "stops": RAMP},
        {"dir": True, "stops": RAMP},
        {"dir": 0, "stops": "ff0000"},
        {"dir": 0, "stops": RAMP + "00"},
        {"dir": 0, "stops": "zz0000zz0000"},
        {"dir": 0},
        "x",
        None,
    ],
)
def test_a_bad_gradient_is_read_as_absent(bad: object) -> None:
    assert read_gradient({"fill_gradient": bad}) is None
    assert read_look({"fill_gradient": bad}) is None


def test_a_gradient_alone_is_a_look() -> None:
    look = read_look({"fill_gradient": {"dir": 0, "stops": RAMP}})
    assert look is not None and look.gradient is not None and look.fill is None


def _render(
    direction: int, values: list[float]
) -> tuple[np.ndarray, list[tuple[int, int, int, int]]]:
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    from quantized.calc.figure_categorical import _draw_categorical_bars

    fig = Figure(figsize=(4, 3), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.subplots()
    vals = np.array([[v] for v in values])
    look = {"fill_gradient": {"dir": direction, "stops": RAMP}, "edge_color": "none"}
    groups = [f"G{i}" for i in range(len(values))]
    _draw_categorical_bars(ax, groups, ["S"], vals, None, False, series_looks=[look])
    ax.set_ylim(-4, 6)
    fig.canvas.draw()
    boxes = []
    for p in ax.patches:  # the bars' boxes in pixels (top-left origin)
        (x0, y0), (x1, y1) = ax.transData.transform(
            [(p.get_x(), p.get_y()), (p.get_x() + p.get_width(), p.get_y() + p.get_height())]
        )
        h = fig.canvas.get_width_height()[1]
        boxes.append(
            (round(min(x0, x1)), round(h - max(y0, y1)), round(max(x0, x1)), round(h - min(y0, y1)))
        )
    return np.asarray(fig.canvas.buffer_rgba())[..., :3].astype(int), boxes


def test_the_ramp_runs_over_each_bars_own_box_and_does_not_flip_for_a_negative_bar() -> None:
    img, boxes = _render(0, [5.0, -3.0])
    for x0, y0, x1, y1 in boxes:
        cx = (x0 + x1) // 2
        top, bottom = img[y0 + 3, cx], img[y1 - 4, cx]
        assert top[0] > 235 and top[2] < 22, (top, "entry 0 (red) at the top of the bar")
        assert bottom[2] > 235 and bottom[0] < 22, (bottom, "entry 255 (blue) at its base")


def test_the_horizontal_direction_runs_left_to_right() -> None:
    img, boxes = _render(2, [5.0, 2.0])
    for x0, y0, x1, y1 in boxes:
        cy = (y0 + y1) // 2
        left, right = img[cy, x0 + 3], img[cy, x1 - 4]
        assert left[0] > 235 and right[2] > 235
