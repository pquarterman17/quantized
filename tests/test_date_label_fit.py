"""Readable labels on a date axis, agreeing with the screen (``calc/date_label_fit.py``).

``tests/fixtures/wire/date_labels.json`` is written by the screen's vitest
(``frontend/src/lib/dateLabelFit.test.ts``); the export's twin must give the same text for the same
ticks. Synthetic data only.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.date_label_fit import fit_date_labels

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "date_labels.json").read_text("utf8")
)
CHAR = 7.0
DAY = 86400.0


@pytest.mark.parametrize("case", FIXTURE, ids=lambda c: c["name"])
def test_labels_match_the_screen(case: dict[str, Any]) -> None:
    t0 = case["ticks"][0]
    got = fit_date_labels(
        case["ticks"],
        [x or None for x in case["full"]],
        case["auto"],
        lambda s: len(s) * CHAR,
        lambda t: (t - t0) / DAY * case["px_per_day"],
        CHAR,
        span=tuple(case["span"]) if case.get("span") else None,
    )
    assert got == case["labels"]


# ---- on a real matplotlib axis ----------------------------------------------------------------


def _drawn(lo: float, hi: float, step_days: float | None, width_in: float = 6.0, **fmt: Any):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.ticker import MultipleLocator

    from quantized.calc.figure_ticks import apply_tick_formats

    fig, ax = plt.subplots(figsize=(width_in, 3), dpi=100)
    ax.plot([lo, hi], [0, 1])
    ax.set_xlim(lo, hi)
    apply_tick_formats(ax, {"mode": "date", "digits": 2, **fmt}, None)
    if step_days:
        ax.xaxis.set_major_locator(MultipleLocator(step_days * DAY))
    fig.canvas.draw()
    texts = [t for t in ax.get_xticklabels() if t.get_text()]
    marks = sum(lo <= t <= hi for t in ax.get_xticks())  # the ticks in view
    boxes = [t.get_window_extent(fig.canvas.get_renderer()) for t in texts]
    return [t.get_text() for t in texts], marks, boxes, ax, fig


def _touching(boxes: list[Any]) -> bool:
    return any(a.x1 > b.x0 for a, b in zip(boxes, boxes[1:], strict=False))


JAN1 = 1767225600.0  # 2026-01-01


def test_the_export_labels_of_a_dense_step_do_not_touch_and_keep_every_tick_mark() -> None:
    labels, marks, boxes, _ax, fig = _drawn(JAN1, JAN1 + 30 * DAY, 2)
    assert marks >= 15 and len(labels) < marks  # every tick stays, some text is dropped
    assert not _touching(boxes)
    assert labels[0] == "2026-01-01"  # the year, on the first label
    assert sum(len(x) > 5 for x in labels) <= 2  # the year only on the first and where it changes
    fig.clf()


def test_zoomed_in_the_same_axis_gets_more_text_back() -> None:
    wide, _m, _b, _a, f1 = _drawn(JAN1, JAN1 + 30 * DAY, 2)
    near, _m2, boxes, _a2, f2 = _drawn(JAN1, JAN1 + 8 * DAY, 2)
    assert len(near) >= 4 and not _touching(boxes)  # 4 ticks over the same width: all labelled
    f1.clf()
    f2.clf()
    assert len(wide) < 15


def test_a_labelled_axis_that_fits_is_left_as_it_is() -> None:
    labels, marks, _b, _a, fig = _drawn(JAN1, JAN1 + 400 * DAY, 100)
    assert len(labels) == marks and labels[0].count("-") == 2  # the ISO form, nothing dropped
    fig.clf()


def test_a_chosen_pattern_is_thinned_never_reworded() -> None:
    labels, marks, boxes, _a, fig = _drawn(
        JAN1, JAN1 + 30 * DAY, 2, timeKind="date", timePattern="DD.MM.YYYY"
    )
    assert len(labels) < marks and not _touching(boxes)
    assert all(len(x) == 10 and x[2] == "." for x in labels)
    fig.clf()


def test_a_numeric_axis_is_not_touched() -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    from quantized.calc.figure_ticks import apply_tick_formats

    fig, ax = plt.subplots()
    ax.plot([0, 1000], [0, 1])
    apply_tick_formats(ax, {"mode": "fixed", "digits": 1}, None)
    fig.canvas.draw()
    shown = [t.get_text() for t in ax.get_xticklabels() if t.get_text()]
    assert shown[1:4] == ["0.0", "200.0", "400.0"]
    fig.clf()
