"""The layout solved again at save time keeps the solve that leaves the least text off the page
(``calc.figure_layout._arm_settle``): one more solve can push a wrapped title off the top."""

from __future__ import annotations

from typing import Any

import pytest
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.calc import figure_layout as fl
from quantized.calc.figure_render import render_scope

FIRST = (0.1, 0.2, 0.8, 0.95)  # the title above it is a little off the page


@pytest.mark.parametrize(
    ("tops", "kept"),
    [
        ([1.3, 0.5], 0.5),  # the first solve is worse, the second one good
        ([0.6], 0.6),  # the first solve is good: no second one
        ([1.3, 1.2, 1.4], 0.95),  # every solve is worse: the first layout stays
        ([1.3, 0.9, 1.2], 0.9),  # none is good: the best one stays
    ],
)
def test_the_solve_that_leaves_the_least_text_off_the_page_is_kept(
    monkeypatch: pytest.MonkeyPatch, tops: list[float], kept: float
) -> None:
    with render_scope():
        fig = Figure(figsize=(4, 3), dpi=100)
        FigureCanvasAgg(fig)
        ax = fig.add_axes(FIRST)
        ax.set_title("two\nlines")
        todo = list(tops)

        def solve(_fig: Any, _ov: Any, **_k: Any) -> None:
            ax.set_position((0.1, 0.2, 0.8, todo.pop(0)))

        monkeypatch.setattr(fl, "_lay_out", solve)
        fl._arm_settle(fig, {}, default_tight=True)
        getattr(fig, fl.SETTLE_ATTR)()
    assert ax.get_position().bounds[3] == pytest.approx(kept)
    assert not todo
