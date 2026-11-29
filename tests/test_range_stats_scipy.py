"""The subset range of the statistics tools (owner decision, 2026-11-29), against scipy / numpy.

The frontend sends the rows of the tool's subset only (tests/fixtures/wire/range_stats.json,
shared with vitest `statsRange.test.tsx`): the analysis view (excluded rows dropped), then the
rows the range keeps. Two things are pinned here on exactly those rows:

* the fixture's subset IS the subset rebuilt here from the raw columns (what the panels are
  expected to send is not the fixture author's say-so);
* every statistic a statistics tool reports on that subset is what scipy / numpy report on it,
  and differs from the whole data's (a range that changed nothing would pass a vacuous check).
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy import stats

from quantized.app import app

client = TestClient(app)
FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "range_stats.json").read_text(encoding="utf-8")
)
V = np.asarray(FX["v"], dtype=float)
W = np.asarray(FX["w"], dtype=float)
ROWS = [r for r in range(FX["rangeFrom"], FX["rangeTo"] + 1) if r not in FX["excludedRows"]]
VS, WS = V[ROWS], W[ROWS]


def _post(path: str, body: dict) -> dict:
    res = client.post(f"/api/stats/{path}", json=body)
    assert res.status_code == 200, res.text
    return res.json()


def test_the_fixture_subset_is_the_analysis_view_inside_the_range() -> None:
    assert FX["subsetRows"] == ROWS
    assert FX["subset"]["v"] == VS.tolist()
    assert FX["subset"]["w"] == WS.tolist()
    assert len(ROWS) == 23


def test_distribution_numbers_are_numpy_and_shapiro_on_the_subset() -> None:
    got = _post("descriptive", {"x": VS.tolist()})
    assert got["N"] == len(VS)
    assert got["mean"] == pytest.approx(VS.mean(), rel=1e-12)
    assert got["std"] == pytest.approx(VS.std(ddof=1), rel=1e-12)
    assert got["median"] == pytest.approx(np.median(VS), rel=1e-12)
    assert got["min"] == VS.min() and got["max"] == VS.max()
    whole = _post("descriptive", {"x": V.tolist()})
    assert whole["N"] == len(V) and whole["mean"] != pytest.approx(got["mean"])
    sw = _post("shapiro", {"x": VS.tolist()})
    ref = stats.shapiro(VS)
    assert sw["W"] == pytest.approx(ref.statistic, rel=1e-9)
    assert sw["p"] == pytest.approx(ref.pvalue, rel=1e-7)


def test_outlier_screening_is_grubbs_on_the_subset() -> None:
    got = _post("grubbs", {"x": VS.tolist(), "alpha": 0.05, "tail": "two-sided"})
    n = len(VS)
    g = np.max(np.abs(VS - VS.mean())) / VS.std(ddof=1)
    t = stats.t.ppf(1 - 0.05 / (2 * n), n - 2)
    critical = (n - 1) / np.sqrt(n) * np.sqrt(t**2 / (n - 2 + t**2))
    assert got["G"] == pytest.approx(g, rel=1e-9)
    assert got["G_critical"] == pytest.approx(critical, rel=1e-9)
    assert got["flagged"] is True
    # The flagged point is the planted one (source row 31), at its position in the SUBSET.
    assert got["flagged_indices"] == [ROWS.index(31)]


def test_statistical_tests_are_scipy_on_the_subset() -> None:
    sub = stats.anderson(VS, dist="norm", method="interpolate")
    got = _post("anderson", {"x": VS.tolist()})
    assert got["A2"] == pytest.approx(sub.statistic, rel=1e-9)
    welch = _post("ttest", {"x": VS.tolist(), "y": WS.tolist()})
    ref = stats.ttest_ind(VS, WS, equal_var=False)
    assert welch["pValue"] == pytest.approx(ref.pvalue, rel=1e-7)
    assert welch["tStat"] == pytest.approx(ref.statistic, rel=1e-9)


def test_the_chooser_groups_and_multivariate_matrix_are_scipy_on_the_subset() -> None:
    corr = _post("correlation", {"columns": [VS.tolist(), WS.tolist()], "method": "pearson"})
    ref = stats.pearsonr(VS, WS)
    assert corr["r"][0][1] == pytest.approx(ref.statistic, rel=1e-9)
    whole = np.corrcoef(V, W)[0, 1]
    assert whole != pytest.approx(ref.statistic)
    pca = _post("pca", {"data": np.column_stack([VS, WS]).tolist(), "center": True, "scale": False})
    centred = np.column_stack([VS, WS]) - np.column_stack([VS, WS]).mean(axis=0)
    explained = np.linalg.svd(centred, compute_uv=False) ** 2
    assert pca["explained"][0] == pytest.approx(
        100 * explained[0] / explained.sum(), rel=1e-9
    )  # percent
