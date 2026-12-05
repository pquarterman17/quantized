"""A date or time-of-day column picked as X exports as a date or clock axis, as the screen draws it.

Any column, not only the sheet's own X: the importers' flags (``time_columns``), or the kind and
pattern the
figure request carries from the worksheet's column format (``x_time``; the server never sees
``columnProps``).
Synthetic data only.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.axis_dates import x_time_kind

client = TestClient(app)
_T0 = datetime(2026, 3, 1, 12, 0, tzinfo=UTC).timestamp()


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


def _body(metadata: dict[str, Any], **extra: Any) -> dict[str, Any]:
    return {
        "dataset": {
            "time": [float(i) for i in range(6)],
            "values": [[_T0 + 3600.0 * i, 20.0 + i] for i in range(6)],
            "labels": ["Stamp", "Temp"],
            "units": ["", "C"],
            "metadata": metadata,
        },
        "x_key": 0,
        "y_keys": [1],
        "fmt": "svg",
        **extra,
    }


def _labels(ax: Any) -> list[str]:
    ax.figure.canvas.draw()
    return [t.get_text() for t in ax.get_xticklabels() if t.get_text()]


def test_a_flagged_second_date_column_picked_as_x_draws_dates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    labels = _labels(_axes(monkeypatch, _body({"time_columns": {"Stamp": "datetime"}})))
    assert labels and labels[0].startswith("2026-03-01"), labels  # the date once, then a clock
    assert all(":" in lbl for lbl in labels), labels


def test_the_kind_a_request_carries_wins_over_the_flags(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _body({}, x_time={"kind": "date", "pattern": "DD.MM.YYYY"})
    labels = _labels(_axes(monkeypatch, body))
    assert labels and all(lbl.startswith("01.03.2026") for lbl in labels), labels


def test_a_clock_column_picked_as_x_draws_a_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _body({}, x_time={"kind": "time"})
    body["dataset"]["values"] = [[3600.0 * (9 + i), 20.0 + i] for i in range(6)]
    labels = _labels(_axes(monkeypatch, body))
    assert labels and all(":" in lbl and "2026" not in lbl for lbl in labels), labels


def test_a_number_column_and_an_explicit_format_are_unchanged(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert not any("2026" in lbl for lbl in _labels(_axes(monkeypatch, _body({}))))
    fixed = _body({"time_columns": {"Stamp": "datetime"}}, x_fmt={"mode": "fixed", "digits": 0})
    assert not any("2026-" in lbl for lbl in _labels(_axes(monkeypatch, fixed)))


def test_the_rule() -> None:
    labels = ["Stamp", "Temp"]
    meta = {"time_columns": {"Stamp": "datetime", "At": "clock"}, "time_is_clock": True}
    assert x_time_kind(meta, 0, labels) == "date"
    assert x_time_kind(meta, "At", labels) == "time"
    assert x_time_kind(meta, 1, labels) is None
    assert x_time_kind(meta, None, labels) == "time"
    assert x_time_kind({}, 0, labels, {"kind": "date"}) == "date"
    assert x_time_kind({}, 7, labels) is None and x_time_kind({}, True, labels) is None


def test_a_date_or_clock_x_title_has_no_seconds_unit(monkeypatch: pytest.MonkeyPatch) -> None:
    from quantized.calc.axis_categories import XAxisKind
    from quantized.routes.export_figures_xtime import x_title_unit

    assert x_title_unit(XAxisKind(is_clock=True), "s") == ""
    assert x_title_unit(XAxisKind(is_datetime=True), "s") == ""
    assert x_title_unit(XAxisKind(is_clock=True), "ms") == "ms"
    assert x_title_unit(XAxisKind(), "s") == "s"  # a plain number line keeps it
    body = _body({"time_is_clock": True, "x_column_unit": "s"})
    body["x_key"] = None
    body["dataset"]["time"] = [3600.0 * (9 + i) for i in range(6)]
    assert _axes(monkeypatch, body).get_xlabel() in ("x", "x ()", "")
