"""Pixel extraction across maps in different units."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.map_extract import extract_pixel
from quantized.calc.map_ops import read_grid
from test_map_audit5 import _map


def test_extract_refuses_maps_in_different_units() -> None:
    u = np.arange(4.0)
    z = np.ones((4, 4))
    a = read_grid(_map(z, u, u, z_unit="V"))
    b = read_grid(_map(1000 * z, u, u, z_unit="mV"))
    with pytest.raises(ValueError, match="units"):
        extract_pixel([("a", a), ("b", b)], 1.0, 1.0)
    assert extract_pixel([("a", a), ("b", b)], 1.0, 1.0, allow_mismatch=True).values[1, 1] == 1000
