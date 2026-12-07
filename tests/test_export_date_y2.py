"""A date or time-of-day column on Y2 or a Y3+ axis exports as one, as the screen draws it.

The same rule as the left Y (``tests/test_export_date_y.py``): the importers' flags or the kind and
pattern the request carries (``y2_time``; ``y_axes[i].time``) decide, a mix of dates and numbers on
an axis stays numeric, and the left axis does not read a date that rides another axis.
Synthetic data only.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
_T0 = datetime(2026, 3, 1, 12, 0, tzinfo=UTC).timestamp()
_FLAGS = {"time_columns": {"Stamp": "datetime", "At": "clock"}}


#: The axis starts where its data does, so a month-long column may open on the day before.
AROUND = ("2026-02-", "2026-03-")

def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def _body(
    y_keys: list[int], metadata: dict[str, Any] | None = None, **extra: Any
) -> dict[str, Any]:
    return {
        "dataset": {
            "time": [float(i) for i in range(8)],
            "values": [[_T0 + 86400.0 * i, 20.0 + i, 3600.0 * (9 + i), 5.0 * i] for i in range(8)],
            "labels": ["Stamp", "Temp", "At", "Level"],
            "units": ["", "C", "", "mm"],
            "metadata": _FLAGS if metadata is None else metadata,
        },
        "x_key": 1,
        "y_keys": y_keys,
        "fmt": "svg",
        **extra,
    }


def _labels(ax: Any) -> list[str]:
    ax.figure.canvas.draw()
    return [t.get_text() for t in ax.get_yticklabels() if t.get_text()]


def test_a_flagged_date_column_on_y2_draws_dates(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _figure(monkeypatch, _body([3, 0], y2_keys=[0]))
    left, right = fig.axes[0], fig.axes[1]
    assert all(lbl.startswith(AROUND) for lbl in _labels(right)) and _labels(right)
    assert not any("2026" in lbl for lbl in _labels(left))  # Level is a number


def test_the_pattern_the_request_carries_decides_the_y2_ticks(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    body = _body([3, 0], {}, y2_keys=[0], y2_time={"kind": "date", "pattern": "DD.MM.YYYY"})
    labels = _labels(_figure(monkeypatch, body).axes[1])
    assert labels and all(lbl.endswith(".2026") and lbl[2] == "." for lbl in labels), labels


def test_a_clock_column_on_y2_draws_a_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    labels = _labels(_figure(monkeypatch, _body([3, 2], y2_keys=[2])).axes[1])
    assert labels and all(":" in lbl and "2026" not in lbl for lbl in labels), labels


def test_a_date_with_a_number_on_y2_stays_numeric(monkeypatch: pytest.MonkeyPatch) -> None:
    labels = _labels(_figure(monkeypatch, _body([1, 0, 3], y2_keys=[0, 3])).axes[1])
    assert labels and not any("2026-" in lbl for lbl in labels), labels


def test_a_date_on_a_y3_axis_draws_dates_and_the_left_axis_stays_numeric(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    body = _body([1, 0], y_axes=[{"keys": [0], "scale": "linear"}])
    fig = _figure(monkeypatch, body)
    assert not any("2026" in lbl for lbl in _labels(fig.axes[0])), "Y1 holds Temp only"
    y3 = _labels(fig.axes[-1])
    assert y3 and all(lbl.startswith(AROUND) for lbl in y3), y3


def test_the_y3_pattern_rides_its_own_axis_entry(monkeypatch: pytest.MonkeyPatch) -> None:
    axis = {"keys": [0], "scale": "linear", "time": {"kind": "date", "pattern": "DD.MM.YYYY"}}
    fig = _figure(monkeypatch, _body([1, 0], {}, y_axes=[axis]))
    y3 = _labels(fig.axes[-1])
    assert y3 and all(lbl.endswith(".2026") for lbl in y3), y3


def test_a_y3_date_does_not_make_the_left_axis_a_date_axis(monkeypatch: pytest.MonkeyPatch) -> None:
    """Y1 holds a date and Y3 a number: the left axis reads only its own curves, so it stays dates
    (before Y3 was excluded, the pair read as a mix and Y1 drew numbers)."""
    body = _body([0, 3], y_axes=[{"keys": [3], "scale": "linear"}])
    fig = _figure(monkeypatch, body)
    assert all(lbl.startswith(AROUND) for lbl in _labels(fig.axes[0])) and _labels(fig.axes[0])
    assert not any("2026" in lbl for lbl in _labels(fig.axes[-1]))


def _offsets(fig: Any) -> list[float]:
    return [ax.spines["right"].get_position()[1] for ax in fig.axes[1:]]


def test_a_date_axis_inside_another_takes_the_wide_slot(monkeypatch: pytest.MonkeyPatch) -> None:
    """The slot is the screen's (``MULTI_Y_DATE_SLOT_PT``): a date Y2 pushes Y3 out by the date
    slot, a number Y2 by the narrow one, and a date Y3 pushes Y4 out by the date slot."""
    from quantized.calc.multi_y_slots import DATE_SLOT_PT, SLOT_PT

    date_y2 = _figure(monkeypatch, _body([3, 0, 1], y2_keys=[0], y_axes=[{"keys": [1]}]))
    assert _offsets(date_y2) == [0.0, DATE_SLOT_PT]
    number_y2 = _figure(monkeypatch, _body([0, 3, 1], y2_keys=[3], y_axes=[{"keys": [1]}]))
    assert _offsets(number_y2) == [0.0, SLOT_PT]
    axes = [{"keys": [0]}, {"keys": [1]}]
    date_y3 = _figure(monkeypatch, _body([3, 2, 0, 1], y2_keys=[2], y_axes=axes))
    assert _offsets(date_y3) == [0.0, SLOT_PT, SLOT_PT + DATE_SLOT_PT]
