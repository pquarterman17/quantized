"""The data labels of an imported Origin bar plot (F-1270): text, offsets and the export drawing.

The text and shift rules are the fixture ``tests/fixtures/wire/bar_value_origin.json`` the canvas
reads too (``frontend/src/lib/barValueOrigin.test.ts``).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.figure_bar_value_origin import (
    OriginLook,
    label_shift,
    number_text,
    percent_text,
    read_origin_look,
)
from quantized.calc.figure_bar_values import read_bar_value

FIX: dict[str, Any] = json.loads(
    (Path(__file__).parent / "fixtures/wire/bar_value_origin.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("c", FIX["number"], ids=lambda c: repr(c["v"]))
def test_the_general_number_text_is_origins(c: dict[str, Any]) -> None:
    assert number_text(c["v"]) == c["text"]


@pytest.mark.parametrize("c", FIX["percent"], ids=lambda c: repr(c["v"]))
def test_the_percent_text_is_origins(c: dict[str, Any]) -> None:
    assert percent_text(c["v"]) == c["text"]


@pytest.mark.parametrize("c", FIX["shift"], ids=lambda c: f"{c['look']}-{c['value']}")
def test_the_offset_moves_the_label_as_measured(c: dict[str, Any]) -> None:
    look = OriginLook("outside", 1.0, float(c["look"]["dx"]), float(c["look"]["dy"]), False)
    got = label_shift(look, float(c["size"]), float(c["value"]), bool(c["turned"]))
    if c["expect"] is None:
        assert got is None
    else:
        assert got is not None
        assert got == pytest.approx(c["expect"], abs=1e-5)


def test_a_bad_look_reads_as_none_and_a_users_label_wins() -> None:
    ok = {"position": "outside", "ratio": 1.0, "dx": 0, "dy": 0}
    assert read_origin_look(ok) is not None
    for bad in (
        {**ok, "position": "inside"},
        {**ok, "ratio": 0.1},
        {**ok, "ratio": float("nan")},
        {**ok, "dx": -1},
        {**ok, "dy": 5000},
        "outside",
        None,
    ):
        assert read_origin_look(bad) is None
    assert read_bar_value({"bar_value_origin": ok}).origin is not None  # type: ignore[union-attr]
    mine = read_bar_value({"bar_value": "centre", "bar_value_origin": ok})
    assert mine is not None and mine.origin is None and mine.position == "centre"


# ---- the drawing (matplotlib, Agg)

import matplotlib  # noqa: E402

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

from quantized.calc.figure import draw_series_axes, figure_style  # noqa: E402
from quantized.calc.figure_orient import oriented  # noqa: E402

_LOOK = {"position": "outside", "ratio": 1.0, "dx": 0, "dy": 0}


def _draw(styles: list[dict[str, Any]], cols: list[list[float]], turned: bool = False) -> Any:
    fig, ax = plt.subplots(figsize=(6, 4), dpi=100)
    series = [(f"S{i}", np.asarray(c, dtype=float)) for i, c in enumerate(cols)]
    target = oriented(ax, styles, False) if turned else ax
    draw_series_axes(
        fig, target, np.arange(1.0, len(cols[0]) + 1), series, st=figure_style("default"),
        ov={}, series_styles=styles,
    )
    fig.canvas.draw()
    return ax


def _labels(ax: Any) -> list[Any]:
    return [t for t in ax.texts if t.get_gid() == "bar-value"]


def test_a_column_label_starts_at_the_bar_end_in_origins_text() -> None:
    style = {"bars": True, "bar_value_origin": {**_LOOK, "percent": True}}
    labels = _labels(_draw([style], [[0.16, -0.04, 0.012]]))
    assert [t.get_text() for t in labels] == ["16%", "−4%", "1%"]
    assert all(t.drawn for t in labels)
    ys = [t.get_position()[1] for t in labels]
    assert ys[0] == pytest.approx(0.16, abs=1e-6)  # the anchor IS the bar's end: no gap
    assert ys[1] == pytest.approx(-0.04, abs=1e-6)
    assert [t.get_va() for t in labels] == ["bottom", "top", "bottom"]  # a negative one: below


def test_a_horizontal_bar_label_starts_at_the_end_and_a_centre_label_is_centred() -> None:
    style = [{"bars": "horizontal", "bar_value_origin": _LOOK}]
    labels = _labels(_draw(style, [[1.5, 3.0, -2.0]], turned=True))
    assert [t.get_text() for t in labels] == ["1.5", "3", "−2"]
    assert [t.get_ha() for t in labels] == ["left", "left", "right"]
    centre = [{"bars": "horizontal", "bar_value_origin": {**_LOOK, "position": "centre"}}]
    got = _labels(_draw(centre, [[2.0]], turned=True))
    assert got[0].get_ha() == "center" and got[0].get_position()[0] == pytest.approx(1.0, abs=1e-6)


def test_an_offset_moves_a_horizontal_label_along_its_bar_in_the_sign_of_its_value() -> None:
    plain = [{"bars": "horizontal", "bar_value_origin": {**_LOOK, "position": "centre"}}]
    moved = [{"bars": "horizontal", "bar_value_origin": {**_LOOK, "position": "centre", "dx": 52}}]
    a = _labels(_draw(plain, [[2.0, -2.0]], turned=True))
    b = _labels(_draw(moved, [[2.0, -2.0]], turned=True))
    assert b[0].get_position()[0] > a[0].get_position()[0]
    assert b[1].get_position()[0] < a[1].get_position()[0]


def test_labels_that_touch_are_not_both_drawn() -> None:
    # bars so close that their labels would overlap: the first stays, the next is left out
    style = {"bars": True, "bar_value_origin": {**_LOOK, "ratio": 1.5}}
    fig, ax = plt.subplots(figsize=(4, 3), dpi=100)
    draw_series_axes(
        fig, ax, np.arange(1.0, 9.0), [("S", np.full(8, 123456.0))], st=figure_style("default"),
        ov={}, series_styles=[style],
    )
    fig.canvas.draw()
    labels = _labels(ax)
    drawn = [t for t in labels if t.drawn]
    assert len(labels) == 8 and 0 < len(drawn) < 8
    boxes = [t.get_window_extent() for t in drawn]
    assert not any(a.overlaps(b) for i, a in enumerate(boxes) for b in boxes[i + 1 :])


def test_the_legend_is_not_written_over() -> None:
    style = {"bars": True, "bar_value_origin": _LOOK}
    fig, ax = plt.subplots(figsize=(6, 4), dpi=100)
    draw_series_axes(
        fig, ax, np.arange(1.0, 4.0),
        [("A", np.array([1.0, 2.0, 3.0])), ("B", np.array([3.0, 2.0, 1.0]))],
        st=figure_style("default"), ov={"legend": {"loc": "upper left"}},
        series_styles=[style, style],
    )
    fig.canvas.draw()
    legend = ax.get_legend().get_window_extent()
    for t in _labels(ax):
        if t.drawn:
            assert not t.get_window_extent().overlaps(legend)
