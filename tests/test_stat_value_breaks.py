"""Value-axis breaks of the half violin, paired and vertical lollipop plots (item 51).

The Axis dialog's Y breaks elide a stretch of the plot's Y axis; the statistics plots read the
same rows. The oracle for every position is written out here from the definition (the kept
coordinate plus the gap, a fraction of the broken axis), not taken from ``calc.axis_breaks``.
The matplotlib figure is read back through ``ax.transData`` and compared with the wire fixture
``tests/fixtures/wire/stat_value_breaks.json`` the canvas is pinned to
(``Stage/statValueBreaks.test.ts``).
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.app import app
from quantized.calc.figure_dist3 import draw_dist3_panel
from quantized.calc.statplots_breaks import breaks_apply, value_axis, value_position, value_ticks

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "stat_value_breaks.json"
CASES: dict[str, Any] = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]
NAMES = ["lollipopBroken", "pairedBroken", "halfBroken"]
URL = "/api/export/statplot-figure"


def _fraction(v: float, breaks: list[list[float]], gap: float, d0: float, d1: float) -> float:
    """The definition: slide every value down by the stretches elided below it, add the gap for
    each break passed (linearly across a break), and take the fraction of the whole axis."""

    def pos(x: float) -> float:
        out = x
        for lo, hi in breaks:
            out -= min(max(x - lo, 0.0), hi - lo)
            out += gap * min(max((x - lo) / (hi - lo), 0.0), 1.0)
        return out

    return (pos(v) - pos(d0)) / (pos(d1) - pos(d0))


def _drawn(name: str) -> Any:
    req = CASES[name]["request"]
    fig = Figure(figsize=(6, 4))
    FigureCanvasAgg(fig)
    ax = fig.subplots()
    draw_dist3_panel(ax, req["kind"], req["data"], req["labels"], req["dist3"], None, 1.0)
    fig.canvas.draw()
    return ax


def _axes_fraction(ax: Any, ys: list[float]) -> np.ndarray:
    """Where each data y sits along the drawn axes, 0 at its bottom edge and 1 at its top."""
    pts = np.column_stack([np.zeros(len(ys)), ys])
    disp = ax.transData.transform(pts)[:, 1]
    box = ax.get_window_extent()
    return np.asarray((disp - box.y0) / box.height)


@pytest.mark.parametrize("name", NAMES)
def test_axis_matches_the_definition(name: str) -> None:
    case = CASES[name]
    ax = value_axis(case["request"]["dist3"]["breaks"], case["geometry"]["y_domain"])
    assert ax is not None
    d0, d1 = case["geometry"]["y_domain"]
    assert ax["domain"] == pytest.approx([d0, d1])
    kept = (d1 - d0) - sum(hi - lo for lo, hi in ax["breaks"])  # the one break lies inside
    assert ax["gap"] == pytest.approx(0.04 * kept, rel=1e-12)  # a fixed share of the kept span
    probes = np.linspace(d0, d1, 41)
    got = [value_position(ax, float(v)) for v in probes]
    want = [_fraction(float(v), ax["breaks"], ax["gap"], d0, d1) for v in probes]
    np.testing.assert_allclose(got, want, rtol=0, atol=1e-12)
    assert value_position(ax, d0) == pytest.approx(0.0, abs=1e-12)
    assert value_position(ax, d1) == pytest.approx(1.0, abs=1e-12)
    assert not any(lo <= t <= hi for t in value_ticks(ax) for lo, hi in ax["breaks"])


@pytest.mark.parametrize("name", NAMES)
def test_fixture_is_what_the_calc_modules_say(name: str) -> None:
    case = CASES[name]
    ax = value_axis(case["request"]["dist3"]["breaks"], case["geometry"]["y_domain"])
    assert ax is not None
    for k in ("gap", "lo", "hi"):
        assert case["axis"][k] == pytest.approx(ax[k], rel=1e-12)
    np.testing.assert_allclose(case["ticks"], value_ticks(ax), rtol=0, atol=1e-12)


def test_export_places_the_lollipop_dots_and_whiskers_at_the_fixture_fractions() -> None:
    case = CASES["lollipopBroken"]
    ax = _drawn("lollipopBroken")
    dots = next(c for c in ax.collections if c.get_gid() == "lolli-dots")
    ys = [float(p[1]) for p in dots.get_offsets()]
    np.testing.assert_allclose(_axes_fraction(ax, ys), case["dots"], rtol=0, atol=1e-9)
    whisk = next(c for c in ax.collections if c.get_gid() == "lolli-whiskers")
    ends = [[float(p[1]) for p in seg] for seg in whisk.get_segments()]
    np.testing.assert_allclose(
        [_axes_fraction(ax, e) for e in ends], case["whiskers"], rtol=0, atol=1e-9
    )


def test_export_places_the_paired_points_and_means_at_the_fixture_fractions() -> None:
    case = CASES["pairedBroken"]
    ax = _drawn("pairedBroken")
    for side in ("before", "after"):
        pts = next(c for c in ax.collections if c.get_gid() == f"paired-{side}")
        ys = [float(p[1]) for p in pts.get_offsets()]
        np.testing.assert_allclose(_axes_fraction(ax, ys), case[side], rtol=0, atol=1e-9)
    ys = [m[k] for m in case["geometry"]["means"] for k in ("lo", "mean", "hi")]
    np.testing.assert_allclose(
        _axes_fraction(ax, ys), [f for row in case["means"] for f in row], rtol=0, atol=1e-9
    )


def test_export_places_the_violin_outline_at_the_fixture_fractions() -> None:
    case = CASES["halfBroken"]
    ax = _drawn("halfBroken")
    for k, want in enumerate(case["lines"]):
        line = next(ln for ln in ax.lines if ln.get_gid() == f"sv-line-{k}")
        ys = [float(p[1]) for p in line.get_xydata()]
        np.testing.assert_allclose(_axes_fraction(ax, ys), want, rtol=0, atol=1e-9)


@pytest.mark.parametrize("name", NAMES)
def test_export_ticks_and_marks(name: str) -> None:
    case = CASES[name]
    ax = _drawn(name)
    lo, hi = ax.get_ylim()
    assert [lo, hi] == pytest.approx(case["geometry"]["y_domain"])  # the plot's own domain is kept
    ticks = [float(t) for t in ax.yaxis.get_majorticklocs() if lo - 1e-9 <= t <= hi + 1e-9]
    np.testing.assert_allclose(ticks, case["ticks"], rtol=0, atol=1e-9)
    marks = [ln for ln in ax.lines if ln.get_label() == "_axis_break"]
    assert len(marks) == len(case["request"]["dist3"]["breaks"])


def test_a_plain_figure_is_untouched() -> None:
    req = CASES["lollipopBroken"]["request"]
    plain = {k: v for k, v in req["dist3"].items() if k != "breaks"}
    fig = Figure()
    FigureCanvasAgg(fig)
    ax = fig.subplots()
    draw_dist3_panel(ax, "lollipop", req["data"], req["labels"], plain, None, 1.0)
    assert ax.get_yscale() == "linear"
    assert not any(ln.get_label() == "_axis_break" for ln in ax.lines)


def test_refusal_is_one_predicate_for_the_screen_and_the_export() -> None:
    assert breaks_apply("sideviolin", {}) and breaks_apply("paired", {})
    assert breaks_apply("lollipop", {}) and breaks_apply("lollipop", {"horizontal": False})
    assert not breaks_apply("lollipop", {"horizontal": True})
    assert not breaks_apply("histogram", {}) and not breaks_apply("ridgeline", {})
    req = CASES["lollipopBroken"]["request"]
    horiz = {**req["dist3"], "horizontal": True}
    ax = Figure().subplots()
    with pytest.raises(ValueError, match="numeric Y axis"):
        draw_dist3_panel(ax, "lollipop", req["data"], req["labels"], horiz, None, 1.0)
    r = client.post(URL, json={**req, "dist3": horiz})
    assert r.status_code == 422 and "numeric Y axis" in r.text


def test_value_axis_refuses_a_degenerate_request() -> None:
    assert value_axis([], [0.0, 1.0]) is None
    assert value_axis([[2.0, 1.0]], [0.0, 3.0]) is None  # lo >= hi is dropped, never repaired
    assert value_axis([[1.0, 2.0]], [1.0, 1.0]) is None  # no span


@pytest.mark.parametrize("name", NAMES)
def test_export_route_renders_and_validates(name: str) -> None:
    req = CASES[name]["request"]
    r = client.post(URL, json=req)
    assert r.status_code == 200, r.text
    assert sum(1 for _ in ET.fromstring(r.text).iter()) > 10

    def code(breaks: Any) -> int:
        body = {**req, "dist3": {**req["dist3"], "breaks": breaks}}
        return client.post(URL, json=body).status_code

    assert code([[1.0, 5.0], [4.0, 9.0]]) == 422  # overlapping
    assert code([[float(i * 10), float(i * 10 + 1)] for i in range(5)]) == 422  # more than four
    assert code([[5.0, 1.0]]) == 422  # lo >= hi
    assert code([[1.0, "nan"]]) == 422
