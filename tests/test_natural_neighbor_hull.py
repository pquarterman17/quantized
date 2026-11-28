"""Sibson natural neighbour on the convex hull (pass 16 W2).

A query on a hull edge is collinear with that edge only up to rounding, so the
circumcentre of (edge, query) sat near infinity and skewed the stolen areas.
On the hull the coordinates reduce to linear interpolation along the edge.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc._natural_neighbor import sibson_interpolate
from quantized.calc.grid_xyz import grid_xyz
from quantized.calc.interp2d import regrid2d


def _plane(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    return 2.0 + 0.7 * x - 0.4 * y


def _box_set(seed: int, n: int = 86) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    x = np.r_[0.0, 10.0, 0.0, 10.0, rng.uniform(0, 10, n)]
    y = np.r_[0.0, 0.0, 11.0, 11.0, rng.uniform(0, 11, n)]
    return x, y


@pytest.mark.parametrize("seed", range(25))
def test_linear_precision_at_every_grid_cell_including_hull_edges(seed: int) -> None:
    x, y = _box_set(seed)
    r = grid_xyz(x, y, _plane(x, y), method="natural", nx=100, ny=100)
    gx, gy = np.meshgrid(np.asarray(r.x), np.asarray(r.y))
    z = np.asarray(r.z)
    assert not np.isnan(z).any()
    np.testing.assert_allclose(z, _plane(gx, gy), rtol=0, atol=1e-9)


def test_anchor_cell_from_pass16() -> None:
    # 90-point set on the plane, queried at the cell that read 8.79342.
    x, y = _box_set(7, n=86)
    q = sibson_interpolate(
        x, y, _plane(x, y), np.array([10.0]), np.array([0.9090909090909091])
    )
    np.testing.assert_allclose(q, _plane(10.0, 0.9090909090909091), atol=1e-9)


def test_hull_edge_is_one_dimensional_between_its_ends() -> None:
    # Non-planar data: on the bottom edge the value is the 1-D blend of the ends.
    x = np.array([0.0, 4.0, 10.0, 0.0, 10.0, 3.0, 6.0])
    y = np.array([0.0, 0.0, 0.0, 8.0, 8.0, 4.0, 5.0])
    z = np.array([1.0, 5.0, 3.0, 2.0, 9.0, 4.0, 7.0])
    qx = np.array([2.0, 7.0, 9.999999999999])
    out = sibson_interpolate(x, y, z, qx, np.zeros(3))
    np.testing.assert_allclose(out, [3.0, 5.0 - 2.0 * 3 / 6, 3.0], atol=1e-9)


def test_node_exactness_kept() -> None:
    x, y = _box_set(3)
    z = np.sin(x) + np.cos(y)
    out = sibson_interpolate(x, y, z, x, y)
    np.testing.assert_allclose(out, z, rtol=0, atol=1e-12)


def test_outside_hull_still_nan() -> None:
    x, y = _box_set(3)
    out = sibson_interpolate(x, y, _plane(x, y), np.array([-0.5, 5.0]), np.array([5.0, 12.0]))
    assert np.isnan(out).all()


def test_cubic_aliases_natural_and_gets_the_fix() -> None:
    x, y = _box_set(11)
    z = _plane(x, y)
    gxm, gym, zq = regrid2d(x, y, z, nx=60, ny=60, method="cubic")
    assert not np.isnan(zq).any()
    np.testing.assert_allclose(zq, _plane(gxm, gym), atol=1e-9)
