"""A date or time-of-day column on the left Y axis exports as one, as the screen draws it.

The importers' flags (``time_columns``) or the kind and pattern the request carries (``y_time``)
decide; a mix of dates and numbers on the axis stays numeric. Synthetic data only.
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


#: The axis starts where its data does, so a month-long column may open on the day before.
AROUND = ("2026-02-", "2026-03-")

def _axes(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1].axes[0]


def _body(metadata: dict[str, Any], y_keys: list[int], **extra: Any) -> dict[str, Any]:
    return {
        "dataset": {
            "time": [float(i) for i in range(8)],
            "values": [[_T0 + 86400.0 * i, 20.0 + i, 3600.0 * (9 + i)] for i in range(8)],
            "labels": ["Stamp", "Temp", "At"],
            "units": ["", "C", ""],
            "metadata": metadata,
        },
        "x_key": 1,
        "y_keys": y_keys,
        "fmt": "svg",
        **extra,
    }


def _labels(ax: Any) -> list[str]:
    ax.figure.canvas.draw()
    return [t.get_text() for t in ax.get_yticklabels() if t.get_text()]


def test_a_flagged_date_column_on_y_draws_dates(monkeypatch: pytest.MonkeyPatch) -> None:
    labels = _labels(_axes(monkeypatch, _body({"time_columns": {"Stamp": "datetime"}}, [0])))
    assert labels and all(lbl.startswith(AROUND) for lbl in labels), labels


def test_the_pattern_a_request_carries_decides_the_y_ticks(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _body({}, [0], y_time={"kind": "date", "pattern": "DD.MM.YYYY"})
    labels = _labels(_axes(monkeypatch, body))
    assert labels and all(lbl.endswith(".2026") and lbl[2] == "." for lbl in labels), labels


def test_a_clock_column_on_y_draws_a_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _body({"time_columns": {"At": "clock"}}, [2])
    labels = _labels(_axes(monkeypatch, body))
    assert labels and all(":" in lbl and "2026" not in lbl for lbl in labels), labels


def test_a_mix_of_a_date_and_numbers_stays_numeric(monkeypatch: pytest.MonkeyPatch) -> None:
    labels = _labels(_axes(monkeypatch, _body({"time_columns": {"Stamp": "datetime"}}, [0, 1])))
    assert labels and not any("2026-" in lbl for lbl in labels), labels


def test_a_date_y_on_the_second_axis_is_not_the_left_axis(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _body({"time_columns": {"Stamp": "datetime"}}, [1, 0], y2_keys=[0])
    labels = _labels(_axes(monkeypatch, body))
    assert labels and not any("2026-" in lbl for lbl in labels), labels  # the left axis holds Temp


def test_a_clock_or_date_y_title_has_no_raw_seconds_unit(monkeypatch: pytest.MonkeyPatch) -> None:
    """The importers' "s" is no unit of a clock's or a date's ticks (the screen's title agrees);
    a number keeps its unit, and a title the user typed is never touched."""

    def title(meta: dict[str, Any], keys: list[int], **extra: Any) -> str:
        body = _body(meta, keys, **extra)
        body["dataset"]["units"] = ["s", "C", "s"]
        return str(_axes(monkeypatch, body).get_ylabel())

    assert title({"time_columns": {"At": "clock"}}, [2]) == "At"
    assert title({"time_columns": {"Stamp": "datetime"}}, [0]) == "Stamp"
    assert title({}, [2]) == "At (s)"
    assert title({"time_columns": {"At": "clock"}}, [2], y_label="Clock (s)") == "Clock (s)"
