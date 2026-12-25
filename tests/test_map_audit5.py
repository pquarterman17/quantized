"""2-D map defects checked against independently built references."""

from __future__ import annotations

from dataclasses import replace

import numpy as np
import pytest

from quantized.calc._map_points import MapPoints
from quantized.calc.map import map_from_datastruct
from quantized.calc.map_ops import read_grid
from quantized.calc.map_peaks import find_map_peaks
from quantized.calc.map_stack_fit import fit_map_stack
from quantized.calc.map_volume import roi_volume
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


def _pts(z: np.ndarray, x: np.ndarray, y: np.ndarray) -> MapPoints:
    gx, gy = np.meshgrid(x, y)
    return MapPoints(gx.ravel(), gy.ravel(), z.ravel(), "x", "um", "y", "um", "z", "V", x, y, z)


@pytest.mark.parametrize("kind", ["constant", "plane"])
def test_volume_background_is_not_read_around_an_empty_hole(kind: str) -> None:
    u = np.arange(-20.0, 21.0)
    gx, gy = np.meshgrid(u, u)
    z = 5.0 + 100.0 * np.exp(-(gx**2 + gy**2) / 8.0)
    z[19:22, 19:22] = np.nan
    region = {"kind": "rect", "x0": -20, "x1": 20, "y0": -20, "y1": 20}
    res = roi_volume(_pts(z, u, u), region, {"kind": kind}, on_nan="skip")
    assert res["volume"] == pytest.approx(float(np.nansum(z - 5.0)), rel=1e-6)


@pytest.mark.parametrize("kind", ["constant", "plane"])
@pytest.mark.parametrize("border", [1, 2])
def test_volume_background_inside_a_blank_margin(kind: str, border: int) -> None:
    """A round measured area in a rectangular map, with the region drawn over all of it: the
    border is that of the data, not the blank cells along the region's edge."""
    u = np.arange(-20.0, 21.0)
    gx, gy = np.meshgrid(u, u)
    z = 5.0 + 100.0 * np.exp(-(gx**2 + gy**2) / 8.0)
    z[np.hypot(gx, gy) > 15.0] = np.nan
    region = {"kind": "rect", "x0": -20, "x1": 20, "y0": -20, "y1": 20}
    res = roi_volume(_pts(z, u, u), region, {"kind": kind}, on_nan="skip", border=border)
    assert res["volume"] == pytest.approx(800.0 * np.pi, rel=1e-6)  # 2 pi A s^2


def test_volume_pixel_rule_on_an_uneven_grid() -> None:
    x, y = np.array([0.0, 1.0, 2.0, 10.0]), np.array([0.0, 1.0])
    region = {"kind": "rect", "x0": -1, "x1": 11, "y0": -1, "y1": 2}
    res = roi_volume(_pts(np.ones((2, 4)), x, y), region)
    # pixel widths, by hand: 1, 1, 4.5, 8 in x and 1, 1 in y
    assert res["area"] == pytest.approx(29.0)
    assert res["volume"] == pytest.approx(29.0)


@pytest.mark.parametrize("sigma", [60.0, 100.0])
def test_a_peak_too_broad_to_show_its_background_is_not_reported_ok(sigma: float) -> None:
    u = np.arange(400.0)
    gx, gy = np.meshgrid(u, u)
    z = 5.0 + 100.0 * np.exp(-((gx - 200.0) ** 2 + (gy - 200.0) ** 2) / (2 * sigma**2))
    res = find_map_peaks(_pts(z, u, u), model="gaussian", n_peaks=1)
    peak = res["peaks"][0]
    assert not peak["ok"], (peak["params"] if "params" in peak else peak)


@pytest.mark.parametrize("y", [[10.0, 20.0, 20.0, 30.0], [5.0, 5.0]])
def test_native_map_with_repeated_axis_values_is_kept_as_stored(y: list[float]) -> None:
    x = np.array([0.0, 1.0, 2.0, 1.0, 0.0])
    z = np.arange(float(len(y) * x.size)).reshape(len(y), x.size)
    got = map_from_datastruct(_map(z, x, np.array(y)), 0, 1, 2)
    np.testing.assert_array_equal(got.x_axis, x[::1])
    np.testing.assert_array_equal(got.z_grid, z)


def test_native_map_with_round_off_in_its_axes_is_shown_cell_for_cell() -> None:
    x, y = np.arange(5.0) * 0.1, np.arange(4.0)
    z = np.arange(20.0).reshape(4, 5)
    ds = _map(z, x, y)
    values = ds.values.copy()
    values[:, 0] += 1e-13 * np.arange(20)
    got = map_from_datastruct(replace(ds, values=values), 0, 1, 2)
    np.testing.assert_array_equal(got.z_grid, z)
    np.testing.assert_allclose(got.x_axis, x, atol=1e-11)
    # a moved column is not round-off: the rows are no longer that grid
    values = values.copy()
    values[7, 0] += 0.02
    moved = map_from_datastruct(replace(ds, values=values), 0, 1, 2)
    assert moved.z_grid.shape != z.shape
