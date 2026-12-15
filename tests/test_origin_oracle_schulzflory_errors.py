"""SchulzFlory's standard errors: what Origin's report IS (wave 24 + 2026-12-10 COM probes).

Origin's reported errors for xc and A differ from an independent J^T J covariance
(``STD_ERRORS_DIFFER`` in ``test_origin_oracle_compare_fits.py`` keeps the strict xfail). The
cause on Origin's side is still not identified, but it is now CHARACTERISED. What is ruled out:

* y0 is linear and its error AND dependency equal J^T J's to 1e-6, so Origin's covariance is the
  usual ``s^2 (J^T J)^-1`` form (same residual variance, same y0 column).
* it is not the numerical derivative: forward, backward and central differences from 5e-4 to 5e-2
  of the parameter give the same xc error to 1%, 30% away from Origin's.
* it is not the formula text: the Jacobian of the shipped text (linear x, xc, w) misses y0's
  error by 10%.
* it is not the bounds: xc and w have lower bounds in the FDF, but Gaussian-type fits with
  bounded widths agree with J^T J elsewhere in ``test_origin_oracle_compare_fits.py``.
* it is not the full Hessian (second-derivative terms): the Newton covariance is within 1% of
  J^T J (``test_the_full_hessian_does_not_explain_it``).
* Origin's FUNCTION is not different: with ``nlfit n:=0`` Origin's fit curve equals the model to
  1e-15 at four arbitrary parameter sets (live probe), so the model values, and therefore the
  true J, are quantized's. Only the covariance Origin builds from it differs.
* not the Origin settings: NLSF.ini ``derivStepSize`` 0.5 and 1e-7 change nothing (bit-identical
  report); no weighting, the same "scale with sqrt(reduced chi-sqr)" (y0 matches).

What the reported numbers DO show (``test_origin_covariance_is_a_single_mixed_direction``): Origin's
errors and dependencies equal those of the Jacobian ``J M``, where ``M`` is the identity except that
the xc column becomes ``a*J_xc + b*J_w + c*J_A``. Six reported numbers (three errors, three
dependencies) are fitted by three constants to 2e-5, against 0.3 without the mixing, and the same
structure holds on about 100 live fits at other parameters and designs. The three constants
depend on the parameters (``a`` is about 10^w, ``b`` about 10^w + 1, ``c`` is proportional to A)
and not on the data. So the xc error is that of ``xc / a`` and the w and A errors are those of
``w - (b/a) xc`` and ``A - (c/a) xc``: Origin reports the diagonal of a covariance of a
reparametrised model while printing the unconverted values. quantized keeps the errors of
the reported parameters.

Also recorded (probe, not a test): an ``nlbegin`` with ``func:=SchulzFlory`` reports its fit
curve as ``Gauss Fit``; Origin C ``NLFitSession`` could not be driven headless (constructor
aborts) and a user FDF copy is not found by ``nlbegin`` (not even with a ``[User Defined]``
entry in NLSF.ini).

2026-12-15 (F-1182, docs/origin_re/evidence_leftovers_2026-12.md): also ruled out, a user FDF
with the base-10 formula in ``User Files/fitfunc`` placed before Origin started (``nlbegin`` still
False), the report's function label ``Gauss``, and a closed form for the mixing constants (refit
``a`` = 1.33013 is not ``10^w`` = 1.2948, ``c/A`` = -4.797, residual 2e-5)."""

from __future__ import annotations

import numpy as np
import pytest

from _origin_oracle_fit import read_fit
from _origin_oracle_fixture import load_fixture
from quantized.calc.fit_models import FIT_MODELS

pytestmark = pytest.mark.realdata


def _jacobian(fn, x, p, rel, kind):  # type: ignore[no-untyped-def]
    cols = []
    for k in range(p.size):
        h = rel * abs(p[k])
        hi, lo = p.copy(), p.copy()
        hi[k] += h
        lo[k] -= h
        if kind == "forward":
            cols.append((fn(x, hi) - fn(x, p)) / h)
        elif kind == "backward":
            cols.append((fn(x, p) - fn(x, lo)) / h)
        else:
            cols.append((fn(x, hi) - fn(x, lo)) / (2 * h))
    return np.column_stack(cols)


def _errors_and_dependency(jac: np.ndarray, s2: float) -> tuple[np.ndarray, np.ndarray]:
    gram = jac.T @ jac
    inv = np.linalg.inv(gram)
    return np.sqrt(s2 * np.diag(inv)), 1 - 1 / (np.diag(gram) * np.diag(inv))


