"""surface_fit: bounded 2D least-squares fitting (calc/surface_fit.py).

Verified by synthetic recovery — generate data from known parameters, fit, and
check the optimiser recovers them. (Exact MATLAB parity needs a golden freeze;
Nelder-Mead↔fminsearch matches ~1e-5..1e-16 on clean data, so recovery is a
sound proxy here.)
"""

from __future__ import annotations

import numpy as np
import pytest
from scipy.optimize import curve_fit

from quantized.calc.surface_fit import surface_auto_guess, surface_fit
from quantized.calc.surface_models import get_surface_model


def _grid(n: int = 21, lo: float = -5.0, hi: float = 5.0) -> tuple[np.ndarray, np.ndarray]:
    gx, gy = np.meshgrid(np.linspace(lo, hi, n), np.linspace(lo, hi, n))
    return gx.ravel(), gy.ravel()


def test_recovers_a_2d_gaussian() -> None:
    x, y = _grid()
    true = [10.0, 1.0, 1.5, -1.0, 2.0, 2.0]  # A, x0, sx, y0, sy, z0
    z = get_surface_model("2D Gaussian").func(true, x, y)
    # Lower-bound the widths positive to remove the sx -> -sx sign ambiguity.
    res = surface_fit(
        x, y, z, "2D Gaussian",
        p0=[8.0, 0.5, 1.0, -0.5, 1.5, 1.0],
        lower=[0.0, -np.inf, 0.05, -np.inf, 0.05, -np.inf],
    )
    np.testing.assert_allclose(res["params"], true, rtol=2e-2, atol=2e-2)
    assert res["r2"] > 0.9999
    assert res["exit_flag"] == 1
    assert np.all(np.isfinite(res["errors"]))
    assert np.all(res["errors"] >= 0)


def test_plane_recovers_exact_coefficients() -> None:
    x, y = _grid(n=11)
    z = 2.0 * x + 3.0 * y + 1.0
    res = surface_fit(x, y, z, "Plane", p0=[0.0, 0.0, 0.0])
    np.testing.assert_allclose(res["params"], [2.0, 3.0, 1.0], rtol=1e-6, atol=1e-6)
    assert res["r2"] == pytest.approx(1.0, abs=1e-9)
    assert res["rmse"] == pytest.approx(0.0, abs=1e-6)


def test_bounds_are_respected() -> None:
    x, y = _grid(n=11)
    z = get_surface_model("2D Gaussian").func([10.0, 1.0, 1.5, -1.0, 2.0, 2.0], x, y)
    # Cap the amplitude below the true value — the fit must not exceed the bound.
    res = surface_fit(
        x, y, z, "2D Gaussian",
        p0=[5.0, 0.0, 1.0, 0.0, 1.0, 0.0],
        lower=[0.0, -5, 0.05, -5, 0.05, -5],
        upper=[6.0, 5, 5, 5, 5, 5],
    )
    assert res["params"][0] <= 6.0 + 1e-6  # amplitude capped


def test_p0_wrong_size_raises() -> None:
    x, y = _grid(n=5)
    z = np.zeros_like(x)
    with pytest.raises(ValueError, match="p0 must have 6 elements"):
        surface_fit(x, y, z, "2D Gaussian", p0=[1.0, 2.0, 3.0])


def test_bounds_wrong_size_raises() -> None:
    x, y = _grid(n=5)
    z = np.zeros_like(x)
    with pytest.raises(ValueError, match="lower must have 3 elements"):
        surface_fit(x, y, z, "Plane", p0=[0.0, 0.0, 0.0], lower=[0.0, 0.0])


def test_result_shapes() -> None:
    x, y = _grid(n=9)
    z = 1.0 + x - y
    res = surface_fit(x, y, z, "Plane", p0=[0.0, 0.0, 0.0])
    assert res["z_fit"].shape == x.shape
    assert res["residuals"].shape == x.shape
    assert res["param_names"] == ["a", "b", "c"]
    assert res["n_points"] == x.size
    assert res["n_free"] == 3


