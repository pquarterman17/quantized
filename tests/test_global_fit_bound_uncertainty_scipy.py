"""A global fit weighted by each series' bound uncertainty against scipy.

The app sends each series' bound column as ``dy``; the joint residual is the
stacked ``(y - f) / dy`` and, with "Scale errors with sqrt(reduced chi^2)" on
(the default), the errors are ``curve_fit(..., absolute_sigma=False)``'s on the
stacked problem; with it off, ``absolute_sigma=True``.
"""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient
from scipy.optimize import least_squares

from quantized.app import app

client = TestClient(app)
EQ = "y = A*exp(-x/tau) + c"
Data = list[tuple[np.ndarray, np.ndarray, np.ndarray]]


def _series() -> Data:
    rng = np.random.default_rng(11)
    out = []
    for amp, off, sig0 in ((2.0, 0.2, 0.02), (1.2, 0.1, 0.05)):
        x = np.linspace(0, 8, 30)
        err = sig0 * (1 + x)
        out.append((x, amp * np.exp(-x / 2.0) + off + rng.normal(0, err), err))
    return out


def _stacked(p: np.ndarray, data: Data) -> np.ndarray:
    tau = p[0]
    parts = []
    for i, (x, y, err) in enumerate(data):
        a, c = p[1 + 2 * i], p[2 + 2 * i]
        parts.append((y - (a * np.exp(-x / tau) + c)) / err)
    return np.concatenate(parts)


def _scipy(data: Data, scaled: bool) -> tuple[np.ndarray, np.ndarray]:
    tight = {"xtol": 1e-14, "ftol": 1e-14, "gtol": 1e-14}
    res = least_squares(_stacked, [1.5, 1, 0, 1, 0], args=(data,), **tight)
    jac = res.jac
    cov = np.linalg.inv(jac.T @ jac)
    if scaled:
        cov = cov * (2 * res.cost) / (len(res.fun) - len(res.x))
    return res.x, np.sqrt(np.diag(cov))


def _post(data: Data, **extra: object) -> dict[str, object]:
    with_dy = extra.pop("dy", True)
    body = {
        "equation": EQ,
        "datasets": [{"x": x.tolist(), "y": y.tolist(), **({"dy": e.tolist()} if with_dy else {})}
                     for x, y, e in data],
        "constraints": [{"param_name": "tau", "datasets": [0, 1]}],
        "p0": [[2.0, 1.5, 0.0], [1.0, 1.5, 0.0]],
        **extra,
    }
    out = client.post("/api/fitting/global", json=body)
    assert out.status_code == 200, out.text
    return out.json()  # type: ignore[no-any-return]


def _tau(fit: dict[str, object]) -> tuple[float, float]:
    grp = fit["shared"][0]  # type: ignore[index]
    return grp["value"], grp["error"]


def test_weighted_global_matches_scipy_scaled() -> None:
    data = _series()
    x, err = _scipy(data, scaled=True)
    tau, tau_err = _tau(_post(data))
    assert abs(tau - x[0]) < 2e-4 * x[0]
    assert abs(tau_err - err[0]) < 2e-3 * err[0]


def test_weighted_global_matches_scipy_absolute_sigma() -> None:
    data = _series()
    x, err = _scipy(data, scaled=False)
    tau, tau_err = _tau(_post(data, scale_errors=False))
    assert abs(tau - x[0]) < 2e-4 * x[0]
    assert abs(tau_err - err[0]) < 2e-3 * err[0]


def test_unweighted_ignores_scale_errors_and_differs_from_weighted() -> None:
    data = _series()
    plain = _tau(_post(data, dy=False))
    still = _tau(_post(data, dy=False, scale_errors=False))
    assert plain == still  # no other variance estimate: always scaled
    assert abs(plain[0] - _tau(_post(data))[0]) > 1e-4
