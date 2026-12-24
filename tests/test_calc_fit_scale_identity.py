"""Ordinary data are fitted exactly as before the scale work (BUG-047).

The live engine runs beside ``_frozen_fit_engine`` (the previous one, verbatim) on
every registered model: every returned bit and every model evaluation must agree.
A deliberate change of ordinary results replaces the frozen copy, with the reason.
"""

from __future__ import annotations

import itertools
import warnings
from collections.abc import Callable
from typing import Any

import numpy as np
import pytest

from _fit_scale_cases import FIT_MODELS, SCALED, Arr, ordinary_fits
from _frozen_fit_engine import fit_stats as frozen_stats
from _frozen_fit_engine import fitting as frozen
from _frozen_fit_engine import global_curve_fit as frozen_global
from quantized.calc import batch_fit, fit_bootstrap, fit_stats, fitting, global_curve_fit

# Their automatic start (a structure-factor scan) takes tens of seconds and the
# cylinder 0.1 s per evaluation: one catalogue start, and a short run for the cylinder.
_SLOW = {"SANS sphere", "SANS spherical shell", "SANS cylinder"}


class Counted:
    """A model that counts its evaluations."""

    def __init__(self, fcn: Callable[[Arr, Arr], Arr]) -> None:
        self.fcn, self.calls = fcn, 0

    def __call__(self, x: Arr, p: Arr) -> Arr:
        self.calls += 1
        return self.fcn(x, p)


def _bits(v: Any) -> Any:
    """``v`` in a form whose equality is equality of every bit."""
    if isinstance(v, dict):
        return {k: _bits(w) for k, w in v.items()}
    if isinstance(v, (list, tuple)):
        return [_bits(w) for w in v]
    if isinstance(v, np.ndarray):
        return (v.shape, v.dtype.str, v.tobytes())
    return np.float64(v).tobytes() if isinstance(v, float) else v


def _run(fit: Callable[..., Any], fcn: Callable[[Arr, Arr], Arr], *a: Any, **k: Any) -> Any:
    model = Counted(fcn)
    try:
        with warnings.catch_warnings(), np.errstate(all="ignore"):
            warnings.simplefilter("ignore")
            out = fit(model, *a, **k)
    except (ValueError, ArithmeticError) as exc:
        out = repr(exc)
    return _bits(out), model.calls


def test_the_comparison_sees_one_bit() -> None:
    v = np.array([1.0, 2.0])
    assert _bits({"p": v}) != _bits({"p": np.nextafter(v, 3.0)})
    assert _bits(float("nan")) == _bits(float("nan"))


def test_most_models_have_an_ordinary_curve() -> None:
    assert sum(1 for n in FIT_MODELS if next(ordinary_fits(n), None)) >= 195


@pytest.mark.parametrize("name", list(FIT_MODELS))
def test_ordinary_fits_are_bit_identical(name: str) -> None:
    spec = FIT_MODELS[name]
    # Fits that never settle burn 20 000 iterations: 600 compare the same bits.
    opts: dict[str, Any] = {"lower": spec["lb"], "upper": spec["ub"], "max_iter": 600}
    if name == "SANS cylinder":
        opts.update(max_iter=4, calc_errors=False)
    for label, x, y, p0 in itertools.islice(ordinary_fits(name), 1 if name in _SLOW else None):
        got = [_run(lambda m, e=e, a=(x, y), p=p0: e.curve_fit(*a, m, p, **opts), spec["fcn"])
               for e in (frozen, fitting)]
        assert got[0][0] == got[1][0], label
        assert got[0][1] == got[1][1], f"{label}: model evaluations"


@pytest.mark.parametrize("case", SCALED, ids=lambda c: c.name)
def test_weighted_hessian_global_and_band_results_are_bit_identical(case: Any) -> None:
    spec, (x, y) = FIT_MODELS[case.name], case.data()
    box = {"lower": spec["lb"], "upper": spec["ub"]}
    w = 1 / (0.05 + 0.02 * np.abs(y)) ** 2
    w[3] = 0.0
    p0 = list(case.start)
    fits: list[Callable[[Any, Any, Any, Any], Any]] = [
        lambda m, e, g, s: e.curve_fit(x, y, m, p0, weights=w, covariance="hessian", **box),
        lambda m, e, g, s: e.curve_fit(x, y, m, p0, weights=w, scale_errors=False, **box),
        lambda m, e, g, s: g.global_curve_fit(
            [(x, y), (x, 1.1 * y), (x[::2], y[::2])], m, spec["paramNames"],
            [{"param_name": spec["paramNames"][0], "datasets": [0, 2]}],
            init_guess=[p0] * 3, weights=[w, None, None], max_iter=600, **box),
    ]
    for fit in fits:
        old = _run(lambda m, fit=fit: fit(m, frozen, frozen_global, None), spec["fcn"])
        new = _run(lambda m, fit=fit: fit(m, fitting, global_curve_fit, None), spec["fcn"])
        assert old == new
    out = fitting.curve_fit(x, y, spec["fcn"], p0, **box)
    grid = np.linspace(x[0], x[-1], 200)
    bands = [_bits(e.fit_bands(grid, spec["fcn"], out["params"], out["covar"], x.size, len(p0),
                               mse=out["MSE"])) for e in (frozen_stats, fit_stats)]
    assert bands[0] == bands[1]


@pytest.mark.parametrize("case", SCALED[2:8], ids=lambda c: c.name)
def test_bootstrap_and_batch_evaluate_the_model_as_often(
    case: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    spec, (x, y) = FIT_MODELS[case.name], case.data()
    box, p0 = {"lower": spec["lb"], "upper": spec["ub"]}, list(case.start)
    runs = []
    for engine in (frozen, fitting):
        for module in (fit_bootstrap, batch_fit):
            monkeypatch.setattr(module, "curve_fit", engine.curve_fit)
        runs.append([
            _run(lambda m: fit_bootstrap.bootstrap_fit(x, y, m, p0, n_boot=20, **box),
                 spec["fcn"]),
            _run(lambda m: batch_fit.batch_fit([(x, (1 + 0.05 * i) * y) for i in range(20)],
                                               m, p0, **box), spec["fcn"]),
        ])
    assert runs[0] == runs[1]


def test_scaled_fits_cost_no_more_than_ordinary_ones() -> None:
    def calls(engine: Any, case: Any, sx: float, sy: float) -> int:
        spec, (x, y) = FIT_MODELS[case.name], case.data()
        p0 = list(case.to_scale(sx, sy, np.array(case.start, dtype=float))[0])
        return int(_run(lambda m: engine.curve_fit(sx * x, sy * y, m, p0, lower=spec["lb"],
                                                   upper=spec["ub"]), spec["fcn"])[1])

    far = ((1e-9, 1e-9), (1e9, 1e9), (1e-9, 1e9), (1e9, 1e-9))
    # A power law and a logarithm are not the same problem in another x unit.
    pure = [c for c in SCALED if c.name not in ("Power Law", "Logarithmic")]
    ordinary = sum(calls(fitting, c, 1.0, 1.0) for c in pure)
    for sx, sy in far:
        assert sum(calls(fitting, c, sx, sy) for c in pure) <= 1.1 * ordinary, (sx, sy)
        power = next(c for c in SCALED if c.name == "Power Law")
        assert calls(fitting, power, sx, sy) <= 1.1 * calls(frozen, power, sx, sy)
