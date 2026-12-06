"""Screen-vs-export agreement of the axis scale types an Origin import opens (F-831).

``tests/fixtures/wire/scale_types.json`` is built from the REAL matplotlib export: for each wired
type, the view, the major ticks, their text and WHERE ALONG THE AXIS each tick and the first and
last data value sit (0 = left / bottom, 1 = right / top).
``frontend/src/lib/scaleTypesFixture.test.ts``
asserts the canvas computes the same from the same JSON: same direction, same ticks, same text.
Regenerate (only when the contract is meant to change) with::

    uv run python -c "import sys; sys.path.insert(0, 'tests'); \
        import test_axis_scale_types as t; t.write_fixture()"
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.axis_scales import _axis_room_px  # noqa: E402
from quantized.calc.axis_style import apply_axis_style  # noqa: E402
from quantized.calc.figure_scale import apply_axis_scale, drawable_lim  # noqa: E402
from quantized.calc.figure_ticks import apply_tick_formats  # noqa: E402

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "scale_types.json"
REGEN = "regenerate with tests/test_axis_scale_types.py's write_fixture() (module doc)"
AUTO: dict[str, Any] = {"mode": "auto", "digits": 2}
_PCT = [2, 5, 10, 20, 50, 80, 90, 95, 98]

# type (Origin's name), the axis it is on, the app's scale + format, the data and the typed view
CASES: list[dict[str, Any]] = [
    {"type": "reciprocal", "axis": "x", "scale": "reciprocal", "fmt": AUTO,
     "x": [1, 2, 3, 4, 5], "y": [1, 0.5, 1 / 3, 0.25, 0.2], "view": [1, 5]},
    {"type": "reciprocal", "axis": "x", "scale": "reciprocal", "fmt": AUTO,
     "x": [100, 150, 200, 250, 300], "y": [1, 2, 3, 4, 5], "view": [100, 300]},
    {"type": "reciprocal", "axis": "y", "scale": "reciprocal", "fmt": AUTO,
     "x": [1, 2, 3, 4, 5], "y": [2, 4, 5, 8, 10], "view": [2, 10]},
    {"type": "probability", "axis": "y", "scale": "linear", "fmt": {**AUTO, "prob": "percent"},
     "x": list(range(9)), "y": _PCT, "view": [2, 98]},
    {"type": "probit", "axis": "y", "scale": "linear", "fmt": {**AUTO, "prob": "probit"},
     "x": list(range(9)), "y": _PCT, "view": [2, 98]},
    {"type": "logit", "axis": "y", "scale": "linear", "fmt": {**AUTO, "prob": "logit"},
     "x": list(range(9)), "y": _PCT, "view": [2, 98]},
    {"type": "ln", "axis": "y", "scale": "log", "fmt": {**AUTO, "base": "e"},
     "x": list(range(9)), "y": _PCT, "view": [2, 98]},
    {"type": "log2", "axis": "x", "scale": "log", "fmt": {**AUTO, "base": "2"},
     "x": _PCT, "y": list(range(9)), "view": [2, 98]},
    {"type": "probability", "axis": "x", "scale": "linear", "fmt": {**AUTO, "prob": "percent"},
     "x": _PCT, "y": list(range(9)), "view": [2, 98]},
    # the export's own size (6 x 4 in): the same axis is short, 40 and 60 are thinned
    {"type": "probability", "axis": "y", "scale": "linear", "fmt": {**AUTO, "prob": "percent"},
     "x": list(range(9)), "y": _PCT, "view": [2, 98], "figsize": [6, 4]},
    # the same probability Y on a LONG axis (screen-sized): 40 and 60 fit and are drawn; on the
    # export's short default axis they are thinned (one rule, the axis length decides)
    {"type": "probability", "axis": "y", "scale": "linear", "fmt": {**AUTO, "prob": "percent"},
     "x": list(range(9)), "y": _PCT, "view": [2, 98], "figsize": [6.4, 7.5]},
    {"type": "probit", "axis": "y", "scale": "linear", "fmt": {**AUTO, "prob": "probit"},
     "x": list(range(9)), "y": _PCT, "view": [2, 98], "figsize": [6.4, 7.5]},
]


def _r(v: float) -> float | None:
    return float(f"{v:.10g}") if math.isfinite(v) else None


def _fractions(ax: Any, which: str, values: list[float]) -> list[float | None]:
    """Where along the drawn axis (0 left / bottom, 1 right / top) each value sits."""
    out: list[float | None] = []
    for v in values:
        pt = (v, ax.get_ylim()[0]) if which == "x" else (ax.get_xlim()[0], v)
        px = ax.transAxes.inverted().transform(ax.transData.transform(pt))
        out.append(_r(float(px[0] if which == "x" else px[1])))
    return out


def _export_case(case: dict[str, Any]) -> dict[str, Any]:
    fig, ax = plt.subplots(figsize=case.get("figsize"))
    ax.plot(case["x"], case["y"], marker="o")
    which = case["axis"]
    for name in ("x", "y"):
        scale = case["scale"] if name == which else "linear"
        apply_axis_scale(ax, name, scale)
    fmts = {"x": None, "y": None}
    fmts[which] = case["fmt"]
    apply_tick_formats(ax, fmts["x"], fmts["y"])
    lo, hi = drawable_lim(ax, which, float(case["view"][0]), float(case["view"][1]))
    (ax.set_xlim if which == "x" else ax.set_ylim)(lo, hi)
    apply_axis_style(ax, "x", fmts["x"], side="bottom")
    apply_axis_style(ax, "y", fmts["y"], side="left")
    fig.canvas.draw()
    axis = ax.xaxis if which == "x" else ax.yaxis
    vlo, vhi = sorted(axis.get_view_interval())
    tol = (vhi - vlo) * 1e-9
    locs = [float(v) for v in axis.get_major_locator()() if vlo - tol <= v <= vhi + tol]
    labels = list(axis.get_major_formatter().format_ticks(locs))
    data = case[which]
    out = {
        "lim": [_r(vlo), _r(vhi)],
        "ticks": [_r(v) for v in locs],
        "labels": labels,
        "room": _r(_axis_room_px(axis) or 0.0),
        "minor": [_r(v) for v in axis.get_minorticklocs() if vlo - tol <= v <= vhi + tol],
        "tickFractions": _fractions(ax, which, locs),
        "endFractions": _fractions(ax, which, [float(min(data)), float(max(data))]),
    }
    plt.close(fig)
    return out


def _live_fixture() -> dict[str, Any]:
    return {"cases": [{**case, **_export_case(case)} for case in CASES]}


def write_fixture() -> None:
    """Regenerate the committed fixture (module doc)."""
    cases = _live_fixture()["cases"]
    lines = [json.dumps(c, separators=(",", ":"), ensure_ascii=False) for c in cases]
    FIXTURE.write_text('{"cases": [\n  ' + ",\n  ".join(lines) + "\n]}\n", encoding="utf-8")


def test_fixture_matches_the_live_export() -> None:
    assert FIXTURE.exists(), REGEN
    committed = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert committed == json.loads(json.dumps(_live_fixture(), ensure_ascii=False)), REGEN


@pytest.mark.parametrize("case", CASES, ids=lambda c: f"{c['type']}-{c['axis']}-{c['view']}")
def test_every_type_runs_low_to_high_like_the_screen(case: dict[str, Any]) -> None:
    got = _export_case(case)
    lo, hi = got["endFractions"]
    # the axis' low value is at the left / bottom: the direction of every other scale
    assert lo is not None and hi is not None and lo < hi
    assert got["tickFractions"] == sorted(got["tickFractions"])
    # the screen draws grid lines at the major ticks only: no minor ticks or grid on export either
    assert got["minor"] == []


def test_reciprocal_labels_are_the_screens_unpadded_auto_text() -> None:
    got = _export_case(CASES[0])
    assert got["labels"] == ["1", "1.25", "1.67", "2.5", "5"]
