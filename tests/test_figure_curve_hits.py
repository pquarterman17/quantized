"""A legend is told about every curve that passes through its box: between two points of a long
spectrum, and a series of three points too. Lines that are no series (a bracket) do not count."""

from __future__ import annotations

import numpy as np
import pytest
from matplotlib.path import Path
from matplotlib.transforms import Bbox

from quantized.calc.figure_curve_hits import crosses_box, curve_hits
from quantized.calc.figure_render import new_figure, render_scope


def _hits(x: object, y: object, label: str) -> int:
    with render_scope():
        fig = new_figure(figsize=(4, 4), dpi=100)
        ax = fig.add_axes((0.0, 0.0, 1.0, 1.0))
        ax.plot(x, y, label=label)
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1)
        fig.canvas.draw()
        return curve_hits(fig, Bbox.from_extents(160, 160, 240, 240))  # 0.4 to 0.6


@pytest.mark.parametrize("n", [500, 5000, 250_003])
def test_the_side_of_a_tall_peak_counts_between_two_points(n: int) -> None:
    x = np.linspace(0, 1, n)
    y = np.full(x.size, 0.1)
    y[n // 2] = 0.95  # no point of the curve is inside the box, two of its segments are
    assert _hits(x, y, "Intensity") == 1
    y[n // 2] = 0.1
    assert _hits(x, y, "Intensity") == 0


@pytest.mark.parametrize(("label", "n"), [("r025", 1), ("_bracket", 0)])
def test_a_short_line_counts_when_it_is_a_series(label: str, n: int) -> None:
    assert _hits([0, 0.5, 1], [0, 0.5, 1], label) == n


def test_a_gap_is_not_a_line() -> None:
    assert _hits([0, 0.3, 0.5, 0.7, 1], [0, 0.3, np.nan, 0.7, 1], "T") == 0


def test_a_long_curve_with_a_wide_gap_does_not_bridge_it() -> None:
    x = np.linspace(0, 1, 100_000)
    y = np.where(abs(x - 0.5) < 0.2, np.nan, x)
    assert _hits(x, y, "T") == 0
    assert _hits(x, x, "T") == 1


def test_the_same_answer_as_matplotlibs_own_path_test() -> None:
    rng = np.random.default_rng(3)
    box = (0.4, 0.4, 0.6, 0.6)
    seen = set()
    for _ in range(3000):
        pts = rng.random((3, 2))
        want = bool(Path(pts).intersects_bbox(Bbox.from_extents(*box), filled=False))
        assert crosses_box(pts, box) == want, pts
        seen.add(want)
    assert seen == {True, False}
