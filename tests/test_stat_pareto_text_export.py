"""The Stat Pareto at the text sizes an Origin page states (F-995), through the export route.

The Stage writes a page's tick, axis-title and plot-title sizes into the same fields the popups
edit (``frontend/src/lib/originStatText.ts``), so the export receives ``stat_axes.tickPx`` /
``titlePx`` and the plot title's ``text_fonts``. What an export must then do is what this file
measures on the laid-out figure: no text cut by the page edge or standing on another text or
a frame, and the names under the bars laid out over the size they are DRAWN at (they were planned
at the default size and touched at a larger one). The picture of every case was looked at
(2026-12-12, 6 x 4 in): the ceilings of ``originStatText`` are the largest sizes at which eight
names stay apart.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import matplotlib
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402

matplotlib.use("Agg")
client = TestClient(app)
SIDE = {
    "lim": None,
    "reversed": False,
    "scale": "linear",
    "step": None,
    "minor": 0,
    "fmt": None,
    "title": "",
    "titleStyle": "",
    "grid": None,
}
LABELS = [
    "Shelf life",
    "Additives",
    "Safety",
    "Package",
    "Bacteria",
    "Pesticide",
    "Raw material",
    "Other",
]
COUNTS = [33, 24, 12, 9, 6, 5, 3, 8]


def _body(tick: int | None, title: int | None, head: int | None) -> dict[str, Any]:
    body: dict[str, Any] = {
        "kind": "pareto",
        "data": COUNTS,
        "labels": LABELS,
        "fmt": "png",
        "dpi": 100,
        "x_label": "",
        "y_label": "Count",
        "filename": "p",
        "title": "Causes of complaints",
        "dist3": {
            "type": "pareto",
            "count": False,
            "value_label": "Count",
            "right_label": "Cumulative Frequency",
            "keep_order": True,
            "centred": True,
            "right_max": 110,
        },
        "stat_axes": {"x": SIDE, "y": SIDE, "frame": None, "tickPx": tick, "titlePx": title},
    }
    if head is not None:
        body["text_fonts"] = {"title": {"size": head * 0.75}}  # points
    return body


def _render(tick: int | None, title: int | None, head: int | None) -> Any:
    with to.capture() as caught:
        assert (
            client.post("/api/export/statplot-figure", json=_body(tick, title, head)).status_code
            == 200
        )
    ((fig, tight),) = caught
    return fig, tight


# the page's defaults; Origin's 22 / 24 / 30 pt page held at the ceilings; a tiny page; a huge one
CASES = [(None, None, None), (22, 28, 35), (20, 23, None), (8, 9, 10), (22, 28, 36)]


@pytest.mark.parametrize(("tick", "title", "head"), CASES)
def test_no_text_is_cut_or_stands_on_another(
    tick: int | None, title: int | None, head: int | None
) -> None:
    fig, tight = _render(tick, title, head)
    report = to.analyse(fig, tight=tight)
    assert [h.cause for h in report.hits] == []
    width, height = (v * 72.0 for v in fig.get_size_inches())
    for box in report.boxes:
        assert -0.5 <= box.x0 and box.x1 <= width + 0.5, box
        assert -0.5 <= box.y0 and box.y1 <= height + 0.5, box


def test_the_drawn_sizes_are_the_requested_ones() -> None:
    fig, _tight = _render(22, 28, 35)
    ax = fig.axes[0]
    assert {round(t.get_fontsize(), 2) for t in ax.get_yticklabels()} == {16.5}
    assert round(ax.yaxis.label.get_fontsize(), 2) == 21.0
    assert round(fig.axes[1].yaxis.label.get_fontsize(), 2) == 21.0  # the right axis' title
    assert {round(t.get_fontsize(), 2) for t in fig.axes[1].get_yticklabels()} == {16.5}
    assert round(ax.title.get_fontsize(), 2) == 26.25


def test_the_names_are_laid_out_over_the_size_they_are_drawn_at() -> None:
    small, _ = _render(None, None, None)
    big, _ = _render(36, 36, 36)
    turn = lambda f: {t.get_rotation() for t in f.axes[0].get_xticklabels()}  # noqa: E731
    assert turn(small) == {45.0}
    assert turn(big) == {90.0}  # 45-degree lines of 27 pt text would touch: planned again at 27 pt
