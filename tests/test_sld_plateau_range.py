"""``calc.sld.plateau_range``: the shared depth axis of the SLD figure."""

from __future__ import annotations

import numpy as np

from quantized.calc.sld import plateau_range


def _stack(sigma: float, thick: float = 200.0) -> np.ndarray:
    # [thickness, sld, _, roughness]: ambient, one film, substrate
    return np.array([[0, 0, 0, 0], [thick, 4e-6, 0, sigma], [0, 2e-6, 0, sigma]], float)


def test_smooth_stack_is_the_old_padding() -> None:
    assert plateau_range([_stack(12.5)]) == (-50.0, 250.0)  # 4 sigma = 50 A: the old axis
    assert plateau_range([_stack(3.0)]) == (-50.0, 250.0)


def test_very_rough_stack_is_bounded() -> None:
    lo, hi = plateau_range([_stack(1000.0)])  # was about -4000 .. 4200
    assert lo == -600.0 and hi == 800.0  # three film thicknesses past the interfaces


def test_empty_and_one_layer_stacks_do_not_raise() -> None:
    assert plateau_range([]) == (-50.0, 50.0)
    assert plateau_range([np.zeros((0, 4))]) == (-50.0, 50.0)
    assert plateau_range([np.array([[0, 1e-6, 0, 5.0]])]) == (-50.0, 50.0)
    assert plateau_range([np.array([]), _stack(3.0)]) == (-50.0, 250.0)
