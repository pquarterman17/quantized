"""Interpolated map arithmetic with a blank cell, checked by hand."""

from __future__ import annotations

import numpy as np

from quantized.calc.map_arith import map_binary
from quantized.calc.map_ops import read_grid
from test_map_audit5 import _map


def test_interpolated_arithmetic_blanks_only_points_that_use_a_blank() -> None:
    a = read_grid(_map(np.ones((3, 4)), np.arange(4.0), np.arange(3.0)))
    zb = np.ones((3, 5))
    zb[1, 2] = np.nan
    b = read_grid(_map(zb, np.arange(5.0), np.arange(3.0)))
    out, _ = map_binary(a, b, "sub", interpolate=True)
    want = np.zeros((3, 4))
    want[1, 2] = np.nan
    np.testing.assert_array_equal(out.z, want)