def _setup() -> tuple[object, np.ndarray, np.ndarray, float, np.ndarray, np.ndarray]:
    f = read_fit(load_fixture("fit_schulzflory"))
    fcn = FIT_MODELS["SchulzFlory"]["fcn"]
    p = np.asarray(f.params, dtype=float)
    resid = f.y - fcn(f.x, p)
    s2 = float(resid @ resid / (f.x.size - p.size))
    dep = np.asarray(list(load_fixture("fit_schulzflory").column("Dependency"))[:4], dtype=float)
    return f, p, np.asarray(f.errors, dtype=float), s2, dep, fcn


def test_y0_agrees_while_xc_w_and_a_do_not() -> None:
    f, p, origin_err, s2, origin_dep, fcn = _setup()
    err, dep = _errors_and_dependency(_jacobian(fcn, f.x, p, 1e-4, "central"), s2)
    assert err[0] == pytest.approx(origin_err[0], rel=1e-6)
    assert dep[0] == pytest.approx(origin_dep[0], abs=1e-6)
    assert origin_err[1] / err[1] == pytest.approx(0.752, abs=0.005)  # xc
    assert origin_err[3] / err[3] == pytest.approx(1.206, abs=0.005)  # A
    assert origin_dep[1] == pytest.approx(0.4696, abs=1e-3) and dep[1] == pytest.approx(
        0.0517, abs=1e-3
    )


@pytest.mark.parametrize("kind", ["forward", "backward", "central"])
@pytest.mark.parametrize("rel", [5e-4, 5e-3, 5e-2])
def test_the_derivative_step_does_not_explain_it(kind: str, rel: float) -> None:
    f, p, origin_err, s2, _, fcn = _setup()
    err, _ = _errors_and_dependency(_jacobian(fcn, f.x, p, rel, kind), s2)
    assert err[1] == pytest.approx(0.001341, rel=0.05)  # every step: the same xc error
    assert abs(err[1] / origin_err[1] - 1) > 0.2


def test_the_formula_text_does_not_explain_it() -> None:
    f, p, origin_err, s2, _, _ = _setup()

    def text(x: np.ndarray, q: np.ndarray) -> np.ndarray:
        y0, xc, w, a = q
        with np.errstate(all="ignore"):
            return y0 + a * np.exp((xc - x) / w) * (x / xc) ** (xc / w)

    err, _ = _errors_and_dependency(_jacobian(text, f.x, p, 1e-6, "central"), s2)
    assert abs(err[0] / origin_err[0] - 1) > 0.05


def test_the_full_hessian_does_not_explain_it() -> None:
    f, p, origin_err, s2, _, fcn = _setup()

    def half_rss(q: np.ndarray) -> float:
        r = f.y - fcn(f.x, q)
        return float(0.5 * r @ r)

    def grad(q: np.ndarray) -> np.ndarray:
        g = np.zeros(4)
        for k in range(4):
            d = np.zeros(4)
            d[k] = 1e-5 * abs(q[k])
            g[k] = (half_rss(q + d) - half_rss(q - d)) / (2 * d[k])
        return g

    hess = np.zeros((4, 4))
    for k in range(4):
        d = np.zeros(4)
        d[k] = 1e-4 * abs(p[k])
        hess[:, k] = (grad(p + d) - grad(p - d)) / (2 * d[k])
    err = np.sqrt(s2 * np.diag(np.linalg.inv(0.5 * (hess + hess.T))))
    assert err[1] == pytest.approx(0.001341, rel=0.02)  # still the J^T J value, not Origin's
    assert abs(err[1] / origin_err[1] - 1) > 0.2


@pytest.mark.parametrize(
    "start, expected",
    [
        ((1.33, 0.376, -2.7), (1.3301, 0.3764, -2.7065)),
        ((1.33, 2.28, 2.7), (1.3301, 2.2836, 2.7066)),
    ],
)
def test_origin_covariance_is_a_single_mixed_direction(
    start: tuple[float, ...], expected: tuple[float, ...]
) -> None:
    """Origin's errors and dependencies are those of ``J M`` with ``M`` the identity except for the
    xc column ``(1, a, b, c)``. Six numbers, three constants, residual 2e-5 (0.3 unmixed). The
    two solutions are a reflection pair that gives identical errors and dependencies."""
    from scipy.optimize import least_squares

    f, p, origin_err, s2, origin_dep, fcn = _setup()
    jac = _jacobian(fcn, f.x, p, 1e-6, "central")

    def miss(q: np.ndarray) -> np.ndarray:
        mix = np.eye(4)
        mix[1:, 1] = q
        err, dep = _errors_and_dependency(jac @ mix, s2)
        return np.concatenate([np.log(err / origin_err), dep - origin_dep])

    unmixed = float(np.max(np.abs(miss(np.array([1.0, 0.0, 0.0])))))
    fit = least_squares(miss, start, xtol=1e-14, ftol=1e-14, gtol=1e-14)
    assert unmixed > 0.25
    assert float(np.max(np.abs(miss(fit.x)))) < 1e-4
    np.testing.assert_allclose(fit.x, expected, atol=2e-3)
