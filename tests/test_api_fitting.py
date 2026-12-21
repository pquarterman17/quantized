"""Integration tests for /api/fitting (TestClient). Math is golden in
test_calc_fitting; here we prove the transport: models list, autoguess, fit."""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)


def test_list_models_has_linear_with_param_names() -> None:
    resp = client.get("/api/fitting/models")
    assert resp.status_code == 200
    models = resp.json()["models"]
    by_name = {m["name"]: m for m in models}
    assert "Linear" in by_name
    assert by_name["Linear"]["paramNames"] == ["m", "b"]
    assert by_name["Linear"]["nParams"] == 2


def test_autoguess_returns_param_vector() -> None:
    x = list(np.linspace(0, 10, 50))
    y = [2.0 * v + 1.0 for v in x]
    resp = client.post("/api/fitting/autoguess", json={"model": "Linear", "x": x, "y": y})
    assert resp.status_code == 200
    assert len(resp.json()["p0"]) == 2


def test_fit_linear_recovers_slope_intercept() -> None:
    x = list(np.linspace(0, 10, 50))
    y = [2.0 * v + 1.0 for v in x]
    resp = client.post(
        "/api/fitting/fit",
        json={"model": "Linear", "x": x, "y": y, "p0": [1.0, 0.0]},
    )
    assert resp.status_code == 200
    out = resp.json()
    assert abs(out["params"][0] - 2.0) < 1e-6
    assert abs(out["params"][1] - 1.0) < 1e-6
    assert out["R2"] > 0.9999
    assert len(out["yFit"]) == len(x)


def test_fit_autoguesses_when_p0_omitted() -> None:
    x = list(np.linspace(0, 10, 50))
    y = [2.0 * v + 1.0 for v in x]
    resp = client.post("/api/fitting/fit", json={"model": "Linear", "x": x, "y": y})
    assert resp.status_code == 200
    assert abs(resp.json()["params"][0] - 2.0) < 1e-6


def test_unknown_model_is_422() -> None:
    resp = client.post(
        "/api/fitting/fit", json={"model": "NoSuchModel", "x": [0, 1], "y": [0, 1]}
    )
    assert resp.status_code == 422


def _outlier_linear() -> tuple[list[float], list[float]]:
    """y = 2x + 1 on 0..10 with a single big outlier on the last point."""
    x = list(np.linspace(0.0, 10.0, 11))
    y = [2.0 * v + 1.0 for v in x]
    y[-1] += 50.0  # corrupt the last point
    return x, y


def test_fit_dy_downweights_outlier() -> None:
    """Weighting engages: a large dy on the outlier pulls the slope back toward
    the true value, closer than the unweighted fit that the outlier drags up."""
    x, y = _outlier_linear()
    unweighted = client.post(
        "/api/fitting/fit", json={"model": "Linear", "x": x, "y": y, "p0": [1.0, 0.0]}
    ).json()
    dy = [1.0] * len(x)
    dy[-1] = 1000.0  # down-weight the corrupted point
    weighted = client.post(
        "/api/fitting/fit",
        json={"model": "Linear", "x": x, "y": y, "p0": [1.0, 0.0], "dy": dy},
    ).json()
    # Unweighted slope is dragged well above 2; weighted recovers ~2.
    assert abs(weighted["params"][0] - 2.0) < 0.05
    assert abs(weighted["params"][0] - 2.0) < abs(unweighted["params"][0] - 2.0)


def test_fit_dy_takes_precedence_over_weights() -> None:
    """When both are sent, dy (1/dy^2) wins over the legacy raw weights vector."""
    x, y = _outlier_linear()
    dy = [1.0] * len(x)
    dy[-1] = 1000.0
    dy_only = client.post(
        "/api/fitting/fit",
        json={"model": "Linear", "x": x, "y": y, "p0": [1.0, 0.0], "dy": dy},
    ).json()
    both = client.post(
        "/api/fitting/fit",
        json={
            "model": "Linear",
            "x": x,
            "y": y,
            "p0": [1.0, 0.0],
            "dy": dy,
            "weights": [1.0] * len(x),  # contradictory raw weights, must be ignored
        },
    ).json()
    assert both["params"] == dy_only["params"]