# ── surface_auto_guess ────────────────────────────────────────────────────
def test_auto_guess_gaussian_in_the_ballpark() -> None:
    x, y = _grid()
    true = [10.0, 1.0, 1.5, -1.0, 2.0, 2.0]
    z = get_surface_model("2D Gaussian").func(true, x, y)
    g = surface_auto_guess("2D Gaussian", x, y, z)
    assert g.size == 6
    assert g[0] == pytest.approx(10.0, rel=0.1)  # amplitude ~ zmax - zmin
    assert g[1] == pytest.approx(1.0, abs=0.5)  # weighted centroid near x0
    assert g[3] == pytest.approx(-1.0, abs=0.5)  # near y0
    assert g[5] == pytest.approx(z.min())  # z0 = baseline


def test_auto_guess_plane_solves_normal_equations() -> None:
    x, y = _grid(n=11)
    z = 2.0 * x + 3.0 * y + 1.0
    g = surface_auto_guess("Plane", x, y, z)
    np.testing.assert_allclose(g, [2.0, 3.0, 1.0], rtol=1e-9, atol=1e-9)


def test_auto_guess_pseudo_voigt_has_eta() -> None:
    x, y = _grid(n=9)
    z = get_surface_model("2D Gaussian").func([5.0, 0.0, 1.0, 0.0, 1.0, 0.0], x, y)
    g = surface_auto_guess("2D Pseudo-Voigt", x, y, z)
    assert g.size == 7
    assert g[6] == pytest.approx(0.5)  # eta default


def test_surface_fit_without_p0_uses_auto_guess() -> None:
    x, y = _grid()
    true = [10.0, 1.0, 1.5, -1.0, 2.0, 2.0]
    z = get_surface_model("2D Gaussian").func(true, x, y)
    res = surface_fit(
        x, y, z, "2D Gaussian",
        lower=[0.0, -np.inf, 0.05, -np.inf, 0.05, -np.inf],
    )  # no p0 -> auto-guessed
    np.testing.assert_allclose(res["params"], true, rtol=3e-2, atol=3e-2)
    assert res["r2"] > 0.999


@pytest.mark.parametrize("scale", [1.0, 1e-9, 1e-12])
def test_r2_does_not_depend_on_the_units_of_z(scale: float) -> None:
    """z in small units (emu, A m^2) read R^2 ~ 1 for a plane fitted to pure noise."""
    x, y = (a.ravel() for a in np.meshgrid(np.linspace(0, 1, 8), np.linspace(0, 1, 8)))
    z = scale * np.random.default_rng(1).normal(size=64)
    amat = np.column_stack([x, y, np.ones(64)])
    res = z - amat @ np.linalg.lstsq(amat, z, rcond=None)[0]
    want = 1 - np.sum(res**2) / np.sum((z - z.mean()) ** 2)
    assert surface_fit(x, y, z, "Plane", linear=True)["r2"] == pytest.approx(want, rel=1e-9)


def test_r2_of_constant_z_is_not_a_number() -> None:
    x, y = (a.ravel() for a in np.meshgrid(np.arange(4.0), np.arange(4.0)))
    assert np.isnan(surface_fit(x, y, np.full(16, 3.0), "Plane", linear=True)["r2"])


_TERMS = {
    "Plane": lambda u, v: [u, v, u**0],
    "Paraboloid": lambda u, v: [u**2, v**2, u * v, u, v, u**0],
    "Polynomial 2D": lambda u, v: [u**0, u, v, u**2, u * v, v**2],
}


