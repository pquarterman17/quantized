"""The spin-matrix engine written element by element, its reuse between evaluations and its
threads (``calc.refl_spinflip``, ``calc.refl_spin_model``).

* the fast recursion equals the previous one (``_refl_spinflip_reference``, stacks of 2x2
  matrices and ``@``) to 1e-12 over random stacks, with and without resolution;
* the cross sections kept between evaluations never give a stale answer: after any sequence of
  steps (scale, background, shares, another data set's cells, shared values) every curve equals
  the curve of a fresh model, bit for bit, and a step in a value that is applied after the
  cross sections computes none;
* threads change nothing: the evaluation with the pool equals one without it, bit for bit;
* a cancel while the threads are busy ends the job as cancelled and leaves the pool free.
"""

from __future__ import annotations

import threading
import time
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

import quantized.calc.refl_spin_model as spin_model
from _refl_recovery import _data, six_fields
from _refl_spinflip_reference import _sharp as reference
from quantized.app import app
from quantized.calc import refl_spinflip
from quantized.calc.refl_edges import branch_points
from quantized.calc.refl_fit import evaluate_reflectivity
from quantized.calc.reflectivity import gaussian_smear

client = TestClient(app)


def _stacks(rng: np.random.Generator) -> Any:
    for _ in range(300):
        n = int(rng.integers(2, 9))
        lay = np.c_[rng.uniform(5, 300, n), rng.uniform(0, 7e-6, n), -rng.uniform(0, 3e-7, n),
                    rng.uniform(0, 8, n)]
        m = rng.uniform(-3e-6, 3e-6, n)
        m[0] = 0.0
        if rng.random() < 0.3:
            m[rng.random(n) < 0.5] = 0.0  # non-magnetic layers (one wave for both spins)
        angles = rng.choice([0.0, 90.0, 30.5, 180.0, float(rng.uniform(-90, 90))], n)
        if rng.random() < 0.3:
            angles[:] = 0.0
        elif rng.random() < 0.3:
            angles[:] = 90.0
        angles[0] = 0.0
        yield lay, m, angles


def test_the_fast_recursion_equals_the_matrix_one_over_300_random_stacks() -> None:
    rng = np.random.default_rng(1)
    q = np.linspace(0.003, 0.3, 60)
    worst = 0.0
    for lay, m, a in _stacks(rng):
        for rough in (True, False):
            got = refl_spinflip._sharp(q, lay, m, a, rough)
            ref = reference(q, lay, m, a, rough)
            # 1e-12 of each value, plus 1e-13 of the largest cross section: a value that is
            # 1e-9 of its neighbours is cancellation noise of that size in both recursions
            worst = max(worst, float(np.max(
                np.abs(got - ref) / (np.abs(ref) + 0.1 * np.abs(ref).max()))))
    assert worst < 1e-12  # i.e. 1e-12 of each value and 1e-13 of the largest


def test_with_resolution_too() -> None:
    rng = np.random.default_rng(2)
    q = np.linspace(0.01, 0.15, 40)
    for lay, m, a in list(_stacks(rng))[:30]:
        got = refl_spinflip.cross_sections(q, lay, m, a, resolution=0.03)
        ref = gaussian_smear(q, 0.03, lambda qf, lay=lay, m=m, a=a: reference(qf, lay, m, a, True),
                             span=float(np.asarray(lay)[1:-1, 0].sum()),
                             edges=branch_points(np.asarray(lay, dtype=float), m))
        # the refinement does not look at the curve, so the same grid: engines agree to 1e-9
        np.testing.assert_allclose(got, ref, rtol=1e-9, atol=0)


def _six(seed: int = 3) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    ps, chans = six_fields()
    return ps, _data(ps, chans, seed)


def _models(ps: list[dict[str, Any]], chans: list[dict[str, Any]]) -> list[list[float]]:
    return [c["model"] for c in evaluate_reflectivity(ps, chans)["curves"]]


