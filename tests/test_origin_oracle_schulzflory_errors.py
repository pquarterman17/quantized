"""SchulzFlory's standard errors: which explanations are RULED OUT (wave 24 evidence).

Origin's reported errors for xc and A differ from an independent J^T J covariance
(``STD_ERRORS_DIFFER`` in ``test_origin_oracle_compare_fits.py`` keeps the strict xfail). The
cause is still not identified. This file pins what the frozen fit and the install DO show, so a
later attempt starts from the rejected list:

* y0 is linear and its error AND dependency equal J^T J's to 1e-6, so Origin's covariance is the
  usual ``s^2 (J^T J)^-1`` form (same residual variance, same y0 column).
* xc, w and A differ, and the DEPENDENCIES differ too (xc 0.470 against 0.052), so it is not a
  column scaling or a reparametrisation of single columns: Origin's J has other directions.
* it is not the numerical derivative: forward, backward and central differences from 5e-4 to 5e-2
  of the parameter give the same xc error to 1%, 30% away from Origin's.
* it is not the formula text: the Jacobian of the shipped text (linear x, xc, w) misses y0's
  error by 10%.
* it is not the bounds: xc and w have lower bounds in the FDF, but Gaussian-type fits with
  bounded widths agree with J^T J elsewhere in ``test_origin_oracle_compare_fits.py``.

Also recorded (probe, not a test): the NLSF.ini derivStepSize is 0.005 but a 0.005 relative
step reproduces the central-difference answer, so it does not explain the gap; an
``nlbegin`` with ``func:=SchulzFlory`` reports its fit curve as ``Gauss Fit``; Origin C
``NLFitSession`` could not be driven headless (constructor aborts) and a user FDF copy is not
found by ``nlbegin``, so a copy of the text under another name could not be fitted."""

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
