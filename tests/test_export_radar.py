"""The radar chart -- screen == export, the BACKEND half.

``frontend/src/lib/radarOptionsFixture.test.ts`` pins, per case, the request the Stage's
export commands send, beside where the CANVAS puts every vertex (unit disk, x right, y down),
the runs it draws, the spoke names and the tick labels. Here every drawn vertex must land where
the canvas put it, a missing cell must break the line, and the texts must be the ones the
canvas writes. Also the hand-computed place rule and the refusals.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.projections.polar import PolarAxes

from quantized.app import app
from quantized.calc.figure_radar import places_of, runs, wrap_name
from quantized.calc.figure_render import render_scope

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "radar_options.json"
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
        centre = ax.transData.transform((0.0, 0.0))
        rim = ax.transData.transform((0.0, 1.0))
        px, py = ax.transData.transform((theta, r))
    radius = float(np.hypot(*(rim - centre)))
    return (px - centre[0]) / radius, -(py - centre[1]) / radius


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_every_vertex_lands_where_the_canvas_draws_it(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    ax = _axes(monkeypatch, case["request"])
    want: list[tuple[float, float]] = []
    for pts, curve_runs in zip(case["points"], case["runs"], strict=True):
        for run in curve_runs:
            seq = run["spokes"] + ([run["spokes"][0]] if run["closed"] else [])
            want += [tuple(pts[k]) for k in seq]
    got: list[tuple[float, float]] = []
    for line in ax.get_lines():
        theta, r = line.get_data()
        # the web (rings, spokes) is grey; the curves carry the series colours
        if line.get_gid() == "radar-web":
            continue
        got += [_unit_disk(ax, float(t), float(v)) for t, v in zip(theta, r, strict=True)]
    assert len(got) == len(want)
    assert np.array(got) == pytest.approx(np.array(want), abs=1e-6)


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_names_and_tick_labels_are_the_canvas_texts(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    ax = _axes(monkeypatch, case["request"])
    texts = [t.get_text() for t in ax.texts]
    for lines in case["names"]:
        assert "\n".join(lines) in texts
    assert [wrap_name(n) for n in case["request"]["polar"]["radar"]["names"]] == case["names"]
    for labels in case["ring_labels"]:
        for text in labels:
            assert text in texts
    assert [t.get_text().replace(chr(10), " ") for t in ax.figure.legends[0].get_texts()] == (
        case["request"]["polar"]["radar"]["curve_names"]
    )


def test_a_missing_cell_is_a_gap_never_a_zero() -> None:
    scales = [(0.0, 10.0)] * 5
    assert places_of([1.0, float("nan"), 5.0, 10.0, 20.0], scales) == [0.1, None, 0.5, 1.0, 1.0]
    assert runs([0.1, None, 0.5, 1.0, 1.0]) == [([2, 3, 4, 0], False)]  # the wrap joins the ends
    assert runs([0.1, 0.2, 0.3]) == [([0, 1, 2], True)]
    assert runs([None, None]) == []


def test_a_long_name_is_wrapped_never_cut() -> None:
    assert wrap_name("Magnetic anisotropy energy density") == [
        "Magnetic",
        "anisotropy energy",
        "density",
    ]
    assert wrap_name("Supercalifragilisticexpialidocious") == ["Supercalifragilisticexpialidocious"]


def _body() -> dict[str, Any]:
    return json.loads(json.dumps(CASES[0]["request"]))


@pytest.mark.parametrize(
    "edit",
    [
        lambda r: r.update(
            spoke_deg=r["spoke_deg"][:2], scales=r["scales"][:2], names=r["names"][:2]
        ),
        lambda r: r.update(scales=r["scales"][:-1]),
        lambda r: r.update(rings=0),
        lambda r: r.update(curve_names=["only one"]),
        lambda r: r.update(scales=[[1.0, 1.0]] * len(r["scales"])),
        lambda r: r.update(ring_labels=[["a"]], label_spokes=[0]),
    ],
)
def test_a_wire_that_cannot_be_drawn_is_refused(edit: Any) -> None:
    body = _body()
    edit(body["polar"]["radar"])
    assert client.post("/api/export/figure", json=body).status_code == 422


def test_xy_only_fields_are_refused_beside_a_radar_chart() -> None:
    body = _body()
    body["x_log"] = True
    assert client.post("/api/export/figure", json=body).status_code == 422
