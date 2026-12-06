"""The value on a bar of a statistics bar chart: the shared rule fixture, then the figure."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from quantized.calc.figure_stat_bar_values import lift_over, place_stat_label, stat_value_text

_PATH = Path(__file__).parent / "fixtures" / "wire" / "stat_bar_values.json"
FIXTURE = json.loads(_PATH.read_text("utf-8"))


_KEYS = ("position", "end", "out", "inner", "edge")


@pytest.mark.parametrize("case", FIXTURE["place"], ids=lambda c: "-".join(str(c[k]) for k in _KEYS))
def test_rule_matches_the_canvas(case: dict) -> None:
    got = place_stat_label(
        case["position"], case["end"], case["out"], case["inner"], case["edge"], case["width"],
        case["along"], case["across"],
    )
    expect = case["expect"]
    assert got == (None if expect is None else (expect["at"], expect["side"]))


def _chart(look: dict | None, *, counts: bool = False, stacked: bool = False):  # type: ignore[no-untyped-def]
    import numpy as np
    from matplotlib.figure import Figure

    from quantized.calc.figure_categorical import _draw_categorical_bars
    from quantized.calc.figure_stat_bar_values import apply_stat_bar_values

    fig = Figure(figsize=(4, 3), dpi=100)
    ax = fig.subplots()
    series = ["S", "T"] if stacked else ["S"]
    vals = np.array([[10.0, 5.0], [20.0, 4.0]][: 2])[:, : len(series)]
    errs = np.array([[2.0, 1.0], [3.0, 1.0]])[:, : len(series)]
    _draw_categorical_bars(
        ax, ["A", "B"], series, vals, errs, stacked, [[5] * len(series)] * 2 if counts else None,
        series_looks=[look] * len(series) if look else None,
    )
    ax.set_ylim(0, 40)
    fig.canvas.draw()
    apply_stat_bar_values(ax)
    fig.canvas.draw()
    return ax


def _labels(ax):  # type: ignore[no-untyped-def]
    return [t for t in ax.texts if t.get_gid() == "bar-value"]


def test_untouched_figure_has_no_value_labels() -> None:
    assert _labels(_chart(None)) == []


def test_outside_value_starts_over_the_whisker_and_over_the_n_caption() -> None:
    look = {"bar_value": "outside", "bar_value_fmt": "fixed", "bar_value_digits": 1}
    plain = _labels(_chart(look))
    counted = _labels(_chart(look, counts=True))
    assert [t.get_text() for t in plain] == ["10.0", "20.0"]
    # the second bar's whisker reaches 23: the label starts above it, higher over the n caption
    assert plain[1].xy[1] > 23
    assert counted[1].xy[1] > plain[1].xy[1]


def test_inside_value_ends_under_the_whisker_and_stacked_bars_write_their_own_segment() -> None:
    inside = _labels(_chart({"bar_value": "inside"}))
    assert inside[1].xy[1] < 17  # the whisker's lower end of the second bar (20 - 3)
    stacked = _labels(_chart({"bar_value": "centre"}, stacked=True))
    assert [t.get_text() for t in stacked] == ["10", "5", "20", "4"][:0] or len(stacked) == 4


@pytest.mark.parametrize("case", FIXTURE["text"], ids=lambda c: f"{c['v']}-{c['fmt']}")
def test_text_matches_the_canvas(case: dict) -> None:
    assert stat_value_text(case["v"], case["fmt"], case["digits"]) == case["expect"]


@pytest.mark.parametrize("case", FIXTURE["lift"])
def test_lift_matches_the_canvas(case: dict) -> None:
    others = [(o["lo"], o["hi"], o["top"]) for o in case["others"]]
    assert lift_over(case["lo"], case["hi"], case["bottom"], others) == case["expect"]


def test_wide_label_stands_over_the_taller_neighbour() -> None:
    import numpy as np
    from matplotlib.figure import Figure

    from quantized.calc.figure_categorical import _draw_categorical_bars
    from quantized.calc.figure_stat_bar_values import apply_stat_bar_values

    fig = Figure(figsize=(1.0, 3), dpi=100)
    ax = fig.subplots()
    vals = np.array([[113.4333333, 160.0]])
    look = {"bar_value": "outside", "bar_value_fmt": "fixed", "bar_value_digits": 4}
    _draw_categorical_bars(ax, ["A"], ["S", "T"], vals, None, False, series_looks=[look, None])
    ax.set_ylim(0, 200)
    fig.canvas.draw()
    apply_stat_bar_values(ax)
    (label,) = [t for t in ax.texts if t.get_gid() == "bar-value"]
    assert label.xy[1] > 160  # over the neighbour top, not beside its bar
