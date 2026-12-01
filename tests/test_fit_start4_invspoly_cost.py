"""Wave 33 invspoly-pole: what one InvsPoly start evaluation costs, with the result unchanged.

The picker's pole-allowed pass runs ~50,000 start evaluations on pole-shaped data (#1335 left it
at 15 to 25 s). Each evaluation evaluated the model four times (the zero base, one column per
linear coefficient, and ``offset`` again) and ran two SVDs. Now it evaluates the model once and
runs one: ``Spec.columns`` builds the (y0, A) design from one ``den``, ``offset`` reuses the
design's base, and a two-column condition number needs no SVD. None of it changes a float: the
fitted residuals below were recorded from the search before the change (identical to the last
digit on 150 fits: pole x6, smooth x6, pass-22 x3, 45 random smooth shapes x3). Work is counted,
not timed, so the pins do not depend on machine load.
"""

from __future__ import annotations

import numpy as np
import pytest

import quantized.calc.fit_guess_tools as tools
import quantized.calc.fit_models_origin_peak2 as peak2
from quantized.calc.fit_guess_origin_generic import _well_conditioned, build_generic_guesses
from quantized.calc.fit_models import evaluate
from quantized.calc.fit_models_origin_dsl import SPECS

POLE = [-0.7359, 1.242, 2.481, 0.3751, 2.535, -0.4576, -0.3085]  # planted pole at 3.18
# Residual sums of the old search (before this lane), seed -> sum((y - fit)^2), sigma 0.01.
OLD_SSR = {0: 0.00410691301759859, 3: 0.006600268806294778}


def _pole_data(seed: int) -> tuple[np.ndarray, np.ndarray]:
    x = np.linspace(0, 5, 60)
    truth = np.asarray(evaluate("InvsPoly", x, np.asarray(POLE, float)), float)
    return x, truth + np.random.default_rng(seed).normal(0, 0.01, x.shape)


def test_columns_hook_equals_one_model_evaluation_per_column() -> None:
    spec = SPECS["InvsPoly"]
    assert spec.columns is not None
    x = np.linspace(0, 5, 60)
    rng = np.random.default_rng(1)
    for _ in range(200):
        p = np.array([0.0, rng.uniform(0, 5), rng.uniform(0.3, 6), 0.0, rng.uniform(-3, 8),
                      rng.uniform(-3, 3), rng.uniform(-3, 3)])  # linear slots are zero in a start
        base = spec.fn(x, *p)
        want = []
        for i in (0, 3):  # y0, A
            q = p.copy()
            q[i] = 1.0
            want.append(spec.fn(x, *q) - base)
        got_base, got = spec.columns(x, p)
        with np.errstate(all="ignore"):
            np.testing.assert_array_equal(got_base, base)  # NaN positions compare equal
            for g, w in zip(got, want, strict=True):
                np.testing.assert_array_equal(g, w)


def test_two_column_condition_verdict_equals_the_svd() -> None:
    rng = np.random.default_rng(2)
    n = 40
    t = np.linspace(0, 1, n)
    checked = 0
    for k in range(400):
        eps = 10.0 ** rng.uniform(-9, -1)  # from near-collinear (cond ~ 1e4+) to well apart
        a = np.column_stack([np.ones(n), 1.0 + eps * np.cos(7 * t + k)])
        norms = np.linalg.norm(a, axis=0)
        assert _well_conditioned(a) == bool(np.linalg.cond(a / norms) < 3e3)
        checked += 1
    assert checked == 400
    # And right at the threshold, where the closed form hands over to the SVD.
    for c_cond in (2.9e3, 2.99e3, 3.0e3, 3.01e3, 3.1e3):
        # unit columns with cosine c have cond sqrt((1 + c) / (1 - c)) = c_cond
        c = (c_cond**2 - 1) / (c_cond**2 + 1)
        a = np.array([[1.0, c], [0.0, np.sqrt(1 - c * c)]])
        assert _well_conditioned(a) == bool(np.linalg.cond(a) < 3e3)


@pytest.mark.parametrize("seed", [0, 3])
def test_pole_data_start_is_unchanged_and_costs_one_model_evaluation(
    monkeypatch: pytest.MonkeyPatch, seed: int
) -> None:
    x, y = _pole_data(seed)
    n_ssr, n_den = [0], [0]
    real_ssr, real_den = tools._ssr, peak2._invspoly_den

    def counted_ssr(*a, **k):  # type: ignore[no-untyped-def]
        n_ssr[0] += 1
        return real_ssr(*a, **k)

    def counted_den(*a, **k):  # type: ignore[no-untyped-def]
        n_den[0] += 1
        return real_den(*a, **k)

    monkeypatch.setattr(tools, "_ssr", counted_ssr)
    monkeypatch.setattr(peak2, "_invspoly_den", counted_den)
    p = build_generic_guesses()["InvsPoly"](x, y)
    assert p is not None
    fit = np.asarray(evaluate("InvsPoly", x, np.asarray(p, float)), float)
    np.testing.assert_allclose(float(np.sum((y - fit) ** 2)), OLD_SSR[seed], rtol=1e-9)
    # The same search as before (the old one made 53,537 and 40,084 start evaluations here) ...
    assert 30_000 < n_ssr[0] < 60_000, n_ssr[0]
    # ... at one model evaluation each (it was 3 or 4), not one per column plus the offset.
    assert n_den[0] <= 1.02 * n_ssr[0], (n_den[0], n_ssr[0])
