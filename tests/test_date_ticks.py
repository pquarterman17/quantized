"""A calendar X axis exports with the screen's round ticks (acceptance 10 C4).

Shares ``tests/fixtures/wire/date_ticks.json`` with the screen test
(``frontend/src/lib/dateTicksFixture.test.ts``), whose ticks come from a real
uPlot instance. The SVG used to put them at matplotlib's numeric multiples
(09:03, 10:26) where the screen showed 09:00 and 12:00.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.date_ticks import date_tick_values
from quantized.calc.figure_ticks import axis_tick_formatter

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "date_ticks.json"
CASES = json.loads(FIXTURE.read_text("utf-8"))["cases"]


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_the_export_ticks_where_the_screen_does(case: dict[str, Any]) -> None:
    formatter: Any = axis_tick_formatter({"mode": case["mode"], "digits": 2})
    lo, hi, px, font = case["lo"], case["hi"], case["plot_px"], case["font_px"]
    ticks = date_tick_values(lo, hi, px, font, formatter.texts)
    assert ticks == pytest.approx(case["ticks"], abs=1e-3)
    labels = [x or "" for x in formatter.texts(ticks)]
    assert any(":" in lbl for lbl in labels) is case["clock"], labels


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_the_screens_label_width_gives_the_same_ticks(case: dict[str, Any]) -> None:
    """The request carries the width the screen's labels had; the step follows it exactly."""
    formatter: Any = axis_tick_formatter({"mode": case["mode"], "digits": 2})
    ticks = date_tick_values(
        case["lo"],
        case["hi"],
        case["plot_px"],
        case["font_px"],
        formatter.texts,
        case["label_chars"],
    )
    assert ticks == pytest.approx(case["ticks"], abs=1e-3)


def test_a_wider_screen_label_widens_the_step_and_a_narrower_one_narrows_it() -> None:
    case = CASES[0]  # an afternoon: a date label counts as 10 characters at least
    formatter: Any = axis_tick_formatter({"mode": case["mode"], "digits": 2})

    def step(chars: int | None) -> float:
        t = date_tick_values(
            case["lo"], case["hi"], case["plot_px"], case["font_px"], formatter.texts, chars
        )
        return t[1] - t[0]

    assert step(case["label_chars"]) == 2 * 3600
    assert step(30) == 4 * 3600 and step(8) == step(10) == 2 * 3600


