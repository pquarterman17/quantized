"""The subset range of the peak and curve tools (range-peaks, owner decision 2026-11-29), pinned.

The frontend sends only the rows a range keeps (excluded rows stay out). The fixture
tests/fixtures/wire/range_peaks.json, asserted by the vitest of each tool through its window, holds
numpy's answer on exactly those rows; here the backend is shown to agree on the same rows:

* Baseline: the straight-line baseline of the subset is ``numpy.polyfit`` (degree 1) of the
  subset, and differs from the whole data's;
* Curve measurements: the level crossing of the subset is numpy's sign change plus linear
  interpolation between the subset's two neighbouring points, and differs from the whole data's
  (the excluded row sits inside the crossing's segment).
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "range_peaks.json"
FX = json.loads(FIXTURE.read_text(encoding="utf-8"))
X, Y = np.asarray(FX["x"]), np.asarray(FX["y"])
ROWS = FX["subsetRows"]


def test_the_fixture_is_the_range_minus_the_excluded_rows() -> None:
    span = range(FX["rangeFrom"], FX["rangeTo"] + 1)
    wanted = [r for r in span if r not in FX["excludedRows"]]
    assert ROWS == wanted
    coef = np.polyfit(X[ROWS], Y[ROWS], 1)
    assert FX["fit"] == pytest.approx(np.polyval(coef, X[ROWS]).tolist(), abs=1e-12)
    residual = (Y[ROWS] - np.polyval(coef, X[ROWS])).tolist()
    assert FX["subtracted"] == pytest.approx(residual, abs=1e-12)


def _linear_baseline(x: np.ndarray, y: np.ndarray) -> list[float]:
    body = {
        "x": x.tolist(),
        "y": y.tolist(),
        "x_min": float(x.min()),
        "x_max": float(x.max()),
        "order": 1,
    }
    return client.post("/api/baseline/region", json=body).json()["background"]


def test_baseline_over_a_range_is_numpy_polyfit_on_the_same_rows() -> None:
    got = _linear_baseline(X[ROWS], Y[ROWS])
    assert got == pytest.approx(FX["fit"], abs=1e-9)
    whole = _linear_baseline(X, Y)
    assert whole == pytest.approx(FX["wholeFit"], abs=1e-9)
    # a subset is not the whole
    assert not np.allclose(np.asarray(whole)[ROWS], FX["fit"], atol=1e-3)


def _crossings(x: np.ndarray, y: np.ndarray) -> list[dict[str, float | str]]:
    body = {"x": x.tolist(), "y": y.tolist(), "level": FX["level"]}
    reply = client.post("/api/curve-measure/level-crossings", json=body)
    return reply.json()["crossings"]


def test_level_crossing_over_a_range_is_numpy_on_the_same_rows() -> None:
    got = _crossings(X[ROWS], Y[ROWS])
    assert [c["direction"] for c in got] == [c["direction"] for c in FX["crossings"]]
    assert [c["x"] for c in got] == pytest.approx([c["x"] for c in FX["crossings"]], abs=1e-9)
    whole = _crossings(X, Y)
    expected_whole = [c["x"] for c in FX["wholeCrossings"]]
    assert [c["x"] for c in whole] == pytest.approx(expected_whole, abs=1e-9)
    assert abs(whole[0]["x"] - got[0]["x"]) > 1e-3  # the excluded row changes the interpolation


def test_baseline_without_a_range_leaves_the_excluded_row_out() -> None:
    """Owner decision 2026-11-29: excluded rows are always left out, with or without a range."""
    view = FX["viewRows"]
    assert len(view) == len(X) - len(FX["excludedRows"])
    coef = np.polyfit(X[view], Y[view], 1)
    assert FX["viewFit"] == pytest.approx(np.polyval(coef, X[view]).tolist(), abs=1e-12)
    got = _linear_baseline(X[view], Y[view])
    assert got == pytest.approx(FX["viewFit"], abs=1e-9)
    # keeping the excluded row changes the line (it is not the same fit)
    assert not np.allclose(np.asarray(FX["wholeFit"])[view], FX["viewFit"], atol=1e-6)
