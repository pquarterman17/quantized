"""The subset range of Fit Y by X, Variability, Fit model, Tabulate and Time series.

Owner decision 2026-11-29; checked here against scipy / statsmodels / numpy.

Each tool sends the rows of ITS subset only (tests/fixtures/wire/range_stats2.json, shared with
vitest `statsRange2.test.tsx`): the analysis view (excluded rows dropped), then the rows the range
keeps. Pinned here on exactly those rows:

* the fixture's subsets ARE the subsets rebuilt here from the raw columns (what the panels are
  expected to send is not the fixture author's say-so);
* every statistic these tools report on a subset is what scipy / statsmodels / numpy report on it,
  and differs from the whole data's (a range that changed nothing would pass a vacuous check).
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
import statsmodels.api as sm
import statsmodels.formula.api as smf
from fastapi.testclient import TestClient
from scipy import stats
from statsmodels.tsa.stattools import acf

from quantized.app import app

client = TestClient(app)
FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "range_stats2.json").read_text(encoding="utf-8")
)
T = np.asarray(FX["t"], dtype=float)
VAL = np.asarray(FX["val"], dtype=float)
W = np.asarray(FX["w"], dtype=float)
GRP = np.asarray(FX["grp"])
SUB = np.asarray(FX["sub"])
ROWS = [r for r in range(FX["rowFrom"], FX["rowTo"] + 1) if r not in FX["excludedRows"]]
XROWS = [r for r in range(len(T)) if r not in FX["excludedRows"] and FX["xLo"] <= T[r] <= FX["xHi"]]


def _post(path: str, body: dict) -> dict:
    res = client.post(path, json=body)
    assert res.status_code == 200, res.text
    return res.json()


def test_the_fixture_subsets_are_the_analysis_view_inside_the_range() -> None:
    assert FX["subsetRows"] == ROWS and len(ROWS) == 25
    assert FX["xSubsetRows"] == XROWS and len(XROWS) == 21
    assert ROWS != list(range(len(T)))


def test_fit_y_by_x_regression_is_linregress_on_the_subset() -> None:
    x, y = VAL[ROWS], W[ROWS]
    got = _post("/api/stats/regression", {"x": x.tolist(), "y": y.tolist(), "order": 1})
    ref = stats.linregress(x, y)
    assert got["coeffs"][0] == pytest.approx(ref.intercept, rel=1e-9)
    assert got["coeffs"][1] == pytest.approx(ref.slope, rel=1e-9)
    assert got["R2"] == pytest.approx(ref.rvalue**2, rel=1e-9)
    whole = stats.linregress(VAL, W)
    assert whole.slope != pytest.approx(ref.slope, rel=1e-6)


def test_fit_y_by_x_oneway_is_f_oneway_on_the_subset() -> None:
    groups = [VAL[[r for r in ROWS if GRP[r] == level]] for level in ("A", "B")]
    got = _post("/api/stats/anova", {"groups": [g.tolist() for g in groups]})
    ref = stats.f_oneway(*groups)
    assert got["fStat"] == pytest.approx(ref.statistic, rel=1e-9)
    assert got["pValue"] == pytest.approx(ref.pvalue, rel=1e-7)
    whole = stats.f_oneway(*[VAL[GRP == level] for level in ("A", "B")])
    assert whole.statistic != pytest.approx(ref.statistic, rel=1e-6)


def _nested(rows: list[int]) -> list[list[list[float]]]:
    out: list[list[list[float]]] = []
    for a in ("A", "B"):
        cells = []
        for b in ("x", "y"):
            cell = [float(VAL[r]) for r in rows if GRP[r] == a and SUB[r] == b]
            if cell:
                cells.append(cell)
        out.append(cells)
    return out


def test_variability_nested_anova_is_statsmodels_on_the_subset() -> None:
    got = _post("/api/stats/nested-anova", {"groups": _nested(ROWS)})
    frame = pd.DataFrame({"y": VAL[ROWS], "a": GRP[ROWS], "b": SUB[ROWS]})
    model = smf.ols("y ~ C(a) + C(a):C(b)", data=frame).fit()
    table = sm.stats.anova_lm(model, typ=1)
    sources = {row["source"]: row for row in got["table"]}
    ss_a = next(v for k, v in sources.items() if k.strip().upper() == "A")["SS"]
    assert ss_a == pytest.approx(table.loc["C(a)", "sum_sq"], rel=1e-8)
    ss_error = next(v for k, v in sources.items() if "rror" in k)["SS"]
    assert ss_error == pytest.approx(table.loc["Residual", "sum_sq"], rel=1e-8)
    assert got["n_total"] == len(ROWS)
    assert _post("/api/stats/nested-anova", {"groups": _nested(list(range(len(T))))})[
        "n_total"
    ] == len(T)


def test_fit_model_is_statsmodels_ols_on_the_subset() -> None:
    body = {
        "response": VAL[ROWS].tolist(),
        "factors": [{"name": "w", "kind": "continuous", "values": W[ROWS].tolist()}],
        "terms": [["w"]],
        "center_polynomials": False,
    }
    got = _post("/api/stats/fit-model", body)
    ols = sm.OLS(VAL[ROWS], sm.add_constant(W[ROWS])).fit()
    text = json.dumps(got)
    for value in (ols.params[0], ols.params[1], ols.rsquared):
        assert any(abs(v - value) <= 1e-8 * max(1.0, abs(value)) for v in _floats(got)), (
            value,
            text[:300],
        )
    whole = sm.OLS(VAL, sm.add_constant(W)).fit()
    assert whole.params[1] != pytest.approx(ols.params[1], rel=1e-6)


def _floats(node: object) -> list[float]:
    if isinstance(node, bool):
        return []
    if isinstance(node, (int, float)):
        return [float(node)]
    if isinstance(node, dict):
        return [v for child in node.values() for v in _floats(child)]
    if isinstance(node, list):
        return [v for child in node for v in _floats(child)]
    return []


def test_tabulate_summary_is_numpy_on_the_subset() -> None:
    for level, expected in FX["tabulateVal"].items():
        v = VAL[[r for r in ROWS if GRP[r] == level]]
        assert expected["count"] == v.size
        assert expected["mean"] == pytest.approx(v.mean(), rel=1e-12)
        assert expected["sd"] == pytest.approx(v.std(ddof=1), rel=1e-12)
        assert expected["min"] == v.min() and expected["max"] == v.max()
        assert expected["median"] == pytest.approx(np.median(v), rel=1e-12)
    whole = VAL[GRP == "A"]
    assert whole.mean() != pytest.approx(FX["tabulateVal"]["A"]["mean"], rel=1e-6)


@pytest.mark.parametrize("rows", [ROWS, XROWS], ids=["rows", "x-range"])
def test_time_series_correlogram_is_statsmodels_acf_on_the_subset(rows: list[int]) -> None:
    y = VAL[rows]
    got = _post(
        "/api/timeseries/correlogram",
        {"y": y.tolist(), "x": T[rows].tolist(), "nlags": 5, "allow_irregular": True},
    )
    # An excluded row inside the window leaves a gap in X: the tool asks for "allow uneven
    # spacing" and then reads the subset as its own series, which is what statsmodels is given.
    ref = acf(y, nlags=5, fft=False)
    assert np.asarray(got["acf"]) == pytest.approx(ref, rel=1e-9, abs=1e-12)


def test_time_series_x_window_acf_is_the_fixtures_statsmodels_column() -> None:
    """The Time series X-window output carries this ACF column (vitest pins the worksheet to it)."""
    got = _post(
        "/api/timeseries/correlogram",
        {"y": VAL[XROWS].tolist(), "x": T[XROWS].tolist(), "nlags": 5, "allow_irregular": True},
    )
    assert np.asarray(got["acf"]) == pytest.approx(FX["xAcf"], rel=1e-9, abs=1e-12)
    whole = acf(VAL, nlags=5, fft=False)
    assert not np.allclose(whole, FX["xAcf"], atol=1e-3)
