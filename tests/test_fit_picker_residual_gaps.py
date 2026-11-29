"""Wave 23: why three of Origin's fit fixtures stay out of the picker's reach, as tests.

``test_fit_lib_gaps`` keeps one strict xfail (Beta; the picker's automatic start versus
Origin's residual on Origin's own planted data). ExpAssoc2 and InvsPoly were two more until
wave 24 fixed their starts (``test_fit_picker_starts_wave24``). Each is explained here with
a number that is computed, not estimated by hand:

* Beta: a convention difference. Origin leaves the model undefined outside its support
  and drops those points; quantized evaluates ``y0`` there and keeps them. Origin's own
  parameters therefore give 3.9x its residual on quantized's 60 points, and on the 15
  points Origin kept, quantized's model matches to rounding and the picker's fit reaches
  Origin's residual. Not changed: the support moves with the parameters, so dropping
  points would make the objective's size change during the fit, in every fit path.
* ExpAssoc2: not a convention difference. The formula matches Origin to rounding. Origin's
  optimum is unidentified (Jacobian condition number ~1e15, its own standard errors up
  to 1e9), a curve rather than a parameter set; quantized reaches the same residual from
  the planted start. The picker's miss is a start-quality gap on an ill-posed fit.
* InvsPoly: the fixture, not the model. The formula matches Origin to rounding; the planted
  (and Origin's) denominator changes sign inside the data, a pole at x = 3.18.

Skips without the local ``../test-data`` corpus.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.optimize import brentq

from quantized.app import app
from quantized.calc.fit_models import FIT_MODELS, with_domain_bounds
from quantized.calc.fitting import curve_fit

pytestmark = pytest.mark.realdata

client = TestClient(app)
TOOLS = Path(__file__).resolve().parents[1] / "tools" / "origin_oracle"
sys.path.insert(0, str(TOOLS))


def _fixture(fx_id: str) -> Any:
    from _origin_oracle_fit import read_fit  # noqa: PLC0415
    from _origin_oracle_fixture import load_fixture  # noqa: PLC0415

    return read_fit(load_fixture(fx_id))


def _ssr(f: Any, params: Any, mask: Any = None) -> float:
    q = np.asarray(FIT_MODELS[f.function]["fcn"](f.x, np.asarray(params, float)), float)
    d = f.y - q
    return float(d[mask] @ d[mask]) if mask is not None else float(d @ d)


def test_beta_origin_drops_the_points_quantized_keeps() -> None:
    f = _fixture("fit_beta")
    origin_rss = float(f.stats["rss"])
    q = np.asarray(FIT_MODELS["Beta"]["fcn"](f.x, f.params), float)
    inside = q != f.params[0]  # y0 exactly: outside the support
    assert int(inside.sum()) == int(f.stats["n"]) == 15
    # Same model, same parameters: the 15 defined points match Origin's residual ...
    assert _ssr(f, f.params, inside) == pytest.approx(origin_rss, rel=1e-9)
    # ... and keeping the 45 outside points is the whole 3.9x.
    assert _ssr(f, f.params) / origin_rss == pytest.approx(3.925, rel=2e-3)
    # Fitting only the points Origin kept, the picker's own fit reaches Origin's residual.
    xs, ys = f.x[inside], f.y[inside]
    resp = client.post("/api/fitting/fit", json={
        "model": "Beta", "x": xs.tolist(), "y": ys.tolist()})
    assert resp.status_code == 200, resp.text
    d = ys - np.asarray(resp.json()["yFit"], float)
    assert float(d @ d) / origin_rss <= 1.05


def test_expassoc2_formula_matches_and_origins_optimum_is_unidentified() -> None:
    f = _fixture("fit_expassoc2")
    origin_rss = float(f.stats["rss"])
    assert _ssr(f, f.params) == pytest.approx(origin_rss, rel=1e-9)  # the model is not at fault
    # Conditioning of the problem at Origin's optimum, from a central-difference Jacobian.
    fcn, p = FIT_MODELS["ExpAssoc2"]["fcn"], np.asarray(f.params, float)
    jac = np.empty((f.x.size, p.size))
    for k in range(p.size):
        h = 1e-6 * max(abs(p[k]), 1e-3)
        hi, lo = p.copy(), p.copy()
        hi[k] += h
        lo[k] -= h
        jac[:, k] = (fcn(f.x, hi) - fcn(f.x, lo)) / (2 * h)
    sv = np.linalg.svd(jac, compute_uv=False)
    assert sv[0] / sv[-1] > 1e12
    # Origin's own standard errors dwarf the parameters they belong to.
    err = np.abs(np.asarray(f.errors, float))
    assert int(np.sum(err > 100 * np.abs(p))) >= 4
    # The same residual is reachable from the planted start: the curve is identified, not p.
    lo_b, up_b = with_domain_bounds("ExpAssoc2", None, None)
    r = curve_fit(f.x, f.y, fcn, np.asarray(f.start, float), lower=lo_b, upper=up_b)
    d = f.y - np.asarray(r["yFit"], float)
    assert float(d @ d) / origin_rss <= 1.05


def test_invspoly_has_a_pole_inside_the_data_in_the_fixture_not_the_model() -> None:
    f = _fixture("fit_invspoly")
    assert _ssr(f, f.params) == pytest.approx(float(f.stats["rss"]), rel=1e-9)

    def den(x: Any, p: Any) -> Any:
        y0, xc, w, _a, a1, a2, a3 = p
        u = 2 * (np.asarray(x, float) - xc) / w
        return 1 + a1 * u**2 + a2 * u**4 + a3 * u**6

    lo, hi = float(f.x.min()), float(f.x.max())
    for label, p in (("planted", f.start), ("Origin's", f.params)):
        grid = np.linspace(lo, hi, 200_001)
        d = den(grid, p)
        flips = np.nonzero(np.diff(np.sign(d)))[0]
        assert flips.size == 1, f"{label} denominator: {flips.size} sign changes in the data"
        root = brentq(lambda t, p=p: float(den(t, p)), grid[flips[0]], grid[flips[0] + 1])
        assert 3.17 < root < 3.19, root
        assert float(den(f.x, p).min()) < 0 < float(den(f.x, p).max())  # the data straddle it
