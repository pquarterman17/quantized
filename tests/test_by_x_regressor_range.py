"""Fit Life by X: a regressor whose values cannot carry a slope is refused with the reason."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.stats_life_byx import fit_life_by_x

_T = np.array([9.0, 12.0, 15.0, 5.0, 7.0, 8.0, 2.0, 3.0, 4.0])


@pytest.mark.parametrize("factor", [1e-200, 1e200])
def test_by_x_refuses_a_regressor_of_extreme_size_with_a_reason(factor: float) -> None:
    x = np.repeat([1.0, 2.0, 3.0], 3) * factor
    with pytest.raises(ValueError, match="change their unit"):
        fit_life_by_x(_T, np.zeros(9), x, transform="linear")


def test_by_x_refuses_levels_that_coincide_after_the_transform() -> None:
    x = np.repeat([100.0, np.nextafter(100.0, 101.0)], [5, 4])
    with pytest.raises(ValueError, match="coincide"):
        fit_life_by_x(_T, np.zeros(9), x, transform="arrhenius-celsius")
