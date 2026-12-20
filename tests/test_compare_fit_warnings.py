"""Compare datasets returns each fit's own warnings; the panel shows them next to that fit.

The top-level ``warnings`` of the result come only from the stalled-typed-start check, so a
fit that simply stopped at the iteration limit warned ONLY inside ``sharedFit`` / ``separateFit``
and the panel read it as a clean verdict. These tests pin what is on the wire (stalled and held
cases) and that a converged fit's numbers still equal scipy.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from fastapi.testclient import TestClient
from scipy.optimize import curve_fit

from _per_test_rng import per_test_rng
from quantized.app import app

client = TestClient(app)

X = np.linspace(0.0, 4.0, 25)
_rng = per_test_rng(11)
Y = [2.0 * X + 1.0 + _rng.normal(0, 0.05, X.shape), 2.4 * X + 1.0 + _rng.normal(0, 0.05, X.shape)]
SERIES = [{"x": X.tolist(), "y": y.tolist()} for y in Y]
SHARE_M = [{"param_name": "m", "datasets": [0, 1]}]


def _compare(**body: Any) -> dict[str, Any]:
    r = client.post(
        "/api/fitting/compare-datasets",
        json={"model": "Linear", "datasets": SERIES, "constraints": SHARE_M, **body},
    )
    assert r.status_code == 200, r.text
    out: dict[str, Any] = r.json()
    return out


def test_a_stalled_fit_warns_inside_each_fit_and_not_at_the_top() -> None:
    out = _compare(max_iter=2)
    assert "warnings" not in out  # no typed start: the headline check never ran
    for key in ("sharedFit", "separateFit"):
        assert out[key]["exitFlag"] == 0
        assert any("Maximum number of iterations" in w for w in out[key]["warnings"]), key


def test_a_held_parameter_that_stops_short_still_warns_for_its_free_parameters() -> None:
    out = _compare(max_iter=2, p0=[None, 1.0], fixed=[False, True])
    for key in ("sharedFit", "separateFit"):
        assert out[key]["exitFlag"] == 0 and out[key]["warnings"], key
    # the held value is untouched by a fit that did not finish
    np.testing.assert_allclose([row[1] for row in out["sharedFit"]["params"]], [1.0, 1.0], atol=0)


def test_a_converged_held_comparison_has_no_warnings_and_matches_scipy() -> None:
    out = _compare(p0=[None, 1.0], fixed=[False, True])
    for key in ("sharedFit", "separateFit"):
        assert out[key]["exitFlag"] == 1 and out[key]["warnings"] == [], key
    xs, ys = np.tile(X, 2), np.concatenate(Y)
    (m_sp,), _ = curve_fit(lambda x, m: m * x + 1.0, xs, ys, p0=[1.0])
    np.testing.assert_allclose(
        out["shared"]["rss"], float(np.sum((ys - (m_sp * xs + 1.0)) ** 2)), rtol=1e-4
    )
