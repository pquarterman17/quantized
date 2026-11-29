"""Wave 23 fit-more2: the stalled-start check on the remaining global routes.

Every entry runs ONE predicate (``flag_stalled_user_start``) and never replaces the
caller's parameters: ``/global`` with a held parameter (alternative starts keep the
held values), per-dataset models, an equation, and ``/compare-datasets``.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.fit_models import evaluate

client = TestClient(app)

X = np.linspace(0.2, 6.0, 60)
TRUTH = [1.836, 1.001, -3.012]
RIDGE = [-3975.0, 3977.0, 5e-6]  # Origin's FarazdaghiHarris cancelling pair


def _y(scale: float = 1.0, seed: int = 7) -> list[float]:
    t = np.asarray(evaluate("FarazdaghiHarris", X, np.asarray(TRUTH, float)), float)
    y = scale * t + np.random.default_rng(seed).normal(0, 0.002 * float(np.ptp(t)), X.shape)
    return [float(v) for v in y]


def _series(n: int = 2) -> list[dict[str, Any]]:
    return [{"x": [float(v) for v in X], "y": _y(1.0 + 0.1 * i, 7 + i)} for i in range(n)]


def _post(path: str, **body: Any) -> dict[str, Any]:
    resp = client.post(f"/api/fitting/{path}", json=body)
    assert resp.status_code == 200, resp.text
    out: dict[str, Any] = resp.json()
    return out


def _stalled(r: dict[str, Any]) -> bool:
    return r["exitFlag"] == 0 and any("stalled from the start" in w for w in r["warnings"])


@pytest.fixture
def starts(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    """Every start the global solver is run from (the typed one first)."""
    import quantized.routes._global_stalled as glue
    import quantized.routes.fitting_global as route

    seen: list[Any] = []
    for mod in (route, glue):
        real = mod.global_curve_fit

        def spy(*a: Any, _real: Any = real, **kw: Any) -> dict[str, Any]:
            seen.append(kw["init_guess"])
            out: dict[str, Any] = _real(*a, **kw)
            return out

        monkeypatch.setattr(mod, "global_curve_fit", spy)
    return seen


def test_global_fit_with_a_held_parameter_keeps_the_held_value_in_every_start(
    starts: list[Any],
) -> None:
    held = [False, False, True]
    r = _post("global", model="FarazdaghiHarris", datasets=_series(), constraints=[],
              p0=[-3975.0, 3977.0, -3.0], fixed=held)
    assert len(starts) >= 2, "the stalled-start check never tried another start"
    assert all(row[2] == -3.0 for s in starts for row in s), starts
    assert _stalled(r)
    assert all(float(row[2]) == -3.0 for row in r["params"])  # the caller's value stands
    assert abs(float(r["params"][0][1])) > 1000  # and so does the caller's fit
    starts.clear()
    ok = _post("global", model="FarazdaghiHarris", datasets=_series(), constraints=[],
               p0=[1.0, 1.0, -3.0], fixed=held)
    assert ok["exitFlag"] == 1 and not any("stalled" in w for w in ok["warnings"])
    assert len(starts) == 1


def test_global_equation_fit_flags_a_stalled_typed_start() -> None:
    """An equation has no catalogue start: the data-driven start is the alternative."""
    eq = "1/(a + b*x^c)"
    ok = _post("global", equation=eq, datasets=_series(), constraints=[], p0=[1.8, 1.0, -3.0])
    assert ok["exitFlag"] == 1 and not any("stalled" in w for w in ok["warnings"])
    bad = _post("global", equation=eq, datasets=_series(), constraints=[], p0=RIDGE)
    assert _stalled(bad), bad["warnings"]
    assert abs(float(bad["params"][0][1])) > 1000  # the caller's ridge, not replaced


def _gauss_series() -> dict[str, Any]:
    g = 3 * np.exp(-((X - 3.0) ** 2) / 2) + np.random.default_rng(3).normal(0, 0.003, X.shape)
    return {"x": [float(v) for v in X], "y": [float(v) for v in g]}


def test_per_dataset_models_flag_a_stalled_typed_start_and_leave_good_ones(
    starts: list[Any],
) -> None:
    """Two models with different parameter names (absent slots are NaN, not a failure)."""
    data = [_series(1)[0], _gauss_series()]
    good = [{"model": "FarazdaghiHarris", "p0": [1.8, 1.0, -3.0]},
            {"model": "Gaussian", "p0": [3.0, 3.0, 1.0]}]
    ok = _post("global", dataset_models=good, datasets=data, constraints=[])
    assert ok["exitFlag"] == 1 and not any("stalled" in w for w in ok["warnings"])
    bad = [{"model": "FarazdaghiHarris", "p0": RIDGE}, good[1]]
    r = _post("global", dataset_models=bad, datasets=data, constraints=[])
    assert _stalled(r), r["warnings"]
    assert abs(float(r["params"][0][1])) > 1000  # the caller's fit, not replaced
    # An all-automatic request is never second-guessed.
    auto = _post("global", dataset_models=[{"model": "FarazdaghiHarris"}, {"model": "Gaussian"}],
                 datasets=data, constraints=[])
    assert not any("stalled" in w for w in auto["warnings"])


def test_per_dataset_models_hold_keeps_the_held_value_in_every_start(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import quantized.routes._global_stalled as glue

    seen: list[Any] = []
    real = glue.global_fit_models

    def spy(series: Any, members: Any, *a: Any, **kw: Any) -> dict[str, Any]:
        seen.append([list(m.p0) for m in members])
        out: dict[str, Any] = real(series, members, *a, **kw)
        return out

    monkeypatch.setattr(glue, "global_fit_models", spy)
    data = [_series(1)[0], _series(1)[0]]
    bad = [{"model": "FarazdaghiHarris", "p0": [-3975.0, 3977.0, -3.0],
            "fixed": [False, False, True]},
           {"model": "FarazdaghiHarris", "p0": [1.8, 1.0, -3.0]}]
    r = _post("global", dataset_models=bad, datasets=data, constraints=[])
    assert len(seen) >= 2 and all(s[0][2] == -3.0 for s in seen), seen
    assert r["exitFlag"] in (0, 1)  # the held value reached every alternative start
    assert float(r["params"][0][2]) == -3.0


def _compare(share: str = "c", **extra: Any) -> dict[str, Any]:
    return _post("compare-datasets", model="FarazdaghiHarris", datasets=_series(),
                 constraints=[{"param_name": share, "datasets": [0, 1]}], **extra)


def test_compare_datasets_flags_a_stalled_typed_start_and_leaves_good_ones(
    starts: list[Any],
) -> None:
    ok = _compare(p0=[1.8, 1.0, -3.0])
    assert "warnings" not in ok and ok["sharedFit"]["exitFlag"] == 1
    assert _compare()["conclusion"] in ("shared", "separate")  # automatic start: untouched
    r = _compare(p0=RIDGE)
    stalled = [k for k in ("sharedFit", "separateFit") if r[k]["exitFlag"] == 0]
    assert stalled, "neither fit of the comparison was flagged"
    assert any("stalled from the start" in w for w in r["warnings"])
    assert any("F-test" in w for w in r["warnings"])
    # the caller's parameters are never replaced
    assert any(abs(float(row[1])) > 1000 for k in stalled for row in r[k]["params"])


def test_compare_datasets_with_a_held_parameter_keeps_it_in_every_start(
    starts: list[Any],
) -> None:
    r = _compare("a", p0=[-3975.0, 3977.0, -3.0], fixed=[False, False, True])
    assert starts, "no alternative start was tried"  # the comparison's own fits are not spied
    assert all(row[2] == -3.0 for s in starts for row in s), starts
    assert all(float(row[2]) == -3.0 for row in r["sharedFit"]["params"])
