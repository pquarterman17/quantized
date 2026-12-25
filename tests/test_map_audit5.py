"""2-D map defects checked against independently built references."""

from __future__ import annotations

from dataclasses import replace

import numpy as np
import pytest

from quantized.calc.map import map_from_datastruct
from quantized.calc.map_ops import read_grid
from quantized.calc.map_stack_fit import fit_map_stack
from quantized.io._array_books import grid_map_datastruct


def _map(z: np.ndarray, x: np.ndarray, y: np.ndarray, **kw: str):
    units = {"x_label": "x", "x_unit": "um", "y_label": "y", "y_unit": "um", **kw}
    return grid_map_datastruct(z, x, y, **units)


def test_native_map_survives_a_row_sort() -> None:
    x, y = np.arange(5.0), np.arange(4.0) * 10
    z = x[None, :] + y[:, None] * 100
    ds = _map(z, x, y)
    for key in (0, 2):  # sort by X, then by the value column
        order = np.argsort(ds.values[:, key], kind="stable")
        shuffled = replace(ds, time=ds.time[order], values=ds.values[order])
        got = map_from_datastruct(shuffled, 0, 1, 2)
        np.testing.assert_array_equal(got.x_axis, x)
        np.testing.assert_array_equal(got.y_axis, y)
        np.testing.assert_array_equal(got.z_grid, z)


@pytest.mark.parametrize("order", [np.arange(11)[::-1], np.random.default_rng(3).permutation(11)])
def test_stack_fit_does_not_depend_on_layer_order(order: np.ndarray) -> None:
    x = np.linspace(0.0, 10.0, 11)
    grids = []
    for k in order:
        z = np.full((2, 2), 5.0 * np.exp(-x[k] / 2.0) + 1.0)
        grids.append(read_grid(_map(z, np.arange(2.0), np.arange(2.0))))
    res = fit_map_stack(grids, x[order].tolist(), "Exponential Decay")
    np.testing.assert_allclose(res.params[:, 0, 0], [5.0, 2.0, 1.0], rtol=1e-6)
