"""How a redundant fit is worded, and what must not be mistaken for one."""

from __future__ import annotations

import numpy as np
import pytest
from numpy.typing import NDArray

from quantized.calc.fit_covariance import UNDETERMINED_WARNING
from quantized.calc.fit_degeneracy import redundancy_warning
from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fitting import curve_fit

Arr = NDArray[np.float64]
X = np.linspace(0.1, 10, 60)


def _noise(seed: int, n: int = 60) -> Arr:
    return np.asarray(np.random.default_rng(seed).standard_normal(n), dtype=float)


def test_a_cancelling_pair_running_to_infinity_is_not_determined() -> None:
    spec = FIT_MODELS["ExpGro3"]
    x = np.linspace(0.5, 10, 60)
    y = np.asarray(spec["fcn"](x, 1.2 * np.array(spec["p0"], dtype=float)), dtype=float)
    y = y + 0.02 * np.ptp(y) * _noise(1)
    from quantized.api import fit_model

    res = fit_model("ExpGro3", x, y)
    assert res["exitFlag"] == 0 and UNDETERMINED_WARNING in res["warnings"]
    # the same, however redundant the model is besides
    pair = curve_fit(X, 2 * X + 0.05 * _noise(2), lambda x, p: (p[0] + p[1]) + p[2] * x,
                     [5e7, -5e7, 1], max_iter=1)
    assert not any("cannot be determined" in w for w in pair["warnings"])


@pytest.mark.parametrize("seed", [4, 1, 7])
def test_flat_noise_does_not_decide_whether_a_redundant_fit_converged(seed: int) -> None:
    y = 3 + 0.05 * _noise(seed)
    for fcn, p0 in ((lambda x, p: (p[0] + p[1]) + 0 * x, [1.0, 1.0]),
                    (lambda x, p: p[0] * p[1] + p[2] * x, [1.0, 1.0, 0.0])):
        res = curve_fit(X, y, fcn, p0, param_names=["a", "b", "c"][: len(p0)])
        assert res["exitFlag"] == 1
        assert res["warnings"] == [redundancy_warning(["a", "b"])]
