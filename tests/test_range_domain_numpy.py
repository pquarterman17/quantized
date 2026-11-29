"""The subset range of the domain analyses, pinned against numpy.

The frontend sends each tool the rows of its range only. tests/fixtures/wire/range_domain.json
(shared with the vitest window tests) holds those subset arrays and numpy's own values on exactly
those rows; the backend must report them, and the loop-branch rule must see what the backend sees.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "range_domain.json"
FX = json.loads(FIXTURE.read_text(encoding="utf-8"))


def test_hysteresis_on_the_subset_is_numpy_on_the_same_rows() -> None:
    hy = FX["hysteresis"]
    h = np.asarray(hy["h"])
    keep = [i for i in range(h.size) if hy["xRange"][0] <= h[i] <= hy["xRange"][1]]
    assert keep == hy["subsetRows"]
    body = {"h": hy["subsetH"], "m": hy["subsetM"]}
    got = client.post("/api/magnetometry/hysteresis", json=body).json()
    assert got["HcMean"] == pytest.approx(hy["HcMean"], rel=1e-9)
    assert got["MrMean"] == pytest.approx(hy["MrMean"], rel=1e-9)
    # both branches are in the subset
    assert not [w for w in got["warnings"] if "branch" in w]


def test_a_row_range_inside_one_branch_is_the_backends_missing_branch() -> None:
    hy = FX["hysteresis"]
    body = {"h": hy["oneBranchH"], "m": hy["m"][:41]}
    got = client.post("/api/magnetometry/hysteresis", json=body).json()
    assert "No descending branch detected" in got["warnings"]


def test_tauc_on_the_subset_is_numpy_polyfit_on_the_same_rows() -> None:
    t = FX["tauc"]
    body = {
        "x": t["subsetX"], "y": t["subsetY"], "x_unit": "eV", "signal": "alpha",
        "e_min": t["window"][0], "e_max": t["window"][1],
    }
    got = client.post("/api/optical-gap/tauc", json=body).json()
    assert got["eg"] == pytest.approx(t["eg"], abs=1e-9)


def test_sims_region_on_the_subset_is_numpy_trapezoid_on_the_same_rows() -> None:
    s = FX["sims"]
    rows = s["subsetRows"]
    held = range(s["rowRange"][0], s["rowRange"][1] + 1)
    meta = {"x_column_name": "Depth", "x_column_unit": "nm"}
    dataset = {
        "time": [s["depth"][r] for r in held],
        "values": [[s["conc"][r]] for r in held],
        "labels": ["B"], "units": [""], "metadata": meta,
    }
    got = client.post("/api/sims/region", json={
        "dataset": dataset, "dataset_name": "p", "lo": s["region"][0], "hi": s["region"][1],
        "columns": [0], "threshold_mode": "fraction", "threshold": 0.5,
    }).json()
    sp = got["species"][0]
    assert got["rows_in_region"] == s["rowsInRegion"] == len(rows)
    assert sp["integral"] == pytest.approx(s["integral"], rel=1e-9)
    assert sp["peak"] == pytest.approx(s["peak"], rel=1e-12)
    assert sp["mean"] == pytest.approx(s["mean"], rel=1e-9)


def test_background_subtraction_on_the_subset_is_the_numpy_two_tail_fit() -> None:
    hy = FX["hysteresis"]
    h = np.asarray(hy["subsetH"])
    m = np.asarray(hy["subsetM"]) + 2e-4 * h  # a dia/paramagnetic background on top of the loop
    body = {"h": h.tolist(), "m": m.tolist()}
    got = client.post("/api/magnetometry/subtract-hysteresis-background", json=body).json()
    pos, neg = h > 0.7 * np.abs(h).max(), h < -0.7 * np.abs(h).max()
    slope = 0.5 * (np.polyfit(h[pos], m[pos], 1)[0] + np.polyfit(h[neg], m[neg], 1)[0])
    flat = m - slope * h
    offset = 0.5 * (flat[pos].mean() + flat[neg].mean())
    assert got["slope"] == pytest.approx(slope, rel=1e-9)
    assert got["corrected"] == pytest.approx((flat - offset).tolist(), abs=1e-12)


def test_tauc_per_level_on_the_subset_is_numpy_polyfit_on_each_levels_rows() -> None:
    t = FX["tauc"]
    x, y = np.asarray(t["subsetX"]), np.asarray(t["subsetY"])
    lo, hi = t["window"]
    for level in (x < 3.25, x >= 3.25):
        body = {"x": x[level].tolist(), "y": y[level].tolist(), "x_unit": "eV",
                "signal": "alpha", "e_min": lo, "e_max": hi}
        got = client.post("/api/optical-gap/tauc", json=body).json()
        win = (x[level] >= lo) & (x[level] <= hi)
        a, b = np.polyfit(x[level][win], (y[level][win] * x[level][win]) ** 2, 1)
        assert got["eg"] == pytest.approx(-b / a, abs=1e-9)