@pytest.mark.parametrize("model", list(_TERMS))
@pytest.mark.parametrize(("x0", "sx"), [(0.0, 1e-9), (1e5, 1.0)])
def test_linear_surface_fit_of_offset_or_small_x(model: str, x0: float, sx: float) -> None:
    """The reference fits in u, v (well conditioned); the same data in x = x0 + sx*u
    has the same fitted surface and RMSE. Raw powers of x lost both."""
    u, v = (a.ravel() for a in np.meshgrid(np.linspace(0, 1, 8), np.linspace(0, 1, 8)))
    z = 1 + 2 * u - 3 * v + 4 * u**2 + 0.01 * np.random.default_rng(1).normal(size=64)
    amat = np.column_stack(_TERMS[model](u, v))
    coef = np.linalg.lstsq(amat, z, rcond=None)[0]
    res = z - amat @ coef
    out = surface_fit(x0 + sx * u, v, z, model, linear=True)
    # z is rebuilt from raw coefficients (up to 4e10 here), so round-off limits the match.
    assert out["rmse"] == pytest.approx(np.sqrt(np.mean(res**2)), rel=1e-2)
    assert np.all(np.isfinite(out["errors"]))
    if x0 == 0.0:  # pure unit change: coefficients and errors rescale by powers of sx
        power = {"Plane": [1, 0, 0], "Paraboloid": [2, 0, 1, 1, 0, 0],
                 "Polynomial 2D": [0, 1, 0, 2, 1, 0]}[model]
        unit = sx ** -np.asarray(power, dtype=float)
        se = np.sqrt(np.diag(np.linalg.inv(amat.T @ amat)) * (res @ res) / (64 - amat.shape[1]))
        assert out["params"] == pytest.approx(coef * unit, rel=1e-8)
        assert out["errors"] == pytest.approx(se * unit, rel=1e-8)


@pytest.mark.parametrize("unit", [1.0, 1e-5, 1e-6])
def test_peak_errors_do_not_depend_on_the_units_of_x_and_y(unit: float) -> None:
    """A Gaussian with x, y in metres (~1e-6) had NaN or 10 %-wrong errors."""
    u, v = (a.ravel() for a in np.meshgrid(np.linspace(0, 1, 8), np.linspace(0, 1, 8)))

    def gauss(uv: tuple[np.ndarray, np.ndarray], a, x0, sx, y0, sy, z0):  # type: ignore[no-untyped-def]
        x, y = uv
        return a * np.exp(-((x - x0) ** 2 / (2 * sx**2) + (y - y0) ** 2 / (2 * sy**2))) + z0

    true = np.array([10, 0.45, 0.15, 0.55, 0.2, 1])
    z = gauss((u, v), *true) + 0.1 * np.random.default_rng(1).normal(size=64)
    popt, cov = curve_fit(gauss, (u, v), z, p0=true)
    out = surface_fit(u * unit, v * unit, z, "2D Gaussian")
    scale = np.array([1, unit, unit, unit, unit, 1])
    assert out["params"] == pytest.approx(popt * scale, rel=1e-4)
    assert out["errors"] == pytest.approx(np.sqrt(np.diag(cov)) * scale, rel=1e-2)


@pytest.mark.parametrize("model", ["Plane", "Paraboloid", "Polynomial 2D"])
def test_offset_x_y_errors_are_the_least_squares_ones(model: str) -> None:
    """The simplex path took them from a finite-difference Hessian: up to 6 times off, or NaN."""
    rng = np.random.default_rng(11)
    u, v = rng.uniform(-3, 3, 25), rng.uniform(-2, 2, 25)
    z = 1e6 * (1 + u + 0.5 * v + u * u - 0.3 * u * v + rng.normal(0, 0.05, 25))
    errors = surface_fit(u + 2000, v + 1000, z, model)["errors"]
    # the highest-order coefficients and their errors do not depend on the offset
    centred = surface_fit(u, v, z, model, linear=True)["errors"]
    top = {"Plane": [0, 1], "Paraboloid": [0, 1, 2], "Polynomial 2D": [3, 4, 5]}[model]
    np.testing.assert_allclose(errors[top], centred[top], rtol=1e-6)
    assert np.all(np.isfinite(errors))


def test_constant_z_can_be_rebuilt() -> None:
    x = np.arange(10.0)
    r = surface_fit(x, x**2, np.full(10, 0.1), "Plane", linear=True)
    assert "warnings" not in r and np.isnan(r["r2"])
