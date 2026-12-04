"""Connect kinds (plan item 55): screen == export, the BACKEND half.

``frontend/src/lib/connectCurveFixture.test.ts`` records in ``connect_paths.json`` the curve the
canvas draws for every connect kind over a set of data shapes (gaps, a missing X, unsorted and
repeated X, a descending X, log-spaced X, short runs). Here the export's curve must reproduce the
same points within a small tolerance, be checked against scipy independently, and every kind must
draw end to end through the real route.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_connect import (
    SPLINE_MAX_ROWS,
    SUBSTEPS,
    connect_dense,
    connect_refusal,
)

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "connect_paths.json"
DOC = json.loads(FIXTURE.read_text("utf-8"))
CASES = DOC["cases"]


def _arr(v: list[float | None]) -> np.ndarray:
    return np.array([math.nan if t is None else t for t in v], dtype=float)


def test_substeps_agree() -> None:
    assert DOC["substeps"] == SUBSTEPS


@pytest.mark.parametrize("case", CASES, ids=[f"{c['kind']}: {c['shape']}" for c in CASES])
def test_dense_curve_matches_the_canvas(case: dict[str, Any]) -> None:
    x, y = _arr(case["x"]), _arr(case["y"])
    assert connect_refusal(case["kind"], x, y) == case["refusal"]
    got = connect_dense(case["kind"], x, y)
    want = case["dense"]
    if want is None:
        assert got is None
        return
    assert got is not None
    gx, gy, knots = got
    np.testing.assert_allclose(gx, _arr(want["x"]), rtol=1e-9, atol=1e-9, equal_nan=True)
    np.testing.assert_allclose(gy, _arr(want["y"]), rtol=1e-9, atol=1e-9, equal_nan=True)
    assert knots == want["knots"]


def test_bspline_equals_scipy_bspline() -> None:
    """The B-spline is the uniform cubic B-spline over the tripled-end control points."""
    from scipy.interpolate import BSpline

    x = np.array([0.0, 1.0, 2.5, 3.0, 4.0, 6.0])
    y = np.array([0.0, 2.0, 1.0, 3.0, 2.5, 0.5])
    got = connect_dense("bspline", x, y)
    assert got is not None

    def pad(v: np.ndarray) -> np.ndarray:
        return np.concatenate((v[:1], v[:1], v, v[-1:], v[-1:]))

    qx, qy = pad(x), pad(y)
    knots = np.arange(len(qx) + 4, dtype=float)
    u = 3 + np.arange(len(got[0])) / SUBSTEPS
    np.testing.assert_allclose(got[0], BSpline(knots, qx, 3)(u), atol=1e-12)
    np.testing.assert_allclose(got[1], BSpline(knots, qy, 3)(u), atol=1e-12)
    assert (got[0][0], got[1][0]) == (0.0, 0.0)
    assert got[0][-1] == pytest.approx(6.0) and got[1][-1] == pytest.approx(0.5)


def test_monotone_never_leaves_the_data_range() -> None:
    x = np.arange(6.0)
    y = np.array([0.0, 0.0, 0.0, 10.0, 10.0, 10.0])
    got = connect_dense("monotone", x, y)
    assert got is not None
    assert got[1].min() >= -1e-12 and got[1].max() <= 10 + 1e-12


def test_segments_group_by_row_index() -> None:
    got = connect_dense("segments3", np.arange(7.0), np.array([0, 1, np.nan, 3, 4, 5, 6.0]))
    assert got is not None
    np.testing.assert_array_equal(got[0], [0, 1, np.nan, 3, 4, 5, np.nan, 6])


def test_fitted_kinds_are_refused_above_the_cap() -> None:
    n = SPLINE_MAX_ROWS + 1
    x = np.arange(float(n))
    assert connect_refusal("spline", x, x) == "long"
    assert connect_refusal("bspline", x, x) == "long"
    assert connect_refusal("segments2", x, x) is None


def _post(connect: str, x: list[float], y: list[float], **extra: Any) -> Any:
    body = {
        "dataset": {
            "time": x, "values": [[v] for v in y], "labels": ["Y"], "units": [""], "metadata": {},
        },
        "x_key": None, "y_keys": [0],
        "series_styles": [{"connect": connect, "marker": True, **extra}],
    }
    return client.post("/api/export/figure", json=body)


@pytest.mark.parametrize("kind", ["spline", "monotone", "bspline", "segments2", "segments3"])
def test_every_kind_exports_through_the_route(kind: str) -> None:
    r = _post(kind, [0, 1, 2, 3, 4, 5], [0, 1, 0.5, 2, 1.5, 3])
    assert r.status_code == 200, r.text
    assert r.content.startswith(b"%PDF")
