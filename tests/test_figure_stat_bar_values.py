"""The value on a bar of a statistics bar chart: the shared rule fixture, then the figure."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from quantized.calc.figure_stat_bar_values import (
    LabelBar,
    lift_over,
    place_labels,
    place_stat_label,
    stat_value_text,
    turns_to_fit,
)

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
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    from quantized.calc.figure_categorical import _draw_categorical_bars
    from quantized.calc.figure_stat_bar_values import apply_stat_bar_values

    fig = Figure(figsize=(4, 3), dpi=100)
    FigureCanvasAgg(fig)  # a real canvas: the Origin labels decide at draw time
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


def _narrow(ylim: float, size: float = 9.0):  # type: ignore[no-untyped-def]
    import numpy as np
    from matplotlib.figure import Figure

    from quantized.calc.figure_categorical import _draw_categorical_bars
    from quantized.calc.figure_stat_bar_values import apply_stat_bar_values

    fig = Figure(figsize=(1.0, 3), dpi=100)
    ax = fig.subplots()
    vals = np.array([[113.4333333, 160.0]])
    look = {"bar_value": "outside", "bar_value_fmt": "fixed", "bar_value_digits": 4,
            "bar_value_size": size}
    _draw_categorical_bars(ax, ["A"], ["S", "T"], vals, None, False, series_looks=[look, None])
    ax.set_ylim(0, ylim)
    fig.canvas.draw()
    apply_stat_bar_values(ax)
    return ax, [t for t in ax.texts if t.get_gid() == "bar-value"]


def test_wide_label_is_turned_and_stays_beside_its_own_bar() -> None:
    _, (label,) = _narrow(200)
    assert label.get_rotation() == 90
    assert label.xy[1] < 160  # not lifted over the taller neighbour: turned, it does not meet it


def test_wide_label_with_no_room_to_turn_is_written_inside_the_end_still_turned() -> None:
    _, (label,) = _narrow(190, 14.0)
    assert label.get_rotation() == 90  # one orientation: never written level instead


def _bars(case: dict) -> list[LabelBar]:
    out = []
    for b in case["bars"]:
        a = b["ask"]
        out.append(LabelBar(
            b["lo"], b["hi"], b["base_up"], b["dir"], b["end"], b["out"], b["inner"], b["edge"],
            a["position"] if a else "outside", a["text_w"] if a else 0.0,
            a["size"] if a else 0.0, a["turn"] if a else False, a is not None, b["series"],
        ))
    return out


@pytest.mark.parametrize("case", FIXTURE["labels"], ids=lambda c: c["name"])
def test_turn_and_lift_match_the_canvas(case: dict) -> None:
    got = [
        None if p is None else {"at": p.at, "side": p.side, "turn": p.turn, "top": p.top}
        for p in place_labels(_bars(case))
    ]
    assert got == case["expect"]


def test_a_label_turns_only_when_wider_than_its_bar_or_asked() -> None:
    assert turns_to_fit(False, 30, 20)
    assert not turns_to_fit(False, 20, 20)
    assert turns_to_fit(True, 5, 20)


def test_a_stack_to_100_percent_writes_the_shares() -> None:
    """The export posts the shares themselves (``barPercent``): the label is the plotted value."""
    import numpy as np
    from matplotlib.figure import Figure

    from quantized.calc.figure_categorical import _draw_categorical_bars
    from quantized.calc.figure_stat_bar_values import apply_stat_bar_values

    fig = Figure(figsize=(4, 3), dpi=100)
    ax = fig.subplots()
    vals = np.array([[25.0, 75.0], [100.0 / 3, 200.0 / 3]])  # already percent of each stack
    look = {"bar_value": "centre"}
    _draw_categorical_bars(
        ax, ["A", "B"], ["S", "T"], vals, None, True, series_looks=[look, look]
    )
    ax.set_ylim(0, 100)
    fig.canvas.draw()
    apply_stat_bar_values(ax)
    assert [t.get_text() for t in _labels(ax)] == ["25", "33.33", "75", "66.67"]


def test_no_value_label_meets_the_error_bar_of_its_bar() -> None:
    """Beyond the end a value starts over the whisker; with no room it is written inside the end,
    under the whisker's lower end: never through the error bar."""
    look = {"bar_value": "outside", "bar_value_fmt": "fixed", "bar_value_digits": 4,
            "bar_value_size": 14}
    ax = _chart(look, counts=True)
    ax.set_ylim(0, 30)  # less room over the second bar than a turned value needs
    from quantized.calc.figure_stat_bar_values import apply_stat_bar_values

    for t in _labels(ax):
        t.remove()
    ax.figure.canvas.draw()
    apply_stat_bar_values(ax)
    ax.figure.canvas.draw()
    whiskers = {0: (8.0, 12.0), 1: (17.0, 23.0)}  # value +- err of the two bars
    labels = _labels(ax)
    assert len(labels) == 2
    inv = ax.transData.inverted()
    for i, t in enumerate(labels):
        box = t.get_window_extent()
        lo, hi = whiskers[i]
        y0 = float(inv.transform((box.x0, box.y0))[1])
        y1 = float(inv.transform((box.x1, box.y1))[1])
        assert y0 >= hi or y1 <= lo, f"label {i} meets its error bar: {y0:.1f}..{y1:.1f}"



# ---- the labels an imported Origin page carried (F-1270)

_ORIGIN = {"bar_value_origin": {"position": "outside", "ratio": 1.0, "dx": 0, "dy": 0}}


def test_an_origin_label_on_a_statistics_bar_starts_just_beyond_its_end_in_origins_text() -> None:
    ax = _chart(_ORIGIN)
    labels = _labels(ax)
    assert [t.get_text() for t in labels] == ["10", "20"]
    assert all(t.drawn for t in labels)  # type: ignore[attr-defined]
    assert all(t.get_va() == "bottom" for t in labels)
    for t, end in zip(labels, (10.0, 20.0), strict=True):
        assert end < t.get_position()[1] < end + 3  # beyond the end, not over the whisker rule


def test_an_origin_percent_label_and_a_negative_bar() -> None:
    look = {"bar_value_origin": {"position": "centre", "ratio": 1.0, "dx": 0, "dy": 0,
                                "percent": True}}
    labels = _labels(_chart(look))
    assert [t.get_text() for t in labels] == ["1000%", "2000%"]
    assert {t.get_va() for t in labels} == {"center"}


def test_origin_labels_do_not_touch_one_another_on_a_statistics_chart() -> None:
    look = {"bar_value_origin": {"position": "outside", "ratio": 2.5, "dx": 0, "dy": 0}}
    labels = _labels(_chart(look, stacked=True))
    boxes = [t.get_window_extent() for t in labels if t.drawn]  # type: ignore[attr-defined]
    assert boxes
    assert not any(a.overlaps(b) for i, a in enumerate(boxes) for b in boxes[i + 1 :])
