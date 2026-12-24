"""A reciprocal axis' autoscale: the canvas' range, not matplotlib's margin on 1/x."""

from __future__ import annotations

from typing import Any

import pytest
from matplotlib.figure import Figure

from quantized.calc.figure import render_figure


def _limits(monkeypatch: pytest.MonkeyPatch, x: list[float], **kwargs: Any) -> Any:
    seen: list[Any] = []
    original = Figure.savefig

    def spy(fig: Figure, *a: Any, **k: Any) -> None:
        original(fig, *a, **k)
        ax = fig.axes[0]
        seen.append((ax.get_xlim(), ax.get_ylim()))

    monkeypatch.setattr(Figure, "savefig", spy)
    render_figure(x, [("a", [10.0 + v for v in x])], fmt="png", **kwargs)
    return seen[-1]


X = [1 + 0.5 * i for i in range(40)]


def test_an_ascending_x_is_exactly_the_data(monkeypatch: pytest.MonkeyPatch) -> None:
    # Before: (0.95, 820) -- matplotlib's 5 % margin in -1/x space.
    xlim, _ = _limits(monkeypatch, X, x_scale="reciprocal")
    assert xlim == pytest.approx((1.0, 20.5))


def test_a_descending_x_takes_the_scanned_ratio_pad(monkeypatch: pytest.MonkeyPatch) -> None:
    xlim, _ = _limits(monkeypatch, X[::-1], x_scale="reciprocal")
    assert xlim == pytest.approx((1 / 1.1, 20.5 * 1.1))


def test_a_reciprocal_y_pads_by_ratio(monkeypatch: pytest.MonkeyPatch) -> None:
    _, ylim = _limits(monkeypatch, X, y_scale="reciprocal")
    assert ylim == pytest.approx((11 / 1.1, 30.5 * 1.1))