def test_the_label_width_rides_the_export_request_to_the_ticks(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """``x_fmt.labelChars`` through the real route: a wide screen label thins the exported ticks."""
    from test_export_date_x_axis import _axes, _body

    t0 = 1772355780.0
    def ticks(extra: dict[str, Any]) -> list[float]:
        body = _body({"time_is_datetime": True}, **extra)
        body["dataset"]["time"] = [t0 + 1800.0 * i for i in range(17)]
        body["dataset"]["values"] = [[float(i)] for i in range(17)]
        return [float(v) for v in _axes(monkeypatch, body).get_xticks()]

    plain = ticks({})
    wide = ticks({"x_fmt": {"mode": "datetime", "digits": 2, "labelChars": 60}})
    assert len(wide) < len(plain)


def test_a_real_figure_ticks_from_the_axis_start(monkeypatch: pytest.MonkeyPatch) -> None:
    """Half-hourly data from 09:03: the first label is the axis start (09:03, Origin's From) and the
    rest follow one step apart, never matplotlib's 5000 s multiples (10:26, 11:50)."""
    from test_export_date_x_axis import _axes, _body, _labels

    t0 = 1772355780.0  # 2026-03-01 09:03 UTC
    body = _body({"time_is_datetime": True})
    body["dataset"]["time"] = [t0 + 1800.0 * i for i in range(17)]
    body["dataset"]["values"] = [[float(i)] for i in range(17)]
    labels = _labels(_axes(monkeypatch, body))
    assert labels and labels[0].endswith("09:03"), labels
    assert all(lbl.endswith(":03") for lbl in labels), labels


YCASES = json.loads(FIXTURE.read_text("utf-8"))["ycases"]


@pytest.mark.parametrize("case", YCASES, ids=lambda c: c["name"])
def test_a_date_y_axis_ticks_where_the_screen_does(case: dict[str, Any]) -> None:
    """A date Y axis: the same round ticks as uPlot, which keeps its labels 30 px apart."""
    formatter: Any = axis_tick_formatter({"mode": case["mode"], "digits": 2})
    ticks = date_tick_values(
        case["lo"], case["hi"], case["plot_px"], 12, formatter.texts, vertical=True
    )
    assert ticks == pytest.approx(case["ticks"], abs=1e-3)


Y_OTHER = [
    pytest.param(c, id=f"{key}: {c['name']}")
    for key in ("y2cases", "y3cases")
    for c in json.loads(FIXTURE.read_text("utf-8"))[key]
]


@pytest.mark.parametrize("case", Y_OTHER)
def test_a_date_y2_or_y3_axis_ticks_where_the_screen_does(case: dict[str, Any]) -> None:
    """Y2 and Y3+ are read off real uPlot axes: one rule for every Y axis, the left Y's included."""
    formatter: Any = axis_tick_formatter({"mode": case["mode"], "digits": 2})
    ticks = date_tick_values(
        case["lo"], case["hi"], case["plot_px"], 12, formatter.texts, vertical=True
    )
    assert ticks == pytest.approx(case["ticks"], abs=1e-3)


@pytest.mark.parametrize("case", YCASES + [p.values[0] for p in Y_OTHER])
def test_a_date_y_axis_words_its_labels_as_the_screen_does(case: dict[str, Any]) -> None:
    """The label rule of the left Y, Y2 and Y3+ is one (``calc.date_label_fit``): the screen's
    labels for the same ticks, label height and gap are the export's (every label the screen drew;
    the jsdom canvas leaves a first label at the plot's edge out, which is not a rule)."""
    from quantized.calc.date_label_fit import fit_date_labels
    from quantized.calc.date_tick_text import date_tick_texts

    lo, hi, px = case["lo"], case["hi"], case["plot_px"]
    got = fit_date_labels(
        case["ticks"],
        date_tick_texts(case["ticks"], case["mode"]),
        True,
        lambda _t: 12 * 1.15,
        lambda t: (t - lo) / (hi - lo) * px,
        7.0,
        case["mode"],
    )
    drawn = [(g, w) for g, w in zip(got, case["labels"], strict=True) if w]
    assert drawn and all(g == w for g, w in drawn)


def test_a_hint_that_does_not_fit_falls_back_to_clock_and_date_steps() -> None:
    """The screen's step (1800 s) does not fit the export's Y: the axis keeps ITS own steps
    (30 min, 1 h ...) from the axis start, never matplotlib's 5000 s (08:20:00, 09:43:20)."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    from quantized.calc.figure_ticks import apply_tick_formats, apply_tick_steps
    from quantized.calc.tick_hint import TickHint

    for mode in ("clock", "time"):
        fig, ax = plt.subplots(figsize=(6, 2.0), dpi=100)
        ax.plot([0, 1], [8 * 3600.0, 15 * 3600.0])
        apply_tick_steps(ax, None, TickHint(1800.0), "linear", "linear")
        apply_tick_formats(ax, None, {"mode": mode, "digits": 2})
        fig.canvas.draw()
        labels = [t.get_text() for t in ax.get_yticklabels() if t.get_text()]
        assert labels and len({lbl[-2:] for lbl in labels}) == 1, labels  # one step, from one start
        assert not any(lbl.count(":") == 2 for lbl in labels), labels
        plt.close(fig)


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_the_export_words_the_ticks_as_the_screen_does(case: dict[str, Any]) -> None:
    """The label TEXT of the screen's ticks is the export's: a bare date only when every tick is
    at midnight, else the time, with the date on the first label and where the day changes."""
    from quantized.calc.date_tick_text import date_tick_texts

    assert date_tick_texts(case["ticks"], case["mode"]) == case["texts"]


def test_noon_ticks_keep_their_time_and_midnight_ticks_lose_it() -> None:
    from quantized.calc.date_tick_text import date_tick_texts

    noon = [1772366400.0 + 86_400 * i for i in range(3)]  # 2026-03-01 12:00 and a day apart
    got = date_tick_texts(noon, "datetime")
    assert got == ["2026-03-01 12:00", "2026-03-02 12:00", "2026-03-03 12:00"]
    midnight = date_tick_texts([t - 43_200 for t in noon], "datetime")
    assert midnight == ["2026-03-01", "2026-03-02", "2026-03-03"]
    half = [1772355630.0 + 60 * i for i in range(3)]  # 09:00:30 a minute apart: the seconds stay
    assert date_tick_texts(half, "datetime") == ["2026-03-01 09:00:30", "09:01:30", "09:02:30"]
