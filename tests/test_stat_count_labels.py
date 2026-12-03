"""The ``n=K`` captions of a box axis do not touch (wave 45, ``stat-page-text``)."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure_count_labels import count_step, thinned_counts  # noqa: E402
from quantized.calc.figure_group_notes import annotate_top_counts  # noqa: E402

_FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "stat_count_step.json"
WIRE = json.loads(_FIXTURE.read_text())


@pytest.mark.parametrize("case", WIRE["cases"])
def test_count_step_matches_the_wire_fixture(case: dict[str, float]) -> None:
    assert count_step(case["widest"], case["pitch"], case["gap"]) == case["step"]


def _top_labels(n: int, width_in: float) -> tuple[list[str], list[tuple[float, float]]]:
    fig, ax = plt.subplots(figsize=(width_in, 3))
    ticks = list(range(n))
    ax.set_xlim(-0.5, n - 0.5)
    counts = [2795, 2408, 2102] * (n // 3)
    captions = thinned_counts(ax, [f"n={c}" for c in counts])
    annotate_top_counts(ax, ticks, counts, captions)
    fig.canvas.draw()
    sec = ax.child_axes[0]
    renderer = fig.canvas.get_renderer()
    labels = [t.get_text() for t in sec.xaxis.get_ticklabels()]
    spans = [
        (b.x0, b.x1)
        for t in sec.xaxis.get_ticklabels()
        if t.get_text()
        for b in [t.get_window_extent(renderer)]
    ]
    plt.close(fig)
    return labels, spans


def test_fifteen_captions_on_a_narrow_axis_are_thinned_and_none_touch() -> None:
    labels, spans = _top_labels(15, 6.0)
    shown = [s for s in labels if s]
    assert 0 < len(shown) < 15
    assert shown[0] == "n=2795"  # the first is always kept
    spans.sort()
    assert all(b[0] >= a[1] for a, b in zip(spans, spans[1:], strict=False))


def test_a_roomy_axis_keeps_every_caption() -> None:
    labels, _ = _top_labels(3, 8.0)
    assert labels == ["n=2795", "n=2408", "n=2102"]


def test_thinned_counts_keeps_a_single_label() -> None:
    fig, ax = plt.subplots()
    assert thinned_counts(ax, ["n=5"]) == ["n=5"]
    plt.close(fig)
