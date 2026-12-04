"""The Smith chart -- screen == export, the BACKEND half.

``frontend/src/lib/smithOptionsFixture.test.ts`` pins, per case, the request the Stage's export
commands send, beside where the CANVAS puts every point (unit disk, x right, y down; null where
nothing is drawn). Here every drawn point must land where the canvas put it, a missing cell and a
point outside the unit circle must break the line, and the grid, the labels and the caption must
be the ones sent. Also the independent hand-computed values and the refusals.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.axes import Axes
from matplotlib.patches import Arc, Circle

from quantized.app import app
from quantized.calc.figure_smith import runs

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "smith_options.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


def _axes(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Axes:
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


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_every_drawn_point_lands_where_the_canvas_draws_it(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    ax = _axes(monkeypatch, case["request"])
    want: list[tuple[float, float]] = []
    for run in runs([None if p is None else (p[0], -p[1]) for p in case["points"]]):
        want += run
    got: list[tuple[float, float]] = []
    for line in ax.get_lines():
        if line.get_gid() == "smith-trace":
            xs, ys = line.get_data()
            got += list(zip(map(float, xs), map(float, ys), strict=True))
    # the canvas writes y down; the data are y up
    assert np.array(got) == pytest.approx(np.array(want).reshape(-1, 2), abs=1e-9)
    assert len(got) == sum(p is not None for p in case["points"])


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_grid_labels_and_caption_are_the_ones_sent(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    smith = case["request"]["polar"]["smith"]
    ax = _axes(monkeypatch, case["request"])
    if case["request"]["polar"]["grid"]:
        circles = [p for p in ax.patches if isinstance(p, Circle) and p.get_gid() == "smith-web"]
        assert len(circles) == len(smith["circles"]) + 1  # and the rim
        arcs = [p for p in ax.patches if isinstance(p, Arc)]
        assert len(arcs) == len(smith["arcs"])
    texts = [t.get_text() for t in ax.texts]
    for label in smith["labels"]:
        assert label["text"].replace("\u2212", "\u2212") in texts
    for pl in smith["point_labels"]:
        assert pl["text"] in texts
    fig_text = "\n".join(t.get_text() for t in ax.figure.texts)
    assert smith["caption"] in fig_text
    if smith["note"]:
        assert smith["note"] in fig_text


def test_a_point_outside_the_unit_circle_is_not_drawn_and_the_wire_refuses_one() -> None:
    body = json.loads(json.dumps(CASES[0]["request"]))
    body["polar"]["smith"]["gamma"][0] = [1.2, 0.0]
    assert client.post("/api/export/figure", json=body).status_code == 422


def test_hand_computed_gamma_points_are_where_the_chart_puts_them(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """z = 1, 0, 2, 1 + j, 0.5 - 0.5j give 0, -1, 1/3, 0.2 + 0.4j, -0.2 - 0.4j (the first case)."""
    case = CASES[0]
    ax = _axes(monkeypatch, case["request"])
    (line,) = [ln for ln in ax.get_lines() if ln.get_gid() == "smith-trace"]
    xs, ys = line.get_data()
    got = np.column_stack([xs, ys])
    want = np.array([[0, 0], [-1, 0], [1 / 3, 0], [0.2, 0.4], [-0.2, -0.4]])
    assert got == pytest.approx(want, abs=1e-12)


def test_the_gap_runs() -> None:
    assert runs([(0.1, 0.0), None, (0.2, 0.0), (0.3, 0.0), None]) == [
        [(0.1, 0.0)],
        [(0.2, 0.0), (0.3, 0.0)],
    ]
    assert runs([None]) == []


@pytest.mark.parametrize(
    "edit",
    [
        lambda s: s.update(gamma=[]),
        lambda s: s.update(circles=[{"cx": 0, "cy": 0, "r": 0}]),
        lambda s: s.update(labels=[{"x": 0, "y": 0, "text": "a", "ha": "up"}]),
    ],
)
def test_a_wire_that_cannot_be_drawn_is_refused(edit: Any) -> None:
    body = json.loads(json.dumps(CASES[0]["request"]))
    edit(body["polar"]["smith"])
    assert client.post("/api/export/figure", json=body).status_code == 422


def test_xy_only_fields_are_refused_beside_a_smith_chart() -> None:
    body = json.loads(json.dumps(CASES[0]["request"]))
    body["y_log"] = True
    assert client.post("/api/export/figure", json=body).status_code == 422


@pytest.mark.parametrize("case", CASES[:2], ids=[c["name"] for c in CASES[:2]])
def test_the_markers_are_the_size_the_setting_says_in_points(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    """1 screen px reads as 1 export pt: marker_size is points, as the canvas draws it in px."""
    want = case["request"]["series_styles"][0]["marker_size"]
    ax = _axes(monkeypatch, case["request"])
    marked = [
        ln
        for ln in ax.get_lines()
        if ln.get_gid() == "smith-trace" and ln.get_marker() not in (None, "None", "")
    ]
    assert marked
    assert all(ln.get_markersize() == pytest.approx(want) for ln in marked)


def test_the_rim_is_not_cut_by_the_axes_box(monkeypatch: pytest.MonkeyPatch) -> None:
    ax = _axes(monkeypatch, CASES[0]["request"])
    lo, hi = ax.get_xlim()
    assert lo < -1.0 < 1.0 < hi
    lo, hi = ax.get_ylim()
    assert lo < -1.0 < 1.0 < hi


def test_the_title_stands_clear_of_the_top_rim_label(monkeypatch: pytest.MonkeyPatch) -> None:
    body = json.loads(json.dumps(CASES[0]["request"]))
    body["title"] = "Antenna input"
    ax = _axes(monkeypatch, body)
    fig = ax.figure
    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    title = ax.title.get_window_extent(renderer)
    top = [t for t in ax.texts if t.get_text() == "+j1"][0].get_window_extent(renderer)
    assert title.y0 >= top.y1 - 1e-6


@pytest.mark.parametrize("case", CASES[:2], ids=[c["name"] for c in CASES[:2]])
def test_every_drawn_arc_runs_from_the_rim_to_the_pole_of_its_grid(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    """Impedance: the pole is +1; admittance: -1. Both ends on the rim or at the pole."""
    admittance = "admittance" in case["name"]
    pole = -1.0 if admittance else 1.0
    ax = _axes(monkeypatch, case["request"])
    arcs = [p for p in ax.patches if isinstance(p, Arc)]
    assert len(arcs) == 10
    for a in arcs:
        (cx, cy), r = a.center, a.width / 2
        ends = [
            (cx + r * np.cos(np.radians(t)), cy + r * np.sin(np.radians(t)))
            for t in (a.theta1, a.theta2)
        ]
        at_pole = [e for e in ends if abs(e[0] - pole) < 1e-9 and abs(e[1]) < 1e-9]
        on_rim = [e for e in ends if abs(np.hypot(*e) - 1) < 1e-9 and e not in at_pole]
        assert len(at_pole) == 1
        assert len(on_rim) == 1
        mid = np.radians((a.theta1 + a.theta2) / 2)
        assert np.hypot(cx + r * np.cos(mid), cy + r * np.sin(mid)) < 1.0
