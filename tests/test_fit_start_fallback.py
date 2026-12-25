"""calc.fit_start_fallback: when a poor auto-guess fit is retried, and who wins."""

from __future__ import annotations

from typing import Any

import numpy as np
from fastapi.testclient import TestClient

from quantized.calc.fit_metrics import exact_fit_ss
from quantized.calc.fit_start_fallback import (
    fit_is_poor,
    fit_with_start_fallback,
    flag_stalled_user_start,
)

X = np.linspace(0, 1, 40)
Y = 2 * X + np.sin(40 * X) * 0.0  # smooth: noise floor ~0


def _res(chi: float, *, exit_flag: int = 1, params: Any = (1.0, 2.0)) -> dict[str, Any]:
    return {"exitFlag": exit_flag, "params": list(params), "chiSq": chi, "warnings": []}


def test_poor_when_not_converged_or_runaway_or_nonfinite() -> None:
    cat = [1.0, 1.0]
    assert fit_is_poor(_res(0.0, exit_flag=0), cat, X, Y)
    assert fit_is_poor(_res(0.0, params=(np.nan, 1.0)), cat, X, Y)
    assert fit_is_poor(_res(0.0, params=(1e9, 1.0)), cat, X, Y)
    assert not fit_is_poor(_res(0.0), cat, X, Y)


def test_poor_when_residual_far_above_the_noise_floor() -> None:
    rng = np.random.default_rng(0)
    x = np.linspace(0, 10, 200)
    y = x + rng.normal(0, 0.1, x.size)  # sigma 0.1 -> floor ~ 200 * 0.01 = 2
    assert not fit_is_poor(_res(2.0), [1.0, 1.0], x, y)
    assert fit_is_poor(_res(20.0), [1.0, 1.0], x, y)
    # weighted fits are judged by convergence only
    assert not fit_is_poor(_res(20.0), [1.0, 1.0], x, y, weighted=True)


def test_good_auto_fit_is_returned_untouched_and_run_once() -> None:
    calls: list[list[float]] = []

    def run(p: Any) -> dict[str, Any]:
        calls.append(list(p))
        return _res(0.0)

    out = fit_with_start_fallback(run, [1.0, 2.0], [3.0, 4.0], X, Y)
    assert calls == [[1.0, 2.0]] and out["start"] == "auto" and out["warnings"] == []


def test_poor_auto_fit_loses_to_a_lower_catalogue_fit_and_says_so() -> None:
    def run(p: Any) -> dict[str, Any]:
        return _res(5.0, exit_flag=0) if p[0] == 1.0 else _res(1.0)

    out = fit_with_start_fallback(run, [1.0, 2.0], [3.0, 4.0], X, Y)
    assert out["start"] == "catalogue" and out["chiSq"] == 1.0
    assert "catalogue start" in out["warnings"][-1] and out["exitFlag"] == 1


def test_a_worse_or_failing_catalogue_fit_never_replaces_the_auto_fit() -> None:
    def worse(p: Any) -> dict[str, Any]:
        return _res(5.0, exit_flag=0) if p[0] == 1.0 else _res(9.0)

    assert fit_with_start_fallback(worse, [1.0, 2.0], [3.0, 4.0], X, Y)["start"] == "auto"

    def boom(p: Any) -> dict[str, Any]:
        if p[0] != 1.0:
            raise ValueError("bad start")
        return _res(5.0, exit_flag=0)

    assert fit_with_start_fallback(boom, [1.0, 2.0], [3.0, 4.0], X, Y)["start"] == "auto"


def test_fit_route_reports_the_start_and_replaces_a_stalled_auto_fit(client: TestClient) -> None:
    from quantized.calc.fit_models import evaluate

    x = np.linspace(1.5, 12, 251)
    y = evaluate("SRichards1", x, np.array([5.0, 2.0, 0.5, 0.8]))
    y = y + np.random.default_rng(0).normal(0, 0.003, x.size)
    body = {"x": x.tolist(), "y": y.tolist(), "model": "SRichards1"}
    auto = client.post("/api/fitting/fit", json=body).json()
    assert auto["start"] in ("auto", "catalogue") and auto["R2"] > 0.999
    given = client.post("/api/fitting/fit", json={**body, "p0": [5.0, 2.0, 0.5, 0.8]}).json()
    assert "start" not in given  # the caller's own start is never second-guessed


def test_an_exact_line_from_a_typed_start_has_not_stalled(client: TestClient) -> None:
    """The simplex stops at 1e-20 and the automatic start of a line is exact (0): "far above"
    only in round-off."""
    x = np.linspace(0, 10, 21)
    for xs in (x, x[::-1]):
        for unit in (1.0, 1e-9, 1e6):
            y = unit * (1.5 * xs + 2.0)
            body = {"model": "Linear", "x": xs.tolist(), "y": y.tolist(),
                    "p0": [1.2 * unit, 1.8 * unit]}
            r = client.post("/api/fitting/fit", json=body).json()
            assert r["exitFlag"] == 1 and r["warnings"] == []


def test_an_exact_global_line_from_typed_starts_has_not_stalled(client: TestClient) -> None:
    x = np.linspace(0, 10, 21)
    sets = [{"x": x.tolist(), "y": (1.5 * x + b).tolist()} for b in (2.0, 5.0)]
    body = {"model": "Linear", "datasets": sets, "p0": [[1.2, 1.8], [1.2, 5.5]]}
    r = client.post("/api/fitting/global", json=body).json()
    assert r["exitFlag"] == 1 and not any("stalled" in w for w in r["warnings"])


def test_a_stall_is_still_flagged_just_above_an_exact_fit() -> None:
    limit = exact_fit_ss(Y)
    assert 0 < limit < 1e-16

    def check(own: float) -> int:
        out = flag_stalled_user_start(
            lambda p: _res(0.0), _res(own), lambda: [1.0, 1.0], [1.0, 1.0], X, Y)
        return int(out["exitFlag"])

    assert check(0.9 * limit) == 1 and check(10 * limit) == 0
