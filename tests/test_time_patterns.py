"""A date or time-of-day column's own display pattern on an axis, agreeing with the screen.

``tests/fixtures/wire/time_patterns.json`` is written by the screen's vitest
(``frontend/src/lib/timeTickLabels.test.ts``); the export's twin (``calc/time_patterns.py``,
wired by ``calc/figure_ticks``) must give the same text for the same value, and the same blank
for a label that repeats the one before it. Synthetic data only.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_ticks import axis_tick_formatter
from quantized.calc.time_patterns import format_time_cell

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "time_patterns.json").read_text("utf8")
)
client = TestClient(app)


@pytest.mark.parametrize("case", FIXTURE["cells"], ids=lambda c: f"{c['kind']} {c['pattern']}")
def test_cells_match_screen(case: dict[str, Any]) -> None:
    got = [format_time_cell(float(v), case["kind"], case["pattern"]) for v in case["values"]]
    assert got == case["labels"]


@pytest.mark.parametrize("case", FIXTURE["ticks"], ids=lambda c: c["name"])
def test_tick_labels_match_screen(case: dict[str, Any]) -> None:
    mode = "date" if case["kind"] == "date" else "clock"
    fmt = {"mode": mode, "digits": 2, "timeKind": case["kind"], "timePattern": case["pattern"]}
    f = axis_tick_formatter(fmt)
    assert f is not None

    class _Axis:
        def get_majorticklocs(self) -> list[float]:
            return [float(t) for t in case["ticks"]]

    f.axis = _Axis()  # type: ignore[assignment]
    got = [f(float(t)) for t in case["ticks"]]
    assert got == case["labels"]
    assert [f(float(t)) for t in reversed(case["ticks"])] == list(reversed(case["labels"]))


def test_unknown_pattern_keeps_the_automatic_formatter() -> None:
    fmt = {"mode": "date", "digits": 2, "timeKind": "date", "timePattern": "DD MMMM YYYY"}
    f = axis_tick_formatter(fmt)
    assert f is not None and f.text(0.0, 86400.0) == "1970-01-01"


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


def test_the_export_route_reads_the_column_pattern(monkeypatch: pytest.MonkeyPatch) -> None:
    t0 = 1772366400.0  # 2026-03-01 12:00 UTC
    body = {
        "dataset": {
            "time": [float(i) for i in range(6)],
            "values": [[t0 + 86400.0 * i, 20.0 + i] for i in range(6)],
            "labels": ["Stamp", "Temp"],
            "units": ["", "C"],
            "metadata": {},
        },
        "x_key": 0,
        "y_keys": [1],
        "fmt": "svg",
        "x_time": {"kind": "date", "pattern": "DD.MM.YYYY"},
    }
    ax = _axes(monkeypatch, body)
    ax.figure.canvas.draw()
    labels = [t.get_text() for t in ax.get_xticklabels() if t.get_text()]
    ok = all(len(x) == 10 and x[2] == "." and x.endswith(".2026") for x in labels)
    assert labels and ok, labels


def test_am_pm_clock_labels_do_not_touch() -> None:
    """The clock step knows the pattern's width: "11:00 AM" labels keep a gap in the export."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    from quantized.calc.figure_ticks import apply_tick_formats

    fig, ax = plt.subplots(figsize=(4.0, 3.0), dpi=100)
    ax.plot([8 * 3600.0, 16 * 3600.0], [0, 1])
    fmt = {"mode": "clock", "digits": 2, "timeKind": "time", "timePattern": "h:MM AM/PM"}
    apply_tick_formats(ax, fmt, None)
    fig.canvas.draw()
    boxes = [
        t.get_window_extent() for t in ax.get_xticklabels() if t.get_text() and t.get_visible()
    ]
    assert len(boxes) >= 2
    gaps = [b.x0 - a.x1 for a, b in zip(boxes, boxes[1:], strict=False)]
    assert min(gaps) >= 6, gaps
