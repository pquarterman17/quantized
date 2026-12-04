"""The polar options -- screen == export, the BACKEND half.

``frontend/src/lib/polarOptionsFixture.test.ts`` pins, per case, the request the Stage's export
commands send with the options set, beside where the CANVAS draws every point (unit disk, x right,
y down, from ``lib/polarOptions``'s own functions). Here every drawn point must land where the
canvas put it, and the spokes, rings and radius labels must stand where the geometry says. An
untouched request renders the bytes it rendered before the options existed.
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.projections.polar import PolarAxes
from matplotlib.text import Annotation

from quantized.app import app
from quantized.calc.figure_polar import render_polar_figure
from quantized.calc.figure_render import render_scope

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "polar_options.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


def _axes(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> PolarAxes:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    (ax,) = [a for a in kept[-1].axes if isinstance(a, PolarAxes)]
    return ax


def _unit_disk(ax: PolarAxes, theta: float, r: float) -> tuple[float, float]:
    with render_scope():
        centre = ax.transData.transform((0.0, ax.get_rmin()))
        rim = ax.transData.transform((0.0, ax.get_rmax()))
        px, py = ax.transData.transform((theta, r))
    radius = float(np.hypot(*(rim - centre)))
    return (px - centre[0]) / radius, -(py - centre[1]) / radius


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_every_point_lands_where_the_canvas_draws_it(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    ax = _axes(monkeypatch, case["request"])
    (line,) = ax.get_lines()
    theta, r = line.get_data()
    for k, point in enumerate(case["canvas_points"]):
        if point is None:
            assert not np.isfinite(r[k])
            continue
        assert _unit_disk(ax, float(theta[k]), float(r[k])) == pytest.approx(point, abs=1e-6)


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_spokes_rings_and_radius_labels_follow_the_geometry(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    polar = case["request"]["polar"]
    ax = _axes(monkeypatch, case["request"])
    assert (ax.get_rmin(), ax.get_rmax()) == pytest.approx(tuple(polar["r_lim"]))
    assert ax.get_yscale() == polar.get("r_scale", "linear")
    labels = [t.get_text() for t in ax.get_xticklabels()]
    assert labels == [text for _, text in case["spokes"]]
    assert [round(math.degrees(t), 6) for t in ax.get_xticks()] == pytest.approx(
        [d for d, _ in case["spokes"]]
    )
    # the radius labels stand at the screen angle the canvas writes them at ("off": none at all)
    if case["label_at"] is None:
        assert not any(t.get_text() for t in ax.get_yticklabels())
    else:
        x, y = _unit_disk(ax, math.radians(ax.get_rlabel_position()), ax.get_rmax())
        want = math.radians(case["label_at"])
        assert (x, -y) == pytest.approx((math.cos(want), math.sin(want)), abs=1e-6)
    assert all(g.get_visible() == polar["grid"] for g in ax.get_ygridlines())


def _undated(data: bytes) -> bytes:
    """The bytes without the creation date a PDF stamps with the second it was made."""
    return re.sub(rb"/(CreationDate|ModDate) \(D:[^)]*\)", b"", data)


def test_an_untouched_polar_figure_is_byte_identical_to_the_one_before_the_options() -> None:
    """Called bare, or with each new argument at its default, it writes the same bytes."""
    th = np.arange(0, 360, 10.0)
    series = [("a", 1 + th / 90), ("b", 3 - th / 200)]
    for fmt in ("png", "pdf"):
        bare = render_polar_figure(th, series, fmt=fmt)
        same = render_polar_figure(
            th, series, fmt=fmt, zero_deg=None, spoke_step_deg=45.0,
            r_scale="linear", r_label_deg=None,
        )
        assert _undated(bare) == _undated(same)
    # and the Stage's untouched body, which sends none of the new fields, is accepted
    case = CASES[0]["request"]
    keep = ("theta_unit", "theta_direction", "theta_zero", "r_lim", "r_ticks", "grid")
    body = {**case, "polar": {k: v for k, v in case["polar"].items() if k in keep}}
    assert client.post("/api/export/figure", json=body).status_code == 200


@pytest.mark.parametrize(
    "polar",
    [
        {"theta_zero_deg": 360},
        {"theta_zero_deg": -1},
        {"theta_step_deg": 0},
        {"theta_step_deg": 400},
        {"r_scale": "sqrt"},
        {"r_label_deg": "sideways"},
        {"r_scale": "log", "r_lim": [-1.0, 5.0]},
    ],
)
def test_an_option_that_cannot_be_drawn_is_refused(polar: dict[str, Any]) -> None:
    body = {**CASES[0]["request"], "polar": {**CASES[0]["request"]["polar"], **polar}}
    assert client.post("/api/export/figure", json=body).status_code == 422


def test_the_outermost_radius_value_stands_inside_the_circle_when_the_labels_are_moved(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Outside it would stand on the spoke label at the same ray (the canvas draws it inside)."""
    case = next(c for c in CASES if c["name"].startswith("a fixed radius range"))
    ax = _axes(monkeypatch, case["request"])
    rim = case["request"]["polar"]["r_lim"][1]
    # matplotlib's own label of that ring is blanked
    assert not any(t.get_text() == f"{rim:g}" for t in ax.get_yticklabels())
    (note,) = [t for t in ax.texts if isinstance(t, Annotation)]
    assert note.get_text() in {f"{rim:g}", f"{rim:.1f}"} and note.xy[1] == pytest.approx(rim)


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_every_ring_is_labelled_with_its_own_radius(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    """Read by value: matplotlib leaves the ring at the centre out of its ticks, so texts kept as a
    list named every ring with its inner neighbour's value."""
    ax = _axes(monkeypatch, case["request"])
    with render_scope():
        ax.figure.canvas.draw()
        named = [
            (tick.get_loc(), tick.label1.get_text().replace("−", "-"))
            for tick in ax.yaxis.get_major_ticks()
        ]
    read = [(loc, text) for loc, text in named if text]
    assert bool(read) == (case["label_at"] is not None)
    for loc, text in read:
        assert float(text) == pytest.approx(loc, abs=1e-6)
