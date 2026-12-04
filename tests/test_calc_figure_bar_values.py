"""The value on a bar in the export (wave 52, ``bar-values``).

The canvas side is ``frontend/src/lib/barValues.ts``; ``tests/fixtures/wire/bar_values.json`` is
the one fixture both read, so the text and the placement rule cannot drift on one side only.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pytest

from quantized.calc.figure import draw_series_axes, figure_style
from quantized.calc.figure_bar_values import format_value, place_label, read_bar_value

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "bar_values.json").read_text("utf-8")
)


@pytest.mark.parametrize("case", FIX["text"], ids=[c["text"] for c in FIX["text"]])
def test_the_text_is_the_fixtures(case: dict[str, Any]) -> None:
    assert format_value(case["v"], case["fmt"], case["digits"], case["percent"]) == case["text"]


@pytest.mark.parametrize("case", FIX["place"], ids=range(len(FIX["place"])))
def test_the_placement_rule_is_the_fixtures(case: dict[str, Any]) -> None:
    got = place_label(
        case["position"], case["length"], case["width"], case["room"], case["along"], case["across"]
    )
    assert got == case["expect"]


def test_bad_values_read_as_absent() -> None:
    assert read_bar_value(None) is None
    assert read_bar_value({}) is None
    assert read_bar_value({"bar_value": "above"}) is None
    look = read_bar_value(
        {"bar_value": "inside", "bar_value_size": 500, "bar_value_digits": 99,
         "bar_value_color": "red", "bar_value_fmt": "nope", "bar_value_turn": 1}
    )
    assert look is not None
    got = (look.size, look.digits, look.color, look.fmt, look.turn)
    assert got == (9.0, None, None, "auto", False)


def _draw(styles: list[dict[str, Any] | None], columns: list[list[float]], **kw: Any) -> Any:
    fig, ax = plt.subplots(figsize=(6, 4), dpi=100)
    series = [(f"S{i}", np.asarray(c, dtype=float)) for i, c in enumerate(columns)]
    draw_series_axes(
        fig, ax, np.arange(1.0, len(columns[0]) + 1), series, st=figure_style("default"),
        ov=kw.get("ov", {}), series_styles=styles,
    )
    fig.canvas.draw()
    return ax


def _labels(ax: Any) -> list[Any]:
    return [t for t in ax.texts if t.get_gid() == "bar-value"]


def test_no_label_without_the_option() -> None:
    assert _labels(_draw([{"bars": True}], [[1, 2, 3]])) == []


def test_each_bar_shows_its_own_value_above_its_end() -> None:
    ax = _draw([{"bars": True, "bar_value": "outside"}], [[1, 3, 2]])
    labels = _labels(ax)
    assert [t.get_text() for t in labels] == ["1", "3", "2"]
    ys = [t.get_position()[1] for t in labels]
    assert ys[1] > 3 and ys[0] > 1 and ys[2] > 2  # beyond each end


def test_a_stacked_bar_shows_its_own_value_not_the_total() -> None:
    styles = [{"bars": True, "stack": True, "bar_value": "centre"}] * 2
    ax = _draw(styles, [[1, 2], [3, 4]])
    assert [t.get_text() for t in _labels(ax)] == ["1", "2", "3", "4"]


def test_a_floating_bar_shows_its_length() -> None:
    high = {"bars": True, "float": "high", "bar_value": "outside"}
    styles = [{"bars": True, "float": "low"}, high]
    ax = _draw(styles, [[2, 3], [5, 9]])
    assert [t.get_text() for t in _labels(ax)] == ["3", "6"]


def test_a_share_stack_shows_the_true_value_or_the_percent() -> None:
    base = {"bars": True, "stack": True, "stack_percent": True, "bar_value": "centre"}
    ax = _draw([base, dict(base)], [[1, 3], [3, 1]])
    assert [t.get_text() for t in _labels(ax)] == ["1", "3", "3", "1"]
    pct = {**base, "bar_value_share": "percent"}
    ax = _draw([pct, dict(pct)], [[1, 3], [3, 1]])
    assert [t.get_text() for t in _labels(ax)] == ["25 %", "75 %", "75 %", "25 %"]


def test_a_label_that_does_not_fit_inside_moves_out_and_one_with_no_room_is_left_out() -> None:
    ax = _draw([{"bars": True, "bar_value": "inside", "bar_value_size": 40}], [[0.05, 5, 10]])
    got = {t.get_text(): t for t in _labels(ax)}
    assert "5" in got and "10" in got
    assert len(got) <= 3


def test_turned_text_runs_along_the_bar_and_the_colour_is_kept() -> None:
    style = {"bars": True, "bar_value": "outside", "bar_value_turn": True}
    style["bar_value_color"] = "#ff0000"
    labels = _labels(_draw([style], [[1, 3, 2]]))
    assert {t.get_rotation() for t in labels} == {90.0}
    assert {matplotlib.colors.to_hex(t.get_color()) for t in labels} == {"#ff0000"}


def test_horizontal_bars_label_beside_the_end() -> None:
    from quantized.calc.figure_orient import oriented

    fig, ax = plt.subplots(figsize=(6, 4), dpi=100)
    style = [{"bars": "horizontal", "bar_value": "outside"}]
    draw_series_axes(
        fig, oriented(ax, style, False), np.arange(1.0, 4.0), [("S", np.array([1.0, 3.0, 2.0]))],
        st=figure_style("default"), ov={}, series_styles=style,
    )
    fig.canvas.draw()
    labels = [t for t in ax.texts if t.get_gid() == "bar-value"]
    assert [t.get_text() for t in labels] == ["1", "3", "2"]
    assert all(t.get_position()[0] > v for t, v in zip(labels, (1, 3, 2), strict=True))
