"""X-break export: the legend obeys ``overrides.legend`` as the single figure does.

Pass 19 W2: the break renderer drew its legend only when ``"legend"`` was
absent from the overrides, and the UI always sends one, so a broken export
never carried a legend. The requests below are the UI's own
(``lib/figureViewOverrides.ts``): ``{show: true, loc: <corner>}`` or
``{show: false}``.
"""

from __future__ import annotations

from typing import Any
from unittest.mock import patch

import numpy as np

import quantized.calc.figure_break as fb
from quantized.calc.figure import render_figure


def _legends(overrides: dict[str, Any], n_series: int = 2) -> list[Any]:
    captured: dict[str, Any] = {}
    real = fb.savefig_bytes

    def grab(fig, *a, **k):  # type: ignore[no-untyped-def]
        captured["fig"] = fig
        return real(fig, *a, **k)

    x = np.concatenate([np.linspace(0, 10, 11), np.linspace(100, 110, 11)])
    series = [(f"s{i}", np.sin(x) + i) for i in range(n_series)]
    with patch.object(fb, "savefig_bytes", grab):
        render_figure(x, series, fmt="svg", overrides=overrides)
    fig = captured["fig"]
    assert len(fig.axes) == 2  # the break really drew two panels
    return [a.get_legend() for a in fig.axes if a.get_legend() is not None]


_BREAK = [[12, 95]]


def test_ui_legend_override_draws_the_legend_on_the_last_panel() -> None:
    found = _legends({"x_breaks": _BREAK, "legend": {"show": True, "loc": "upper right"}})
    assert len(found) == 1
    assert [t.get_text() for t in found[0].get_texts()] == ["s0", "s1"]


def test_show_false_draws_no_legend() -> None:
    assert _legends({"x_breaks": _BREAK, "legend": {"show": False}}) == []


def test_show_true_draws_a_legend_for_one_series_like_the_single_figure() -> None:
    found = _legends({"x_breaks": _BREAK, "legend": {"show": True, "loc": "lower left"}}, 1)
    assert len(found) == 1


def test_loc_and_title_are_honoured() -> None:
    legend = {"show": True, "loc": "lower left", "title": "Runs"}
    (found,) = _legends({"x_breaks": _BREAK, "legend": legend})
    assert found.get_title().get_text() == "Runs"
    assert found._loc == 3  # matplotlib's code for "lower left"


def test_no_override_keeps_the_preset_legend_for_several_series() -> None:
    assert len(_legends({"x_breaks": _BREAK})) == 1
    assert _legends({"x_breaks": _BREAK}, 1) == []
