"""Rows left out of a scan (excluded, filtered) must not make the peak search invent candidates.

The finder works in sample space; a deleted row is a double step, and on smooth noise-free
data that was reported as a candidate "750936 sigma above its surroundings" beside the gap
(``peak_gaps.fill_gaps`` closes it). On noisy data the gap must change nothing: the peaks
and the candidates are those of the same rows posted with the others deleted, and match the
scan that never had the rows left out.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from _per_test_rng import per_test_rng
from quantized.app import app
from quantized.calc.peak_gaps import fill_gaps
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.calc.peaks import find_peaks_robust

client = TestClient(app)
RNG = per_test_rng(41)
X = np.linspace(10.0, 80.0, 701)


def _keep(*rows: int, block: tuple[int, int] | None = None) -> np.ndarray:
    keep = np.ones(X.size, dtype=bool)
    keep[list(rows)] = False
    if block:
        keep[block[0] : block[1]] = False
    return keep


@pytest.mark.parametrize("rows", [(350,), (100,), (20, 300, 301, 650)])
def test_a_parabola_with_rows_left_out_has_no_candidate(rows: tuple[int, ...]) -> None:
    y = 1000 + 40 * X + 0.5 * (X - 45) ** 2
    k = _keep(*rows)
    dropped: list[dict[str, Any]] = []
    peaks, bg = find_peaks_robust(X[k], y[k], strict_prominence=True, dropped=dropped)
    assert peaks == [] and dropped == []
    assert bg.shape == (int(k.sum()),)  # the background comes back at the scan's own rows
    peaks, _, rejected = find_xrd_peaks(X[k], y[k], ka2=None, wavelength=1.5406, info={})
    assert peaks == [] and rejected == []


def test_an_excluded_block_is_closed_too() -> None:
    y = 1000 + 40 * X + 0.5 * (X - 45) ** 2
    k = _keep(block=(200, 230))
    dropped: list[dict[str, Any]] = []
    peaks, _ = find_peaks_robust(X[k], y[k], strict_prominence=True, dropped=dropped)
    assert peaks == [] and dropped == []


def test_fill_gaps_reads_a_curve_back_closely_and_leaves_a_gapless_scan_alone() -> None:
    y = 3.0 + 2.0 * X + 0.25 * X**2
    k = _keep(350, 351, block=(500, 505))
    grid = fill_gaps(X[k], y[k])
    assert grid is not None
    xg, yg, own = grid
    assert xg.size == X.size and np.allclose(xg, X)
    assert np.allclose(yg, y, rtol=1e-4)
    line = fill_gaps(X[k], 5.0 + 3.0 * X[k])
    assert line is not None and np.allclose(line[1], 5.0 + 3.0 * X, rtol=1e-12)  # a line: exact
    assert np.array_equal(xg[own], X[k])
    assert fill_gaps(X, y) is None
    # a variable-step scan is not a scan with gaps
    xv = np.cumsum(np.r_[0.01, np.linspace(0.01, 0.2, 300)])
    assert fill_gaps(xv, xv * 2) is None


def _noisy() -> np.ndarray:
    lines = [(900, 30, 0.15), (500, 52, 0.2), (1400, 66, 0.15)]
    peaks = sum(a * np.exp(-0.5 * ((X - c) / w) ** 2) for a, c, w in lines)
    return np.asarray(300 + 4 * X + peaks + RNG.normal(0, 6.0, X.size), dtype=float)


def _find(path: str, body: dict[str, Any]) -> dict[str, Any]:
    r = client.post(path, json=body)
    assert r.status_code == 200, r.text
    j = r.json()
    return {
        "peaks": [(round(p["center"], 6), round(p["height"], 6)) for p in j["peaks"]],
        "rejected": [
            (q["kind"], round(q["center"], 6), q["reason"]) for q in j.get("rejected", [])
        ],
    }


def _runs(keep: np.ndarray) -> list[list[int]]:
    runs: list[list[int]] = []
    for i in np.flatnonzero(keep).tolist():
        if runs and runs[-1][0] + runs[-1][1] == i:
            runs[-1][1] += 1
        else:
            runs.append([i, 1])
    return runs


@pytest.mark.parametrize("path", ["/api/peaks/find-xrd", "/api/peaks/find"])
@pytest.mark.parametrize("rows", [[350], [80, 340, 341, 600], list(range(300, 330))])
def test_noisy_scan_with_excluded_spike_rows_matches_the_rows_deleted(
    path: str, rows: list[int],
) -> None:
    clean = _noisy()
    spiked = clean.copy()
    spiked[rows] = 1e5
    keep = np.ones(X.size, dtype=bool)
    keep[rows] = False
    ds = {"time": X.tolist(), "values": [[v] for v in spiked], "labels": ["I"],
          "units": ["c"], "metadata": {}}
    by_rows = _find(path, {"dataset": ds, "x_channel": -1, "y_channel": 0, "rows": _runs(keep)})
    deleted = _find(path, {"x": X[keep].tolist(), "y": spiked[keep].tolist()})
    assert by_rows == deleted
    # the scan that never had the rows left out gives the same peaks (the data differ by a
    # few samples only), and no candidate that one does not have
    whole = _find(path, {"x": X.tolist(), "y": clean.tolist()})
    assert len(by_rows["peaks"]) == len(whole["peaks"])
    for (c1, _), (c2, _) in zip(by_rows["peaks"], whole["peaks"], strict=True):
        assert abs(c1 - c2) < 0.05
    assert len(by_rows["rejected"]) <= len(whole["rejected"])