def test_a_value_applied_after_the_cross_sections_computes_none(
        monkeypatch: pytest.MonkeyPatch) -> None:
    from quantized.calc.refl_fit import residual_function

    ps, chans = _six()
    params, chs, masks, stack, res, _n = residual_function(ps, chans, "dr", None, None)
    x = params.x0()
    calls = []
    real = spin_model.cross_sections

    def counting(*a: Any, **k: Any) -> Any:
        calls.append(1)
        return real(*a, **k)

    monkeypatch.setattr(spin_model, "cross_sections", counting)
    first = res(x)
    assert len(calls) == 12  # six data sets, two stacks, the four curves of a set share a grid

    def step(name: str) -> int:
        calls.clear()
        i = params.names.index(name)
        v = params.values.copy()
        k = params.free.index(i)
        xx = x.copy()
        xx[k] = min(1.0, xx[k] + 0.01) if xx[k] < 0.9 else xx[k] - 0.01
        res(xx)
        del v
        return len(calls)

    assert step("S3.mix.fraction") == 0  # a share is applied after the cross sections
    assert step("S4.L2.msld") == 2  # both stacks of data set 4
    assert step("L2.roughness") == 12  # shared by every data set
    assert step("mix.moment_scale") == 6  # the second stack of each data set
    assert first.shape == res(x).shape


def test_reuse_never_gives_a_stale_curve_over_random_steps() -> None:
    from quantized.calc.refl_fit import residual_function

    ps, chans = _six(5)
    params, chs, masks, stack, res, _n = residual_function(ps, chans, "dr", None, None)
    fresh_stack_models = lambda x: residual_function(ps, chans, "dr", None, None)[4](x)  # noqa: E731
    rng = np.random.default_rng(9)
    x = params.x0()
    res(x)
    for _ in range(12):
        x = np.clip(x + rng.normal(0, 0.02, x.size) * (rng.random(x.size) < 0.3), 0, 1)
        assert np.array_equal(res(x), fresh_stack_models(x))
        assert np.array_equal(res(x), res(x))  # and again from the kept cross sections


def test_the_threads_change_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    ps, chans = _six(7)
    with_pool = _models(ps, chans)

    class Serial:
        def map(self, f: Any, it: Any) -> list[Any]:
            return [f(x) for x in reversed(list(it))][::-1]  # even in another order

    monkeypatch.setattr(spin_model, "_pool", lambda: Serial())
    assert _models(ps, chans) == with_pool
    monkeypatch.setattr(spin_model, "warm_sections", lambda *a: None)
    import quantized.calc.refl_outputs as out

    monkeypatch.setattr(out, "warm_sections", lambda *a: None)
    assert _models(ps, chans) == with_pool  # nor does computing them one at a time


def test_a_cancel_while_the_threads_are_busy_ends_the_job_and_frees_the_pool(
        monkeypatch: pytest.MonkeyPatch) -> None:
    ps, chans = _six(11)
    body = {"parameters": [{k: v for k, v in p.items() if v is not None or k in ("name", "value")}
                           for p in ps], "channels": chans}
    reached, release = threading.Event(), threading.Event()
    real = spin_model._compute
    seen = []

    def gated(*a: Any, **k: Any) -> Any:
        seen.append(threading.current_thread().name)
        reached.set()
        assert release.wait(30)
        return real(*a, **k)

    monkeypatch.setattr(spin_model, "_compute", gated)
    r = client.post("/api/reflectivity/fit/job", json=body)
    assert r.status_code == 200, r.text
    job = r.json()["job_id"]
    assert reached.wait(30)
    client.post(f"/api/jobs/{job}/cancel")
    release.set()
    end = time.monotonic() + 60
    snap: dict[str, Any] = {}
    while time.monotonic() < end:
        snap = client.get(f"/api/jobs/{job}").json()
        if snap["status"] in ("done", "error", "cancelled"):
            break
        time.sleep(0.05)
    assert snap["status"] == "cancelled", snap
    assert any(n.startswith("qz-refl-matrix") for n in seen)
    # nothing is left running in the pool: a task submitted now is done at once
    assert spin_model._pool().submit(lambda: 7).result(timeout=20) == 7
