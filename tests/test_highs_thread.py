"""HiGHS must never run on a short-lived thread (calc/highs_thread.py).

scipy's HiGHS crashes the process nondeterministically on Windows
(``access violation`` / ``<freed thread state>``) when ``linprog`` runs on a
thread that then exits -- which is what a sync route does on a ``TestClient``
used without ``with`` (a fresh anyio worker per request). That crashed the
xdist worker running ``test_fit_robust.py::test_routes`` in CI. The crash is
load-dependent, so these tests assert the load-invariant property instead:
the thread that runs the solver outlives its caller.
"""

from __future__ import annotations

import threading
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc import fit_quantile


@pytest.fixture
def solver_threads(monkeypatch: pytest.MonkeyPatch) -> list[threading.Thread]:
    """Record the thread each ``linprog`` call actually runs on."""
    seen: list[threading.Thread] = []
    real = fit_quantile.linprog

    def spy(*a: Any, **k: Any) -> Any:
        seen.append(threading.current_thread())
        return real(*a, **k)

    monkeypatch.setattr(fit_quantile, "linprog", spy)
    return seen


def _xy() -> tuple[np.ndarray, np.ndarray]:
    x = np.linspace(0.0, 10.0, 40)
    return x, 0.7 * x + 1.0 + 0.3 * np.sin(5 * x)


def test_solver_outlives_a_short_lived_caller(solver_threads: list[threading.Thread]) -> None:
    x, y = _xy()
    caller = threading.Thread(target=fit_quantile.quantile_fit, args=(x, y, 0.9, 2))
    caller.start()
    caller.join()
    assert len(solver_threads) == 1
    assert solver_threads[0] is not caller
    assert solver_threads[0].is_alive()  # a dead thread here is the crash shape


def test_route_without_lifespan_solves_on_a_persistent_thread(
    solver_threads: list[threading.Thread],
) -> None:
    # The CI shape: no `with`, so every request gets a fresh loop + worker.
    x, y = _xy()
    body = {"x": x.tolist(), "y": y.tolist(), "tau": 0.9, "degree": 2}
    for _ in range(3):
        r = TestClient(create_app()).post("/api/fitting/quantile-fit", json=body)
        assert r.status_code == 200
    assert len(solver_threads) == 3
    assert len({id(t) for t in solver_threads}) == 1  # one thread, every request
    assert solver_threads[0].is_alive()


def test_every_highs_caller_goes_through_the_persistent_thread() -> None:
    """The class, not the instance: any module that reaches scipy's HiGHS (``linprog``,
    ``milp``, ``method="highs"``) must route it through ``run_on_highs_thread``, or a
    later caller on a short-lived thread brings the worker crash back."""
    from pathlib import Path

    src = Path(__file__).resolve().parents[1] / "src" / "quantized"
    needles = ("linprog", "milp", 'method="highs"', "method='highs'")
    offenders = []
    for path in sorted(src.rglob("*.py")):
        if path.name == "highs_thread.py":
            continue
        text = path.read_text(encoding="utf-8")
        if any(n in text for n in needles) and "run_on_highs_thread" not in text:
            offenders.append(str(path.relative_to(src)))
    assert not offenders, f"HiGHS called outside calc/highs_thread.py: {offenders}"
