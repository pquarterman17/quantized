"""Per-curve offset and factor -- screen == export, the BACKEND half.

``frontend/src/lib/curveOffsetsWireFixture.test.ts`` builds the export request and the points
each drawn curve puts on the canvas from one view and pins both as
``tests/fixtures/wire/curve_offsets.json``. This posts the request to the real route and reads
every matplotlib line back.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.plot_curve_offsets import apply_curve_offsets, resolve_curve_offsets

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "curve_offsets.json"


def _cases() -> list[dict[str, Any]]:
    return list(json.loads(FIXTURE.read_text(encoding="utf-8")))


def _rendered(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def _points(line: Any) -> tuple[list[float], list[float]]:
    x = np.asarray(line.get_xdata(), dtype=float)
    y = np.asarray(line.get_ydata(), dtype=float)
    keep = np.isfinite(x) & np.isfinite(y)
    return x[keep].tolist(), y[keep].tolist()


@pytest.mark.parametrize("case", _cases(), ids=lambda c: c["name"])
def test_each_curve_draws_the_screens_points(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    assert case["request"]["curve_offsets"]  # the field really is on the wire
    lines = _rendered(monkeypatch, case["request"]).axes[0].get_lines()
    drawn = [_points(line) for line in lines]
    for (x, y), want in zip(drawn, case["screen"], strict=True):
        assert x == pytest.approx(want["x"], abs=1e-9)
        assert y == pytest.approx(want["y"], abs=1e-9)


def test_no_offsets_is_a_pass_through() -> None:
    x = np.array([1.0, 2.0])
    series = [("a", np.array([1.0, 2.0]))]
    assert apply_curve_offsets(x, series, None, None, None)[0] is x
    assert apply_curve_offsets(x, series, None, None, [{"y_factor": 1}])[0] is x
    assert resolve_curve_offsets([{"y_factor": 0, "x_offset": float("nan")}], 1) is None


def test_a_flipped_curve_swaps_its_error_halves_and_scales_them() -> None:
    x = np.array([1.0, 2.0])
    spans = [{"y": {"plus": [1.0, 1.0], "minus": [0.5, 0.5]}}]
    _, _, _, out = apply_curve_offsets(
        x, [("a", np.array([1.0, 2.0]))], None, spans, [{"y_factor": -2}]
    )
    assert out is not None and out[0] is not None
    assert out[0]["y"] == {"plus": [1.0, 1.0], "minus": [2.0, 2.0]}


def test_x_factor_scales_x_error_spans_and_blocks() -> None:
    x = np.array([1.0, 2.0])
    series = [("a", np.array([5.0, 6.0])), ("b", np.array([7.0, 8.0]))]
    spans = [{"x": {"plus": [1.0, 1.0]}}, None]
    ox, oseries, _, ospans = apply_curve_offsets(
        x, series, None, spans, [{"x_factor": 2}, {"x_offset": 10}]
    )
    assert ox.tolist() == [2.0, 4.0, 11.0, 12.0]
    assert np.isnan(oseries[0][1][2]) and oseries[1][1][3] == 8.0
    assert ospans is not None and ospans[0] is not None
    assert ospans[0]["x"]["plus"][:2] == [2.0, 2.0]


def _ys(ax: Any) -> set[float]:
    """Every y coordinate any line or collection of ``ax`` holds (rounded)."""
    out: set[float] = set()
    for ln in ax.lines:
        y = np.asarray(ln.get_ydata(), dtype=float)
        out.update(round(float(v), 6) for v in y if np.isfinite(v))
    for col in ax.collections:
        for seg in getattr(col, "get_segments", lambda: [])():
            out.update(round(float(v), 6) for v in np.asarray(seg)[:, 1])
    return out


def test_drop_lines_and_rug_of_a_shifted_curve_sit_at_the_shifted_place(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    req = {**_cases()[0]["request"]}
    styles = [dict(s) for s in req["series_styles"]]
    styles[0].update({"drop_lines": "y", "rug": "y"})
    req["series_styles"] = styles
    req["curve_offsets"] = [{"y_factor": 2, "y_offset": 5}, None]  # A is drawn at 7, 9, 11
    fig = _rendered(monkeypatch, req)
    ys = _ys(fig.axes[0])
    assert {7.0, 9.0, 11.0} <= ys  # the curve and its drop lines end at the drawn values
    assert not ({1.0, 2.0, 3.0} & ys)  # nothing is left at the true place


def test_a_curve_on_the_top_x_axis_reads_back_at_its_top_position_and_the_axis_labels_agree(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The flagged curve's line sits at x = (v - shift) / factor and the top axis shows v there."""
    data = {
        "time": [10.0, 20.0, 30.0],
        "values": [[1.0, 10.0], [2.0, 20.0], [3.0, 30.0]],
        "labels": ["A", "B"],
        "units": ["", ""],
        "metadata": {},
    }
    top = {"kind": "linear", "factor": 2, "shift": 10, "own": True}
    body = {
        "dataset": data,
        "fmt": "svg",
        "x_fmt": {"mode": "auto", "digits": 2, "top": top},
        "curve_offsets": [{}, {"x_factor": 0.5, "x_offset": -5.0}],
    }
    fig = _rendered(monkeypatch, body)
    lines = [
        ln
        for ax in fig.axes
        for ln in ax.get_lines()
        if _points(ln)[0] in ([0.0, 5.0, 10.0], [10.0, 20.0, 30.0])
    ]
    xs = sorted(_points(ln)[0] for ln in lines)
    assert xs[0] == pytest.approx([0.0, 5.0, 10.0])  # B: top values 10, 20, 30
    assert xs[1] == pytest.approx([10.0, 20.0, 30.0])  # A stays on the bottom axis
    from quantized.calc.axis_top import top_forward

    assert top_forward(top, 5.0) == pytest.approx(20.0)  # the top axis reads B's value there
