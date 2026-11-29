"""A LINE plot's broken Y axis names the plotted values drawn inside an elided stretch.

The Stat plots do it since #1269; the line plot now asks the same predicate
(``calc.axis_break_cut.cut_note``) about every drawn series point and every error-bar end
(``calc.figure_cut_note``). The export carries the sentence as a one-line footnote; nothing is
moved or hidden. The counts and notes in ``tests/fixtures/wire/line_value_cut.json`` are counted
by hand in each case's ``why``; the canvas half (``Stage/lineCutNote.test.ts``) reads the same file.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.figure import Figure

from quantized.app import app
from quantized.calc.figure import render_figure
from quantized.calc.figure_cut_note import apply_line_cut_note
from quantized.calc.figure_footer import footer_band
from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_point_label_place import footnote

client = TestClient(app)
CASES: list[dict[str, Any]] = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "line_value_cut.json").read_text("utf-8")
)["cases"]
NAMES = [c["name"] for c in CASES]
MARK = "elided stretch"


def _num(raw: list[Any]) -> np.ndarray:
    return np.array([np.nan if v is None else v for v in raw], dtype=float)


def _args(case: dict[str, Any]) -> dict[str, Any]:
    """``render_figure`` arguments for a fixture case."""
    series = [(f"s{i}", _num(s["y"])) for i, s in enumerate(case["series"])]
    spans = [
        {"y": {"plus": s.get("plus", []), "minus": s.get("minus", [])}} if "plus" in s else None
        for s in case["series"]
    ]
    styles = [{"analysis_overlay": True} if s.get("overlay") else None for s in case["series"]]
    return {
        "x": _num(case["x"]),
        "series": series,
        "fmt": "svg",
        "y_fmt": {"mode": "auto", "digits": 2, "breaks": case["breaks"]},
        "error_spans": spans if any(spans) else None,
        "series_styles": styles if any(styles) else None,
    }


def _svg(case: dict[str, Any], **extra: Any) -> str:
    args = _args(case)
    x = args.pop("x")
    return render_figure(x, args.pop("series"), **args, **extra).decode("utf-8")


def _note_in(svg: str) -> str | None:
    found = re.findall(r">([^<>]*elided stretch[^<>]*)<", svg)
    return found[0] if found else None


@pytest.mark.parametrize("name", NAMES)
def test_the_flat_plot_footnote_is_the_fixture_note(name: str) -> None:
    case = next(c for c in CASES if c["name"] == name)
    assert _note_in(_svg(case)) == case["note"]


@pytest.mark.parametrize("name", [n for n in NAMES if "no x" not in n and "blank" not in n])
def test_an_x_break_figure_says_it_once_over_every_panel(name: str) -> None:
    case = next(c for c in CASES if c["name"] == name)
    # a break in the middle of the x axis that drops no row: both panels draw, the note is one line
    svg = _svg(case, overrides={"x_breaks": [[0.25, 0.75]]})
    assert svg.count(MARK) <= 1
    assert _note_in(svg) == case["note"]


def test_no_y_break_no_note_and_a_log_axis_has_none() -> None:
    case = CASES[0]
    args = _args(case)
    x, series = args.pop("x"), args.pop("series")
    args["y_fmt"] = {"mode": "auto", "digits": 2}
    assert MARK not in render_figure(x, series, **args).decode()
    args["y_fmt"] = {"mode": "auto", "digits": 2, "breaks": [[10, 100]]}
    assert MARK not in render_figure(x, series, y_scale="log", **args).decode()
    args["y_fmt"] = {"breaks": [[100, 10]]}  # a reversed pair is no break
    assert MARK not in render_figure(x, series, **args).decode()


def test_the_value_is_neither_moved_nor_hidden() -> None:
    """The note is text only: the drawn line carries the same y data with and without it."""
    x = np.arange(4.0)
    y = np.array([1.0, 20.0, 50.0, 150.0])
    drawn: list[list[float]] = []
    import matplotlib.figure

    real = matplotlib.figure.Figure.savefig

    def capture(self: Any, *a: Any, **kw: Any) -> None:
        drawn.append(list(self.axes[0].lines[0].get_ydata()))
        real(self, *a, **kw)

    matplotlib.figure.Figure.savefig = capture  # type: ignore[method-assign]
    try:
        with_note = render_figure(
            x, [("a", y)], fmt="svg", y_fmt={"mode": "auto", "breaks": [[10, 100]]}
        ).decode()
    finally:
        matplotlib.figure.Figure.savefig = real  # type: ignore[method-assign]
    assert _note_in(with_note) is not None
    assert drawn == [[1.0, 20.0, 50.0, 150.0]]


def test_through_the_route() -> None:
    body = {
        "dataset": {
            "time": [0.0, 1.0, 2.0, 3.0],
            "values": [[1.0], [20.0], [50.0], [150.0]],
            "labels": ["y"], "units": [""], "metadata": {},
        },
        "y_keys": [0], "fmt": "svg",
        "y_fmt": {"mode": "auto", "digits": 2, "breaks": [[10, 100]]},
    }
    r = client.post("/api/export/figure", json=body)
    assert r.status_code == 200, r.text
    assert _note_in(r.text) == (
        "2 plotted values lie inside an elided stretch: drawn in the break gap, not to scale"
    )
    body["y_fmt"] = {"mode": "auto", "digits": 2, "breaks": [[200, 300]]}
    assert MARK not in client.post("/api/export/figure", json=body).text


def _fig() -> Any:
    fig = Figure(figsize=(6, 4))
    ax = fig.subplots()
    ax.plot([0, 1, 2], [1, 20, 150])
    return fig, ax


def test_two_footers_take_two_lines_and_the_band_grows() -> None:
    fig, ax = _fig()
    first = footnote(ax, "a point-label note")
    one_line = footer_band(fig)
    note = apply_line_cut_note(
        ax, [0, 1, 2], [("a", [1.0, 20.0, 150.0])], None, None, {"breaks": [[10, 100]]}, "linear"
    )
    assert note is not None
    texts = [t for t in fig.texts if t.get_text()]
    assert len(texts) == 2
    assert first is not None and texts[0].get_position()[1] < texts[1].get_position()[1]
    assert footer_band(fig) > one_line


def test_each_panel_of_a_page_keeps_its_own_note_on_its_own_line() -> None:
    brk = {"mode": "auto", "digits": 2, "breaks": [[10, 100]]}
    x = np.arange(4.0)
    panels = [
        PagePanel(x=x, series=[("a", np.array([1.0, 20.0, 50.0, 150.0]))], row=0, col=0, y_fmt=brk),
        PagePanel(x=x, series=[("b", np.array([1.0, 20.0, 5.0, 150.0]))], row=0, col=1, y_fmt=brk),
    ]
    svg = render_figure_page(panels, rows=1, cols=2, fmt="svg").decode()
    notes = re.findall(r">([^<>]*elided stretch[^<>]*)<", svg)
    assert sorted(n.split(" ")[0] for n in notes) == ["1", "2"]
