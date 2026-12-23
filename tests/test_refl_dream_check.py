"""DREAM refuses a rebuilt model that is not the saved fit (``calc.refl_dream_check``)."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.refl_dream_check import check_reproduces


def test_the_fits_own_chi_squared_passes_and_another_models_is_refused() -> None:
    r = np.array([1.0, 2.0, 2.0])
    assert check_reproduces(r, None) == 9.0
    assert check_reproduces(r, 9.005) == 9.0  # rounding of a saved number
    with pytest.raises(ValueError, match="does not reproduce the saved fit"):
        check_reproduces(r, 9.5)
    with pytest.raises(ValueError, match="does not reproduce"):
        check_reproduces(np.array([np.nan]), 9.0)
