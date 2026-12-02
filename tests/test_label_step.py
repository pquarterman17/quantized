"""The category-label thinning rule (``calc.figure_label_step``), against the shared wire
fixture and through the real Pareto and bar exports: which names show, and that the title
says some are hidden."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import pytest

from quantized.calc.figure_label_step import (
    category_label_plan,
    category_label_step,
    hinted_label,
    thinned,
    with_label_hint,
)

matplotlib.use("Agg")

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_label_step.json").read_text(
        encoding="utf-8"
    )
)
LINE_H = FIX["line_h"]


@pytest.mark.parametrize("c", FIX["steps"])
def test_step_matches_the_wire_fixture(c: dict[str, Any]) -> None:
    assert category_label_step(c["rotation"], c["widest"], c["pitch"], LINE_H) == c["step"]


@pytest.mark.parametrize("c", FIX["plans"])
def test_plan_matches_the_wire_fixture(c: dict[str, Any]) -> None:
    assert category_label_plan(c["widest"], c["pitch"], LINE_H) == (c["rotation"], c["step"])


@pytest.mark.parametrize("c", FIX["hints"])
def test_hint_matches_the_wire_fixture(c: dict[str, Any]) -> None:
    assert with_label_hint(c["caption"], c["step"]) == c["text"]


@pytest.mark.parametrize("c", FIX["shown"])
def test_shown_indices_match_the_wire_fixture(c: dict[str, Any]) -> None:
    kept = [i for i, s in enumerate(thinned([str(i) for i in range(c["count"])], c["step"])) if s]
    assert kept == c["indices"]


def _render_pareto(n: int, width_in: float | None = None) -> Any:
    import matplotlib.pyplot as plt

    from quantized.calc.figure_dist3 import draw_dist3_panel

    names = [f"C{i + 1:02d}" for i in range(n)]
    rows = [nm for i, nm in enumerate(names) for _ in range(max(1, round(60 / (i + 1))))]
    fig, ax = plt.subplots(figsize=(width_in or 6.4, 4.0))
    draw_dist3_panel(ax, "pareto", [], rows, {"type": "pareto", "count": True}, None, 1.0)
    fig.canvas.draw()
    return fig, ax, names


def test_a_thirty_category_pareto_never_overlaps_and_says_what_is_hidden() -> None:
    fig, ax, names = _render_pareto(30, 4.0)
    shown = [t for t in ax.get_xticklabels() if t.get_text()]
    assert 0 < len(shown) < 30
    assert ax.get_xticklabels()[0].get_text() == names[0]  # the first label always shows
    assert hinted_label(ax, "cat").startswith("cat · 1 in ")
    renderer = fig.canvas.get_renderer()
    boxes = sorted((t.get_window_extent(renderer) for t in shown), key=lambda b: b.x0)
    assert all(a.x1 <= b.x0 + 0.5 for a, b in zip(boxes, boxes[1:], strict=False))  # none touch


def test_few_categories_keep_their_layout_and_get_no_hint() -> None:
    fig, ax, names = _render_pareto(5)
    assert [t.get_text() for t in ax.get_xticklabels()] == names
    assert {t.get_rotation() for t in ax.get_xticklabels()} == {0.0}
    assert hinted_label(ax, "cat") == "cat"
    fig, ax, names = _render_pareto(8)  # beyond six names that fit: the legacy 45 degrees
    assert [t.get_text() for t in ax.get_xticklabels()] == names
    assert {t.get_rotation() for t in ax.get_xticklabels()} == {45.0}


def test_the_shared_category_axis_thins_turned_labels_in_narrow_slots() -> None:
    import matplotlib.pyplot as plt

    from quantized.calc.figure_category_axis import style_category_axis

    labels = [f"group {i}" for i in range(60)]
    fig, ax = plt.subplots(figsize=(3.0, 3.0))
    ax.set_xlim(-0.5, 59.5)
    style_category_axis(ax, list(range(60)), labels, rotation=90)
    fig.canvas.draw()
    texts = [t.get_text() for t in ax.get_xticklabels()]
    step = sum(1 for _ in texts) // max(1, sum(1 for t in texts if t))
    assert step > 1 and texts[0] == "group 0" and texts[step] == f"group {step}"
    assert all(t == "" for i, t in enumerate(texts) if i % step)
    assert hinted_label(ax, "x") == f"x · 1 in {step} labels shown"
    fig2, ax2 = plt.subplots(figsize=(8.0, 3.0))
    style_category_axis(ax2, list(range(6)), labels[:6], rotation=90)
    assert [t.get_text() for t in ax2.get_xticklabels()] == labels[:6]  # room: nothing hidden
    assert hinted_label(ax2, "x") == "x"
