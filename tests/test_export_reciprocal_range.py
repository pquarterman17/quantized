"""A reciprocal axis ranges in the export as on the canvas: marker room in 1/x, flat data by ratio.

The numbers are the canvas' own: ``frontend/src/lib/reciprocalRange.test.ts`` asserts the same."""

from __future__ import annotations

from typing import Any

import pytest
from matplotlib.figure import Figure

from quantized.calc.figure import render_figure
from quantized.calc.figure_bubble_pad import pad_for_reciprocal

X = [1 + i * 0.5 for i in range(40)]  # 1 .. 20.5


def _limits(monkeypatch: pytest.MonkeyPatch, y: list[float], **kwargs: Any) -> Any:
    seen: list[Any] = []
    original = Figure.savefig

    def spy(fig: Figure, *a: Any, **k: Any) -> None:
        original(fig, *a, **k)
        seen.append((fig.axes[0].get_xlim(), fig.axes[0].get_ylim()))

    monkeypatch.setattr(Figure, "savefig", spy)
    render_figure(X, [("a", y)], fmt="png", **kwargs)
    return seen[-1]


@pytest.mark.parametrize(
    ("args", "expected"),
    [
        ((1, 20.5, 1, 20.5, 12.5, 400), (0.9692671394868412, 58.5714285461023)),
        # The room would pass x = infinity: the high end stops at ten times the data's.
        ((1, 820, 1, 820, 12.5, 400), (0.9677800070885774, 8200.0)),
        ((1, 20.5, 1, 20.5, 0, 400), (1, 20.5)),
    ],
)
def test_reciprocal_room_matches_the_canvas_rule(
    args: tuple[float, ...], expected: tuple[float, float]
) -> None:
    assert pad_for_reciprocal(*args) == pytest.approx(expected, rel=1e-12)


def test_edge_markers_get_room_on_a_reciprocal_x(monkeypatch: pytest.MonkeyPatch) -> None:
    marker = {"marker": "circle", "marker_size": 20, "line": "none"}
    (lo, hi), _ = _limits(monkeypatch, X, x_scale="reciprocal", series_styles=[marker])
    assert lo < X[0] and hi > X[-1]


def test_constant_data_on_a_reciprocal_y_pads_by_ratio(monkeypatch: pytest.MonkeyPatch) -> None:
    _, ylim = _limits(monkeypatch, [3.0] * len(X), y_scale="reciprocal")
    assert ylim == pytest.approx((3 / 1.1, 3.3))
