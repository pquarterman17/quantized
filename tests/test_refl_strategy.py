"""Fringe seeding and global search (calc.refl_strategy), on a synthetic film."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.refl_fit import fit_reflectivity
from quantized.calc.refl_strategy import fringe_seed_fit, global_search_fit
from quantized.calc.reflectivity import parratt_refl

TRUE_T = 800.0


def _problem(
    start: float = 880.0, vary_t: bool = True
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    q = np.linspace(0.01, 0.3, 300)
    layers = [[0, 0, 0, 0], [TRUE_T, 3.0e-5, 0, 4.0], [0, 2.07e-5, 0, 3.0]]
    rng = np.random.default_rng(2)
    r = parratt_refl(q, layers) * (1 + 0.03 * rng.standard_normal(q.size))
    ch = [{"q": q, "r": r, "dr": 0.03 * r, "spin": None}]
    ps = [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": start, "vary": vary_t, "min": 400.0, "max": 1500.0},
        {"name": "L1.sld", "value": 3.0e-5},
        {"name": "L1.roughness", "value": 4.0},
        {"name": "L2.sld", "value": 2.07e-5},
        {"name": "L2.roughness", "value": 3.0},
        {"name": "scale", "value": 1.0},
        {"name": "background", "value": 0.0},
    ]
    return ps, ch


def _t(res: dict[str, Any]) -> float:
    return next(float(p["value"]) for p in res["parameters"] if p["name"] == "L1.thickness")


def test_local_fit_is_trapped_but_fringe_seed_finds_the_film() -> None:
    ps, ch = _problem()
    plain = fit_reflectivity(ps, ch, weighting="dr")
    assert abs(_t(plain) - TRUE_T) > 5  # a start 80 A off ends on a neighbouring fringe
    seeded = fringe_seed_fit(ps, ch, weighting="dr")
    assert abs(_t(seeded) - TRUE_T) < 1.0
    assert seeded["strategy"]["seeded_from_fringes"] is True
    assert "fringes give a stack thickness" in seeded["strategy"]["message"]


def test_no_free_thickness_says_so_and_returns_the_users_fit() -> None:
    ps, ch = _problem(vary_t=False)
    ps[3]["vary"], ps[3]["min"], ps[3]["max"] = True, 0.5, 20.0
    out = fringe_seed_fit(ps, ch, weighting="dr")
    assert out["strategy"]["seeded_from_fringes"] is False
    assert "no interior layer thickness is free" in out["strategy"]["message"]


def test_global_search_is_repeatable_and_states_its_time() -> None:
    ps, ch = _problem(start=1300.0)
    a = global_search_fit(ps, ch, seed=3, budget_s=20.0, weighting="dr", max_nfev=100)
    b = global_search_fit(ps, ch, seed=3, budget_s=20.0, weighting="dr", max_nfev=100)
    assert a["strategy"]["method"] == "global search" and "s" in a["strategy"]["message"]
    assert _t(a) == pytest.approx(_t(b), rel=1e-3)


def test_route_rejects_the_options_on_the_sync_route_and_together() -> None:
    ps, ch = _problem()
    body = {
        "parameters": ps,
        "channels": [{k: ch[0][k].tolist() for k in ("q", "r", "dr")}],
        "seed_from_fringes": True,
    }
    c = TestClient(create_app())
    assert c.post("/api/reflectivity/fit", json=body).status_code == 422
    both = {**body, "global_search": True}
    assert c.post("/api/reflectivity/fit/job", json=both).status_code == 422


@pytest.mark.parametrize("option", ["seed_from_fringes", "global_search"])
def test_job_options_get_the_job_budget_not_the_single_fit_deadline(
    option: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    import time

    from quantized.routes import reflectivity as route

    seen: dict[str, Any] = {}

    def fake(params: Any, chans: Any, **kw: Any) -> dict[str, Any]:
        seen.update(kw)
        return fit_reflectivity(params, chans, max_nfev=5)

    monkeypatch.setattr(route, "fringe_seed_fit", fake)
    monkeypatch.setattr(route, "global_search_fit", fake)
    ps, ch = _problem()
    body = {
        "parameters": ps,
        "channels": [{k: ch[0][k].tolist() for k in ("q", "r", "dr")}],
        option: True,
    }
    c = TestClient(create_app())
    job_id = c.post("/api/reflectivity/fit/job", json=body).json()["job_id"]
    end = time.monotonic() + 60.0
    snap: dict[str, Any] = {}
    while time.monotonic() < end:
        snap = c.get(f"/api/jobs/{job_id}").json()
        if snap["status"] in ("done", "error", "cancelled"):
            break
        time.sleep(0.05)
    assert snap["status"] == "done", c.get(f"/api/jobs/{job_id}/result").text
    assert seen["deadline_s"] == route.MULTISTART_DEADLINE_S > route.FIT_DEADLINE_S