def test_fit_dy_wrong_length_is_422() -> None:
    x, y = _outlier_linear()
    resp = client.post(
        "/api/fitting/fit",
        json={"model": "Linear", "x": x, "y": y, "dy": [1.0, 1.0]},
    )
    assert resp.status_code == 422


def test_fit_dy_nonpositive_is_422() -> None:
    x, y = _outlier_linear()
    dy = [1.0] * len(x)
    dy[3] = 0.0  # a zero error would demand infinite weight
    resp = client.post(
        "/api/fitting/fit",
        json={"model": "Linear", "x": x, "y": y, "dy": dy},
    )
    assert resp.status_code == 422


def test_bootstrap_roundtrip() -> None:
    import numpy as np

    x = list(np.linspace(0, 5, 40))
    y = [1.0 + 2.0 * v + 0.05 * float(np.sin(31.0 * v)) for v in x]
    resp = client.post(
        "/api/fitting/bootstrap",
        json={"model": "Linear", "x": x, "y": y, "p0": [0.5, 1.0], "n_boot": 60, "seed": 2},
    )
    assert resp.status_code == 200
    out = resp.json()
    assert out["ciLow"][0] <= 2.0 <= out["ciHigh"][0]  # Linear params are [m, b]
    assert out["n_boot"] >= 30


def test_bootstrap_return_samples_flag() -> None:
    """return_samples (gap #29) is opt-in and off by default; when set it
    threads through to boot_samples, the corner-plot export's input."""
    x = list(np.linspace(0, 5, 40))
    y = [1.0 + 2.0 * v + 0.05 * float(np.sin(31.0 * v)) for v in x]
    body = {"model": "Linear", "x": x, "y": y, "p0": [0.5, 1.0], "n_boot": 60, "seed": 2}

    off = client.post("/api/fitting/bootstrap", json=body)
    assert off.status_code == 200
    assert "boot_samples" not in off.json()

    on = client.post("/api/fitting/bootstrap", json={**body, "return_samples": True})
    assert on.status_code == 200
    out = on.json()
    assert "boot_samples" in out
    assert len(out["boot_samples"]) == out["n_boot"]
    assert len(out["boot_samples"][0]) == 2  # Linear has 2 params


def test_scan_job_returns_429_when_queue_full(monkeypatch) -> None:
    """ROBUSTNESS #4 end-to-end: admission refusal maps to HTTP 429, not 500/422.

    Bound monkeypatched to 0 so the very first submit is refused -- proves the
    route-layer JobQueueFullError translation, not just the store unit behavior.
    """
    import quantized.jobs as jobs_mod

    monkeypatch.setattr(jobs_mod, "_PENDING_ADMISSION_BOUND", 0)
    x = [float(v) for v in range(12)]
    y = [2.0 * v + 1.0 for v in x]
    resp = client.post("/api/fitting/scan/job", json={"x": x, "y": y})
    assert resp.status_code == 429
    assert "full" in resp.json()["detail"]


# ── held start outside its bounds (P2.7 review) ─────────────────────────────
# curve_fit clips every start into its bounds, held ones included, so without
# a route-boundary check a held value would silently move yet report "held".


def _line() -> tuple[list[float], list[float]]:
    x = list(np.linspace(0, 10, 50))
    return x, [2.0 * v + 1.0 for v in x]


def test_fit_refuses_a_held_start_outside_its_bounds() -> None:
    x, y = _line()
    resp = client.post(
        "/api/fitting/fit",
        json={"model": "Linear", "x": x, "y": y, "p0": [5.0, 0.0],
              "lower": [-10.0, -10.0], "upper": [2.0, 10.0], "fixed": [True, False]},
    )
    assert resp.status_code == 422
    assert resp.json()["detail"] == 'parameter "m" is held at 5, outside its bounds'


def test_fit_keeps_a_held_start_inside_its_bounds() -> None:
    x, y = _line()
    resp = client.post(
        "/api/fitting/fit",
        json={"model": "Linear", "x": x, "y": y, "p0": [1.5, 0.0],
              "lower": [-10.0, -10.0], "upper": [2.0, 10.0], "fixed": [True, False]},
    )
    assert resp.status_code == 200
    assert resp.json()["params"][0] == 1.5


