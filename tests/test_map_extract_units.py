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


def test_extract_treats_spellings_of_one_unit_as_one() -> None:
    u, z = np.arange(4.0), np.ones((4, 4))
    a = read_grid(_map(z, u, u, x_unit="um", y_unit="deg", z_unit="counts"))
    b = read_grid(_map(z, u, u, x_unit="\u00b5m", y_unit="\u00b0", z_unit="Counts"))
    assert extract_pixel([("a", a), ("b", b)], 1.0, 1.0).values.shape[0] == 2


def test_extract_compares_units_past_a_blank_first_map() -> None:
    u, z = np.arange(4.0), np.ones((4, 4))
    maps = [(n, read_grid(_map(z, u, u, z_unit=n))) for n in ("", "V", "mV")]
    with pytest.raises(ValueError, match="units differ"):
        extract_pixel(maps, 1.0, 1.0)


def test_a_column_of_mixed_units_carries_no_unit() -> None:
    u, z = np.arange(4.0), np.ones((4, 4))
    volts, millivolts = (
        read_grid(_map(k * z, u, u, z_unit=n)) for k, n in ((1, "V"), (1000, "mV"))
    )
    mixed = extract_pixel([("a", volts), ("b", millivolts)], 1.0, 1.0, allow_mismatch=True)
    assert mixed.units == ("", "", "", "um", "um")
    assert extract_pixel([("a", volts), ("b", volts)], 1.0, 1.0).units[1:3] == ("V", "V")
