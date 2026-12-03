"""A step line is drawn run by run, as the screen draws it (tests/fixtures/wire/step_runs.json).

The export of a centred step stopped at the last midpoint when empty rows (or a gap) followed the
data: the falcon ``fig_data`` lines ended at 22.5 and the last marker at 23 stood alone.
The vertices
are read from the drawn artist, in data coordinates, through the real export route.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.cbook import STEP_LOOKUP_MAP

from quantized.app import app
from quantized.calc.figure_step import steps_mid_runs

client = TestClient(app)
FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "step_runs.json").read_text(encoding="utf-8")
)
CASES = FIXTURE["cases"]
MODES = ("post", "pre", "mid")


def _nan(v: list[float | None]) -> list[float]:
    return [float("nan") if a is None else a for a in v]


def _polylines(line: Any) -> list[list[list[float]]]:
    """The drawn path split at its NaN vertices, repeated vertices dropped."""
    runs: list[list[list[float]]] = []
    cur: list[list[float]] = []
    # the path Line2D.recache builds for its drawstyle (the draw rebuilds the plain one for markers)
    xs, ys = STEP_LOOKUP_MAP[line.get_drawstyle()](*line.get_xydata().T)
    for px, py in zip(xs, ys, strict=True):
        if not (np.isfinite(px) and np.isfinite(py)):
            if cur:
                runs.append(cur)
            cur = []
        elif not cur or cur[-1] != [px, py]:
            cur.append([float(px), float(py)])
    if cur:
        runs.append(cur)
    return runs


def _drawn(monkeypatch: pytest.MonkeyPatch, case: dict[str, Any], mode: str) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    body = {
        "dataset": {
            "time": case["x"],
            "values": [[v] for v in case["y"]],
            "labels": ["A"],
            "units": [""],
            "metadata": {},
        },
        "y_keys": [0],
        "x_scale": case.get("x_scale", "linear"),
        "y_scale": case.get("y_scale", "linear"),
        "fmt": "svg",
        "series_styles": [{"color": "#0000ff", "width": 1.5, "step": mode, "marker": True}],
        "overrides": {"legend": {"show": False}},
        "filename": "step",
    }
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    (line,) = [
        ln
        for ax in kept[-1].axes
        for ln in ax.get_lines()
        if not str(ln.get_label()).startswith("_")
    ]
    return line


@pytest.mark.parametrize("mode", MODES)
@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_export_draws_each_run_to_its_last_point(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any], mode: str
) -> None:
    line = _drawn(monkeypatch, case, mode)
    got = _polylines(line)
    want = case["runs"][mode]
    if want is None:  # uPlot's own shape across a gap (the fixture's rule): not pinned
        pytest.skip("not pinned across a gap")
    # an isolated point is a one-vertex run: the marker draws it, the line has nothing to join
    assert len(got) == len(want), (got, want)
    for g, w in zip(got, want, strict=True):
        np.testing.assert_allclose(g, w, rtol=1e-9, atol=1e-12)
    # the markers stay on the rows: the line's own data is not padded or reordered
    assert len(line.get_xdata()) == len(case["x"])


def test_centred_step_reaches_the_last_point_when_empty_rows_follow() -> None:
    xs, ys = steps_mid_runs(_nan([0, 1, 2, 3, None, None]), _nan([1, 3, 2, 4, None, None]))
    live = np.isfinite(xs)
    assert xs[live][-1] == 3 and ys[live][-1] == 4  # matplotlib's steps-mid ended at 2.5


def test_centred_step_matches_matplotlib_when_nothing_is_missing() -> None:
    from matplotlib.cbook import pts_to_midstep

    x = np.array([0.0, 1.0, 2.5, 3.0, 7.0])
    y = np.array([1.0, -2.0, 3.0, 0.5, 9.0])
    got = steps_mid_runs(x, y)
    want = pts_to_midstep(x, y)
    np.testing.assert_allclose(got[0], want[0])
    np.testing.assert_allclose(got[1], want[1])


def test_step_wire_fixture_still_covers_the_edge_it_exists_for() -> None:
    names = " ".join(c["name"] for c in CASES)
    assert "empty rows" in names and "gap" in names and "log x" in names
    tail = next(c for c in CASES if "empty rows" in c["name"])
    assert tail["x"][-1] is None and tail["runs"]["mid"][0][-1] == [3, 4]


def _fill_vertices(monkeypatch: pytest.MonkeyPatch, step: str | None) -> np.ndarray:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    style: dict[str, Any] = {"color": "#0000ff", "width": 1.5, "fill": "under"}
    if step:
        style["step"] = step
    body = {
        "dataset": {
            "time": [0, 1, 2],
            "values": [[1], [3], [2]],
            "labels": ["A"],
            "units": [""],
            "metadata": {},
        },
        "y_keys": [0],
        "fmt": "svg",
        "series_styles": [style],
        "overrides": {"legend": {"show": False}},
        "filename": "step",
    }
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    (poly,) = [c for ax in kept[-1].axes for c in ax.collections]
    return np.asarray(poly.get_paths()[0].vertices)


def _risers(v: np.ndarray) -> list[float]:
    """The x where the fill's top edge has a riser: two vertices above zero, one x, two heights."""
    up = v[v[:, 1] > 0]
    return [
        x
        for x in sorted({float(a) for a in up[:, 0]})
        if len({float(b) for b in up[up[:, 0] == x][:, 1]}) > 1
    ]


@pytest.mark.parametrize("step", ["post", "pre", "mid"])
def test_a_fill_under_a_step_line_follows_the_steps(
    monkeypatch: pytest.MonkeyPatch, step: str
) -> None:
    """uPlot fills under its stepped paths; the export filled under the straight line."""
    assert _risers(_fill_vertices(monkeypatch, None)) == []
    assert _risers(_fill_vertices(monkeypatch, step)) != []
