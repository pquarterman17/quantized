"""Wave 22 fit-more: two-pole starts, collapsed poles, the stalled-start check everywhere.

* Dhyperbl's automatic start finds BOTH poles when one lies inside the data
  (pass 19 W1: SSR 502x and 677,000x scipy's, reported converged). Pinned against
  scipy ``curve_fit`` from the generating parameters on the three sheets' shape.
* A fit that still ends with its poles collapsed and far above the noise floor is
  reported unconverged, with the reason (``calc.fit_collapse``).
* The stalled-start check runs for a typed start with a held parameter on
  ``/api/fitting/fit`` (what the batch and by-level fits send) and on the global
  fit routes.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.optimize import curve_fit as scipy_curve_fit

from quantized.app import app
from quantized.calc import fit_collapse
from quantized.calc.fit_models import evaluate

client = TestClient(app)

# The three pass-19 sheets: x = 60 points on 0.1..10 (log spaced), y = model + N(0, 0.01).
# P1..P5 as the generator wrote them; "inside" means a pole 1/(x + P) lies in 0.1..10.
SHEETS = {
    "one pole inside": [1.5, -2.35, 2.0, 4.13, 0.3],
    "both poles inside": [2.0, -6.1, 1.5, -2.35, 0.3],
    "poles outside": [1.5, 0.8, 2.0, 4.1, 0.3],
}
X = np.geomspace(0.1, 10.0, 60)


def _dhyp(x: np.ndarray, *p: float) -> np.ndarray:
    return np.asarray(evaluate("Dhyperbl", x, np.asarray(p, float)), float)


def _sheet(truth: list[float], seed: int) -> np.ndarray:
    return _dhyp(X, *truth) + np.random.default_rng(seed).normal(0, 0.01, X.size)


def _fit(model: str, x: Any, y: Any, **extra: Any) -> dict[str, Any]:
    body = {"model": model, "x": [float(v) for v in x], "y": [float(v) for v in y], **extra}
    resp = client.post("/api/fitting/fit", json=body)
    assert resp.status_code == 200, resp.text
    out: dict[str, Any] = resp.json()
    return out


@pytest.mark.parametrize("sheet", list(SHEETS))
def test_dhyperbl_auto_start_matches_scipy_from_the_true_start(sheet: str) -> None:
    truth = SHEETS[sheet]
    y = _sheet(truth, seed=len(sheet))
    popt, _ = scipy_curve_fit(_dhyp, X, y, p0=truth, maxfev=20000)
    ref_ssr = float(np.sum((y - _dhyp(X, *popt)) ** 2))
    r = _fit("Dhyperbl", X, y)  # no p0: the picker's automatic start
    ssr = float(np.sum((y - np.asarray(r["yFit"])) ** 2))
    assert ssr <= 1.05 * ref_ssr + 1e-12, (ssr, ref_ssr)
    assert r["exitFlag"] == 1 and not r["warnings"]
    # The curve shown is the curve the returned parameters make (independent evaluator).
    np.testing.assert_allclose(_dhyp(X, *r["params"]), r["yFit"], rtol=1e-9, atol=1e-9)


def test_both_poles_are_recovered_not_collapsed() -> None:
    truth = SHEETS["both poles inside"]
    r = _fit("Dhyperbl", X, _sheet(truth, seed=3))
    got = sorted([-float(r["params"][1]), -float(r["params"][3])])
    np.testing.assert_allclose(got, sorted([6.1, 2.35]), rtol=0.02)


def _result(params: list[float], y: np.ndarray) -> dict[str, Any]:
    fit = _dhyp(X, *params)
    return {"exitFlag": 1, "params": params, "yFit": fit.tolist(), "warnings": [],
            "chiSq": float(np.sum((y - fit) ** 2))}


def test_collapsed_poles_with_systematic_residuals_are_unconverged() -> None:
    """Pass 19's collapsed fit, forced: the result must not read as converged."""
    y = _sheet(SHEETS["one pole inside"], seed=5)
    collapsed = [0.0113, -2.51, 1.512, -2.351, 0.471]
    out = fit_collapse.flag_pole_collapse("Dhyperbl", _result(collapsed, y), X, y)
    assert out["exitFlag"] == 0
    assert any("collapsed onto one place" in w for w in out["warnings"])
    assert out["params"] == collapsed  # never changed


def test_poles_apart_or_a_good_fit_are_not_flagged() -> None:
    y = _sheet(SHEETS["both poles inside"], seed=2)
    apart = _result([2.0, -6.1, 1.5, -2.35, 0.3], y)  # a good fit, poles apart
    assert fit_collapse.flag_pole_collapse("Dhyperbl", apart, X, y)["exitFlag"] == 1
    # Poles apart but a wrong fit (systematic residuals): a wrong model, not a collapse.
    wrong = _result([2.0, -6.1, 1.5, -2.35, 0.9], y)
    assert fit_collapse.flag_pole_collapse("Dhyperbl", wrong, X, y)["exitFlag"] == 1
    # Tied poles with white residuals (the data really have one pole): not flagged.
    one = _sheet([2.0, -6.1, 0.0, -2.35, 0.3], seed=4)
    tied = _result([2.0, -6.1, 0.0, -6.12, 0.3], one)
    assert fit_collapse.flag_pole_collapse("Dhyperbl", tied, X, one)["exitFlag"] == 1
    assert fit_collapse.flag_pole_collapse("Linear", dict(apart), X, y)["exitFlag"] == 1


