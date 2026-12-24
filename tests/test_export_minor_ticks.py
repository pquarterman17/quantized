"""Automatic minor ticks: log axes only, and never on a custom position scale."""

from __future__ import annotations

from typing import Any

import pytest
from matplotlib.figure import Figure

from quantized.calc.figure import render_figure

X = [float(i) for i in range(1, 30)]


def _axes(monkeypatch: pytest.MonkeyPatch, **kwargs: Any) -> Any:
    seen: list[Any] = []
    original = Figure.savefig

    def spy(fig: Figure, *a: Any, **k: Any) -> None:
        original(fig, *a, **k)
        seen.append(fig.axes)

    monkeypatch.setattr(Figure, "savefig", spy)
    render_figure(X, [("a", [2 ** (v / 2) for v in X])], fmt="png", **kwargs)
    return seen[-1][0]


def _minors(axis: Any) -> int:
    return sum(t.tick1line.get_visible() for t in axis.get_minor_ticks())


@pytest.mark.parametrize("style", ["default", "nature"])
def test_log_only_minor_ticks_leave_the_linear_axis_alone(
    monkeypatch: pytest.MonkeyPatch, style: str
) -> None:
    ax = _axes(monkeypatch, y_scale="log", style=style, overrides={"ticks": {"minor": "log"}})
    assert _minors(ax.yaxis) > 0
    assert _minors(ax.xaxis) == 0


def test_the_checkbox_still_adds_minor_ticks_to_a_linear_axis(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ax = _axes(monkeypatch, y_scale="log", overrides={"ticks": {"minor": True}})
    assert _minors(ax.xaxis) > 0


@pytest.mark.parametrize("minor", ["log", True])
def test_a_reciprocal_axis_takes_no_automatic_minor_ticks(
    monkeypatch: pytest.MonkeyPatch, minor: object
) -> None:
    # Before: AutoMinorLocator on the reciprocal X ran to >16000 ticks and the export hung.
    ax = _axes(
        monkeypatch, x_scale="reciprocal", y_scale="log", overrides={"ticks": {"minor": minor}}
    )
    assert _minors(ax.xaxis) == 0


def _minor_grid(axis: Any) -> bool:
    return any(t.gridline.get_visible() for t in axis.get_minor_ticks())


@pytest.mark.parametrize("grid", [{}, {"grid": True}])
def test_the_minor_grid_is_drawn_on_log_axes_only(
    monkeypatch: pytest.MonkeyPatch, grid: dict[str, bool]
) -> None:
    # Before: a linear axis with minor ticks was ruled with a minor grid the canvas does not draw.
    ax = _axes(monkeypatch, y_scale="log", overrides={"ticks": {"minor": True}, **grid})
    assert _minor_grid(ax.yaxis)
    assert not _minor_grid(ax.xaxis)


def test_a_broken_linear_axis_keeps_its_minor_ticks(monkeypatch: pytest.MonkeyPatch) -> None:
    # A break is a function scale too, but linear between the breaks.
    ax = _axes(
        monkeypatch,
        y_fmt={"breaks": [[1000, 4000]]},
        overrides={"ticks": {"minor": True}},
    )
    assert ax.get_yscale() == "function"
    assert _minors(ax.yaxis) > 0
