"""Drop lines with a look (wave 53): colour, width, dash, every n-th; over the curves."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure import draw_series_axes  # noqa: E402
from quantized.calc.figure_drop_look import keeps, read_drop_look  # noqa: E402
from quantized.calc.figure_styles import figure_style  # noqa: E402

FIX = json.loads((Path(__file__).parent / "fixtures/wire/drop_look.json").read_text("utf-8"))
X = np.arange(10.0)
Y = [float(v) for v in X * 2 + 1]


def _collections(spec: dict[str, object]):
    fig, ax = plt.subplots()
    draw_series_axes(fig, ax, X, [("A", Y)], st=figure_style("aps"), ov={}, series_styles=[spec])
    colls = [c for c in ax.collections if c.__class__.__name__ == "LineCollection"]
    return fig, ax, colls


@pytest.mark.parametrize("case", FIX["look"])
def test_look_reads_like_the_canvas(case: dict) -> None:
    got = read_drop_look(case["style"])
    if case["expect"] is None:
        assert got is None
    else:
        assert got is not None
        have = {"color": got.color, "width": got.width, "dash": got.dash, "every": got.every}
        assert have == case["expect"]


@pytest.mark.parametrize("case", FIX["keeps"])
def test_every_nth_rows(case: dict) -> None:
    assert [i for i in range(10) if keeps(i, case["every"])] == case["rows"]


def test_without_a_look_the_drop_lines_are_as_before() -> None:
    fig, _, (c,) = _collections({"drop_lines": "x"})
    assert c.get_zorder() == 1 and list(c.get_linewidth()) == [0.8] and len(c.get_segments()) == 10
    plt.close(fig)


def test_a_look_draws_over_the_curves_with_its_colour_width_dash_and_rows() -> None:
    look = {"drop_color": "#0000ff", "drop_width": 2, "drop_dash": "dashed", "drop_every": 3}
    fig, ax, (c,) = _collections({"drop_lines": "x", **look})
    assert c.get_zorder() > max(line.get_zorder() for line in ax.lines)
    assert list(c.get_linewidth()) == [2.0]
    np.testing.assert_allclose(c.get_edgecolor()[0][:3], [0, 0, 1])
    assert len(c.get_segments()) == 4
    offset, pattern = c.get_linestyle()[0]
    assert offset == 0 and list(pattern) == [6.0, 3.0]  # points, whatever the width
    fig.canvas.draw()
    plt.close(fig)


def test_a_look_without_drop_lines_draws_nothing() -> None:
    fig, _, colls = _collections({"drop_color": "#0000ff"})
    assert colls == []
    plt.close(fig)