def test_route_with_a_forced_collapsed_auto_start_is_never_a_wrong_converged_fit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Through ``/fit`` with an auto start that collapses: never 500x off yet 'converged'."""
    import quantized.routes.fitting as route

    truth = SHEETS["one pole inside"]
    y = _sheet(truth, seed=9)
    monkeypatch.setattr(route, "auto_guess", lambda *_a: [0.0113, -2.51, 1.512, -2.351, 0.471])
    r = _fit("Dhyperbl", X, y)
    ssr = float(np.sum((y - np.asarray(r["yFit"])) ** 2))
    floor = float(np.sum((y - _dhyp(X, *truth)) ** 2))
    assert ssr < 2 * floor or r["exitFlag"] == 0


# -- the stalled-start check on every entry ------------------------------------

FH_X = np.linspace(0.2, 6.0, 60)
FH_TRUTH = [1.836, 1.001, -3.012]
FH_STALLED = [-3975.0, 3977.0, 5e-6]


def _fh_y() -> np.ndarray:
    t = np.asarray(evaluate("FarazdaghiHarris", FH_X, np.asarray(FH_TRUTH, float)), float)
    return t + np.random.default_rng(7).normal(0, 0.002 * float(np.ptp(t)), FH_X.shape)


def test_fit_with_a_held_parameter_checks_alternatives_with_the_held_value(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The batch and by-level fits send ``p0`` + ``fixed`` to ``/fit``: same predicate.

    The optimiser is made to stop on the ridge and still say converged (what
    pass 19 saw); every alternative start the check tries must keep the held value.
    """
    import quantized.routes.fitting as route

    real, starts = route.curve_fit, []

    def stalling(*args: Any, **kw: Any) -> dict[str, Any]:
        starts.append(list(args[3]))
        out: dict[str, Any] = real(*args, **kw)
        if len(starts) == 1:  # the typed start: ridge, claimed converged
            out["exitFlag"], out["warnings"] = 1, []
        return out

    monkeypatch.setattr(route, "curve_fit", stalling)
    y = _fh_y()
    r = _fit("FarazdaghiHarris", FH_X, y, p0=[-3975.0, 3977.0, -3.0], fixed=[False, False, True])
    assert len(starts) >= 2 and all(s[2] == -3.0 for s in starts), starts
    assert r["exitFlag"] == 0 and any("stalled from the start" in w for w in r["warnings"])
    assert float(r["params"][2]) == -3.0  # the user's held value, and the user's fit, stand
    assert abs(float(r["params"][1])) > 1000
    # A sound typed start with the same hold is untouched.
    monkeypatch.setattr(route, "curve_fit", real)
    ok = _fit("FarazdaghiHarris", FH_X, y, p0=[1.0, 1.0, -3.0], fixed=[False, False, True])
    assert ok["exitFlag"] == 1 and not ok["warnings"]


def _global(model: str, **extra: Any) -> dict[str, Any]:
    ys = [_fh_y(), 1.1 * _fh_y()]
    body = {
        "model": model,
        "datasets": [{"x": [float(v) for v in FH_X], "y": [float(v) for v in y]} for y in ys],
        "constraints": [],
        **extra,
    }
    resp = client.post("/api/fitting/global", json=body)
    assert resp.status_code == 200, resp.text
    out: dict[str, Any] = resp.json()
    return out


def test_global_fit_flags_a_stalled_typed_start_and_leaves_good_ones() -> None:
    stalled = _global("FarazdaghiHarris", p0=FH_STALLED)
    assert stalled["exitFlag"] == 0
    assert any("stalled from the start values given" in w for w in stalled["warnings"])
    assert abs(float(stalled["params"][0][1])) > 1000  # the caller's ridge, not replaced
    for extra in ({}, {"p0": [1.8, 1.0, -3.0]}):
        ok = _global("FarazdaghiHarris", **extra)
        assert ok["exitFlag"] == 1 and not any("stalled" in w for w in ok["warnings"])


def test_global_job_solver_flags_the_same() -> None:
    """``/global/job`` runs the same ``_solve`` on the same checked problem."""
    from quantized.routes import fitting_global as fg

    ys = [_fh_y(), 1.1 * _fh_y()]
    req = fg.GlobalFitRequest(
        model="FarazdaghiHarris",
        datasets=[fg.GlobalSeries(x=[float(v) for v in FH_X], y=[float(v) for v in y])
                  for y in ys],
        p0=FH_STALLED,
    )
    out = fg._solve(fg._checked(req))
    assert out["exitFlag"] == 0 and any("stalled" in w for w in out["warnings"])


def test_global_fit_with_a_held_parameter_is_left_alone() -> None:
    r = _global("FarazdaghiHarris", p0=FH_STALLED, fixed=[False, False, True])
    assert not any("stalled from the start values" in w for w in r["warnings"])


# -- a wrong-length parameter vector is refused, not broadcast ---------------------


@pytest.mark.parametrize("field", ["p0", "lower", "upper", "fixed"])
@pytest.mark.parametrize("held", [False, True])
def test_fit_refuses_a_wrong_length_vector_naming_the_model(field: str, held: bool) -> None:
    x = np.linspace(-5, 5, 40)
    y = 3 * np.exp(-((x - 0.5) ** 2) / 2)
    four = {"p0": [1.0, 0.0, 1.0, 0.0], "lower": [0.0, None, 0.1, None],
            "upper": [None] * 4, "fixed": [False, False, False, False]}
    body: dict[str, Any] = {"model": "Gaussian", "x": x.tolist(), "y": y.tolist(),
                            field: four[field]}
    if held:
        body["fixed"] = four["fixed"] if field == "fixed" else [False, True, False]
    resp = client.post("/api/fitting/fit", json=body)
    assert resp.status_code == 422, resp.text
    detail = resp.json()["detail"]
    assert "Gaussian has 3 parameters" in detail and field in detail and "4 values" in detail
    assert "broadcast" not in detail
