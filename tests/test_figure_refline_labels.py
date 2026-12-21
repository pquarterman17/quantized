"""A reference line's label is in the export as on screen (``calc.figure_refline_labels``; the
canvas half is ``refLabelRows.test.ts``)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.figure import render_figure
from quantized.calc.figure_refline_labels import label_rows

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "refline_label_rows.json").read_text("utf-8")
)


@pytest.mark.parametrize("case", FIX["cases"], ids=[c["name"] for c in FIX["cases"]])
def test_shared_cases(case: dict[str, Any]) -> None:
    blocked = case.get("blocked")
    lines = [tuple(v) for v in case["lines"]]

    def hits(i: int, left: float, row: int) -> bool:
        return any(r == row and left < x1 and x0 < left + lines[i][1] for x0, x1, r in blocked)

    got = label_rows(lines, tuple(FIX["frame"]), FIX["gap"], hits if blocked else None)
    assert [list(p) for p in got] == case["out"]


def _labels(lines: list[dict[str, Any]], **ov: Any) -> tuple[Any, dict[str, Any]]:
    x = [float(v) for v in range(30, 121)]
    with to.capture() as caps:
        assert render_figure(
            x, [("I", [v % 7 for v in x])], fmt="png", overrides={"ref_lines": lines, **ov}
        )
    fig = caps[-1][0]
    rend = fig.canvas.get_renderer()
    ax = fig.axes[0]
    return ax, {t.get_text(): t.get_window_extent(rend) for t in ax.texts}


def _line(value: float, label: str, axis: str = "x") -> dict[str, Any]:
    return {"axis": axis, "value": value, "label": label}


def test_labels_are_drawn_inside_the_frame_and_clear_of_each_other() -> None:
    at = {"(1 1 1)": 43.5, "(2 0 0)": 50.7, "(3 1 1)": 90.4, "(2 2 2)": 95.6, "(4 0 0)": 117.7}
    ax, box = _labels([_line(v, k) for k, v in at.items()])
    assert set(box) == set(at)
    frame = ax.get_window_extent()
    for name, b in box.items():
        assert frame.x0 <= b.x0 and b.x1 <= frame.x1 and b.y1 <= frame.y1, name
        line = ax.transData.transform((at[name], 0))[0]
        assert not b.x0 < line < b.x1, name  # beside its line, not across it
    every = list(box.values())
    assert not any(a.overlaps(b) for i, a in enumerate(every) for b in every[i + 1 :])


def test_a_line_off_the_scale_has_no_label() -> None:
    _, box = _labels([_line(500.0, "far"), _line(60.0, "near")], x_lim=[30, 120])
    assert set(box) == {"near"}


def test_a_flat_line_is_labelled_above_at_the_left() -> None:
    ax, box = _labels([_line(3.0, "limit", "y")])
    line = ax.transData.transform((30, 3.0))[1]
    assert box["limit"].y0 >= line and box["limit"].x0 < ax.get_window_extent().x0 + 20


def test_a_turned_figure_labels_the_lines_as_drawn() -> None:
    ax, box = _labels([_line(60.0, "x60"), _line(3.0, "y3", "y")], exchange_xy=True)
    real = getattr(ax, "real", ax)
    flat = real.transData.transform((0, 60.0))[1]
    stands = real.transData.transform((3.0, 60.0))[0]
    assert box["x60"].y0 >= flat and box["x60"].y0 - flat < 10
    assert box["y3"].x0 > stands and box["y3"].x0 - stands < 10


def test_a_reference_line_counts_as_a_curve_for_the_legend() -> None:
    """The legend's place is chosen by ``curve_hits``: it stood across a dashed line."""
    from matplotlib.transforms import Bbox

    from quantized.calc.figure_curve_hits import curve_hits

    ax, _ = _labels([_line(60.0, "x60")])
    x, top = ax.transData.transform((60.0, 0))[0], ax.get_window_extent().y1
    across = Bbox.from_extents(x - 5, top - 20, x + 5, top - 5)
    beside = Bbox.from_extents(x + 5, top - 20, x + 15, top - 5)
    assert (curve_hits(ax.figure, across), curve_hits(ax.figure, beside)) == (1, 0)
