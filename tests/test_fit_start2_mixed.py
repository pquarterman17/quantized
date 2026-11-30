"""Wave 26 fit-start2: a per-dataset model mix of registry and equation members.

The stalled-start check (``flag_stalled_user_start``) for a mix used to try the automatic start
only, because one equation member made the catalogue row incomplete. The mix now also tries the
registry members' catalogue start (the equation members take the automatic start, the only one an
equation has). The caller's parameters are never replaced.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.fit_models import FIT_MODELS, evaluate

client = TestClient(app)

X = np.linspace(0.2, 6.0, 60)
TRUTH = [1.836, 1.001, -3.012]
RIDGE = [-3975.0, 3977.0, 5e-6]
EQ = "1/(a + b*x^c)"  # the same curve as FarazdaghiHarris, written as an equation


def _curve(seed: int) -> dict[str, Any]:
    t = np.asarray(evaluate("FarazdaghiHarris", X, np.asarray(TRUTH, float)), float)
    y = t + np.random.default_rng(seed).normal(0, 0.002 * float(np.ptp(t)), X.shape)
    return {"x": [float(v) for v in X], "y": [float(v) for v in y]}


def _post(models: list[dict[str, Any]]) -> dict[str, Any]:
    resp = client.post("/api/fitting/global", json={
        "dataset_models": models, "datasets": [_curve(7), _curve(8)], "constraints": []})
    assert resp.status_code == 200, resp.text
    out: dict[str, Any] = resp.json()
    return out


def _stalled(r: dict[str, Any]) -> bool:
    return r["exitFlag"] == 0 and any("stalled from the start" in w for w in r["warnings"])


@pytest.fixture
def members_seen(monkeypatch: pytest.MonkeyPatch) -> list[list[Any]]:
    """The start of every member, for every solver call the route makes."""
    import quantized.routes._global_stalled as glue

    seen: list[list[Any]] = []
    real = glue.global_fit_models

    def spy(series: Any, members: Any, *a: Any, **kw: Any) -> dict[str, Any]:
        seen.append([list(m.p0) for m in members])
        out: dict[str, Any] = real(series, members, *a, **kw)
        return out

    monkeypatch.setattr(glue, "global_fit_models", spy)
    return seen


def test_a_mix_tries_the_registry_catalogue_start_after_the_automatic_one(
    members_seen: list[list[Any]], monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Force the automatic start to fail: only the mixed catalogue row can flag the stall."""
    import quantized.routes._global_stalled as glue

    good = [{"model": "FarazdaghiHarris", "p0": [1.8, 1.0, -3.0]},
            {"equation": EQ, "p0": [1.8, 1.0, -3.0]}]
    ok = _post(good)
    assert ok["exitFlag"] == 1 and not any("stalled" in w for w in ok["warnings"])
    members_seen.clear()
    bad = [{"model": "FarazdaghiHarris", "p0": RIDGE}, {"equation": EQ, "p0": [1.8, 1.0, -3.0]}]
    r = _post(bad)
    assert _stalled(r), r["warnings"]
    assert abs(float(r["params"][0][1])) > 1000  # the caller's ridge, not replaced
    cat = [float(v) for v in FIT_MODELS["FarazdaghiHarris"]["p0"]]
    assert members_seen[0][0] == RIDGE  # the caller's start is run first
    tried = [s[0] for s in members_seen[1:]]
    assert tried, "no alternative start was tried"

    # The automatic start made to fail: the mixed catalogue row still reaches a sound fit.
    members_seen.clear()
    real_auto = glue.auto_start
    monkeypatch.setattr(glue, "auto_start", lambda *a, **k: (_ for _ in ()).throw(ValueError("x")))
    monkeypatch.setattr(glue, "auto_guess", lambda *a, **k: (_ for _ in ()).throw(ValueError("x")))
    r2 = _post(bad)
    monkeypatch.setattr(glue, "auto_start", real_auto)
    assert [s[0] for s in members_seen[1:]] == [cat], members_seen
    assert abs(float(r2["params"][0][1])) > 1000
    assert _stalled(r2), r2["warnings"]  # flagged by the catalogue start alone
    assert "catalogue" in " ".join(r2["warnings"])


def test_a_mix_leaves_a_good_typed_start_alone(members_seen: list[list[Any]]) -> None:
    good = [{"model": "FarazdaghiHarris", "p0": [1.8, 1.0, -3.0]},
            {"equation": EQ, "p0": [1.8, 1.0, -3.0]}]
    r = _post(good)
    assert r["exitFlag"] == 1 and not any("stalled" in w for w in r["warnings"])
    assert len(members_seen) == 1  # no alternative start was even built


def test_a_mix_flags_a_stalled_equation_member_without_replacing_it() -> None:
    bad = [{"model": "FarazdaghiHarris", "p0": [1.8, 1.0, -3.0]}, {"equation": EQ, "p0": RIDGE}]
    r = _post(bad)
    assert _stalled(r), r["warnings"]
    assert abs(float(r["params"][1][1])) > 1000  # the equation member keeps the caller's start


def test_batch_fit_has_no_route_because_the_ui_batch_goes_through_fit() -> None:
    """The decision recorded in ``calc/batch_fit.py``: a route would skip the /fit guards."""
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    for path in (root / "src" / "quantized" / "routes").rglob("*.py"):
        assert "batch_fit" not in path.read_text(encoding="utf-8"), path
    section = root / "frontend/src/components/workshops/curvefit/CurveFitBatchSection.tsx"
    assert '"/api/fitting/fit"' in section.read_text(encoding="utf-8")
