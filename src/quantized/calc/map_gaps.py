"""Blank the cells of a regridded scattered map that no real point supports.

A convex-hull regrid (``interp2d`` with ``extrapolation='none'``) draws straight
interpolation between any two points inside the hull, so a hole in a detector
image (a block of pixels the file gives no position, two separated clusters)
fills with streaks fanning from the data around it. A dataset that is a
detector IMAGE says so with ``metadata['map_mask_gaps'] = True`` (the canSAS
importer, for a curved Q grid); scan-line point clouds such as RSMs are
untouched, since there the space between scan lines is real interpolation.

A cell is kept when its nearest real point is within ``factor`` local pixel
spacings, the spacing being the median distance from that point to its four
nearest neighbours. Inside a pixel footprint a cell is at most ~0.71 spacings
from a pixel, so ``factor = 1`` keeps every cell over the image and blanks
holes wider than a pixel and the strip between the hull and a concave edge.

Pure calc layer.
"""

from __future__ import annotations

import dataclasses

import numpy as np
from numpy.typing import NDArray
from scipy.spatial import cKDTree

from quantized.calc._grid_detect import detect_regular_grid
from quantized.calc.map import MapData

__all__ = ["mask_gaps"]


def mask_gaps(
    m: MapData, x: NDArray[np.float64], y: NDArray[np.float64], factor: float = 1.0
) -> MapData:
    """``m`` with the cells farther than ``factor`` local spacings from every
    finite point ``(x, y)`` set to NaN; ``metadata['gap_cells_blanked']`` counts them."""
    ok = np.isfinite(x) & np.isfinite(y)
    pts = np.column_stack([x[ok], y[ok]])
    if len(pts) < 6:
        return m
    layout = detect_regular_grid(pts[:, 0], pts[:, 1])
    scale = np.ones(2)
    if layout is not None and layout.nx > 1 and layout.ny > 1:
        steps = np.array([np.median(np.diff(layout.ux)), np.median(np.diff(layout.uy))])
        if steps.max() > 1.5 * steps.min():
            # Long pixels: the nearest points all lie along the fine axis, so a complete image
            # lost up to 60 % of its cells. Measure each direction in its own step.
            scale = 1.0 / steps
    tree = cKDTree(pts * scale)
    d, _ = tree.query(pts * scale, k=5)
    spacing = np.asarray(np.median(d[:, 1:], axis=1), dtype=float)
    gx, gy = np.meshgrid(m.x_axis, m.y_axis)
    dist, idx = tree.query(np.column_stack([gx.ravel(), gy.ravel()]) * scale)
    far = (dist > factor * spacing[idx]).reshape(m.z_grid.shape)
    newly = far & np.isfinite(m.z_grid)
    z = np.where(far, np.nan, m.z_grid)
    meta = {**m.metadata, "gap_cells_blanked": int(newly.sum())}
    return dataclasses.replace(m, z_grid=z, metadata=meta)