def test_fit_still_clips_a_free_start_outside_its_bounds() -> None:
    # Unchanged behaviour: a FREE start outside the box is the solver's to clip.
    x, y = _line()
    resp = client.post(
        "/api/fitting/fit",
        json={"model": "Linear", "x": x, "y": y, "p0": [5.0, 0.0],
              "lower": [-10.0, -10.0], "upper": [2.0, 10.0]},
    )
    assert resp.status_code == 200


# ── error estimates / weighting options (fitting audit findings 3 and 12) ─────


def _decay_body() -> dict[str, object]:
    x = np.linspace(0.0, 10.0, 50)
    dy = 0.05 + 0.02 * x
    y = 3.0 * np.exp(-x / 2.0) + 0.3 + 0.7 * dy * np.cos(5 * x)
    return {"model": "Exponential Decay", "x": x.tolist(), "y": y.tolist(), "dy": dy.tolist()}


def test_fit_defaults_to_jtj_scaled_errors_and_reports_both_methods() -> None:
    out = client.post("/api/fitting/fit", json=_decay_body()).json()
    assert out["covariance"] == "jtj" and out["errorsScaled"] is True
    assert out["errors"] == out["errorsJtj"]
    assert all(e is not None and e > 0 for e in out["errorsHessian"])


def test_fit_hessian_covariance_is_selectable() -> None:
    out = client.post("/api/fitting/fit", json={**_decay_body(), "covariance": "hessian"}).json()
    assert out["covariance"] == "hessian" and out["errors"] == out["errorsHessian"]
    bad = client.post("/api/fitting/fit", json={**_decay_body(), "covariance": "nope"})
    assert bad.status_code == 422


def test_fit_scale_errors_off_gives_absolute_errors() -> None:
    scaled = client.post("/api/fitting/fit", json=_decay_body()).json()
    absolute = client.post("/api/fitting/fit", json={**_decay_body(), "scale_errors": False}).json()
    assert absolute["errorsScaled"] is False
    ratio = np.array(scaled["errors"]) / np.array(absolute["errors"])
    np.testing.assert_allclose(ratio, np.sqrt(scaled["chiSqRed"]), rtol=1e-9)


def test_fit_direct_weighting_uses_the_weight_column_as_is() -> None:
    body = _decay_body()
    dy = np.array(body.pop("dy"))  # type: ignore[arg-type]
    via_dy = client.post("/api/fitting/fit", json={**body, "dy": dy.tolist()}).json()
    direct = client.post("/api/fitting/fit", json={**body, "weights": (1 / dy**2).tolist()}).json()
    np.testing.assert_allclose(direct["params"], via_dy["params"], rtol=1e-12)
    bad = client.post("/api/fitting/fit", json={**body, "weights": [-1.0] * dy.size})
    assert bad.status_code == 422


def test_fit_accepts_null_for_an_open_bound() -> None:
    """A browser serialises an open bound (Infinity) as null; /fit answered
    422 to it, so custom start values with any open bound could not be fit
    (found driving the real app)."""
    x = np.linspace(0.0, 20.0, 60)
    y = 5.0 * np.exp(-((x - 10.0) ** 2) / (2 * 1.5**2))
    body = {"model": "Gaussian", "x": x.tolist(), "y": y.tolist(), "p0": [8.0, 9.0, 1.0],
            "lower": [None, None, 0.0], "upper": [8.0, None, None]}
    resp = client.post("/api/fitting/fit", json=body)
    assert resp.status_code == 200
    out = resp.json()
    # ...and the amplitude, started exactly ON its upper bound, moves (item 3).
    np.testing.assert_allclose(out["params"], [5.0, 10.0, 1.5], rtol=1e-5)
    assert out["exitFlag"] == 1


def test_fit_names_each_parameter() -> None:
    """The quick-fit chip and report name the values; p0/p1 were the stand-in
    because /fit did not say what `params` holds."""
    x = list(np.linspace(0, 10, 50))
    line = [2.0 * v + 1.0 for v in x]
    decay = [float(np.exp(-v / 3) + 0.1) for v in x]
    cases = (("Linear", ["m", "b"], line), ("Gaussian", ["A", "μ", "σ"], decay),
             ("Exponential Decay", ["A", "τ", "C"], decay))
    for model, names, y in cases:
        out = client.post("/api/fitting/fit", json={"model": model, "x": x, "y": y}).json()
        assert out["paramNames"] == names
        assert len(out["params"]) == len(names)
