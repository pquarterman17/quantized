"""OriginPro's ``interp3`` (scattered x, y, z, f onto a regular 3-D grid), frozen.

``tests/fixtures/origin_oracle/interp3.json`` (oracle cases ``interp3_linear``, ``_quadratic``,
``_smooth``): 150 scattered points in [0.1, 0.9]^3; step 1 is Origin's default bounds (the data
range, 5 points a side), step 2 the explicit cube 0.3 to 0.7 (4 a side), which lies inside the
point cloud so every scheme can answer it.

What the freeze shows:

* Origin reproduces a PLANE and a QUADRATIC to rounding (1e-12), including grid corners on the
  edge of the data. That is the signature of local-quadratic blending (a modified Shepard such
  as NAG's ``e01tg``), not of Delaunay-linear interpolation. The scheme itself is not proven.
* quantized's ``scattered_interpolate`` (``calc.math_interp``) matches Origin on the plane
  (linear inside the hull, ``rbf`` everywhere) and DIFFERS on the quadratic and the smooth
  function. That is a convention difference, pinned below. quantized has a 2-D modified
  Shepard (``calc._shepard``) and no 3-D one."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.math_interp import scattered_interpolate

DOC: dict[str, Any] = json.loads(
    (Path(__file__).parent / "fixtures" / "origin_oracle" / "interp3.json").read_text(
        encoding="utf-8"
    )
)
CASES: dict[str, Any] = DOC["cases"]


def _truth(kind: str, x: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    if kind == "linear":
        return 1 + 2 * x - 3 * y + 0.5 * z
    if kind == "quadratic":
        return 1 + x * y - 2 * z**2 + 0.5 * x**2 + y * z
    return np.sin(2 * x) + y * z + 0.5 * x


def _arrays(kind: str, step: int) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    c = CASES[kind]
    pts = np.column_stack([c["x"], c["y"], c["z"]]).astype(float)
    s = c["steps"][step]
    grid = np.column_stack([s["gx"], s["gy"], s["gz"]]).astype(float)
    return pts, np.asarray(c["f"], dtype=float), grid, np.asarray(s["origin_f"], dtype=float)


def test_the_fixture_is_what_it_claims() -> None:
    for kind in CASES:
        pts, f, grid, of = _arrays(kind, 0)
        assert pts.shape == (150, 3) and f.size == 150
        assert grid.shape == (125, 3) and np.isfinite(of).all()
        _, _, grid2, of2 = _arrays(kind, 1)
        assert grid2.shape == (64, 3) and np.isfinite(of2).all()
        assert grid2.min() == pytest.approx(0.3) and grid2.max() == pytest.approx(0.7)
        # step 1 spans the data range, which is not the cube of step 2
        assert grid[:, 0].min() == pytest.approx(pts[:, 0].min())
        assert grid[:, 0].max() == pytest.approx(pts[:, 0].max())


@pytest.mark.parametrize("kind", ["linear", "quadratic"])
@pytest.mark.parametrize("step", [0, 1])
def test_origin_reproduces_planes_and_quadratics_exactly(kind: str, step: int) -> None:
    _, _, g, of = _arrays(kind, step)
    np.testing.assert_allclose(of, _truth(kind, g[:, 0], g[:, 1], g[:, 2]), rtol=0, atol=1e-12)


def test_origin_is_close_to_but_not_exact_on_a_non_polynomial() -> None:
    _, _, g, of = _arrays("smooth", 1)
    err = np.abs(of - _truth("smooth", g[:, 0], g[:, 1], g[:, 2])).max()
    assert 1e-5 < err < 5e-3


@pytest.mark.parametrize("method", ["linear", "rbf"])
def test_quantized_matches_origin_on_the_plane_inside_the_cloud(method: str) -> None:
    pts, f, g, of = _arrays("linear", 1)
    got = scattered_interpolate(pts, f, g, method=method).w  # type: ignore[arg-type]
    np.testing.assert_allclose(got, of, rtol=0, atol=1e-12)


def test_quantized_rbf_matches_origin_on_the_plane_at_the_data_edge_too() -> None:
    pts, f, g, of = _arrays("linear", 0)
    got = scattered_interpolate(pts, f, g, method="rbf").w
    np.testing.assert_allclose(got, of, rtol=0, atol=1e-12)


@pytest.mark.parametrize("kind", ["quadratic", "smooth"])
def test_quantized_differs_from_origin_off_the_plane(kind: str) -> None:
    """The convention difference: neither quantized method reproduces Origin's values."""
    pts, f, g, of = _arrays(kind, 1)
    for method in ("linear", "rbf"):
        got = scattered_interpolate(pts, f, g, method=method).w  # type: ignore[arg-type]
        assert np.abs(got - of).max() > 1e-3, method
