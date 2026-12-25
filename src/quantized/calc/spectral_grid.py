"""Finite-row selection and explicit grid alignment for spectral workflows."""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct


def selected_arrays(
    ds: DataStruct,
    channels: list[int],
    x_min: float | None,
    x_max: float | None,
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    if not channels:
        raise ValueError("select at least one signal channel")
    if len(set(channels)) != len(channels):
        raise ValueError("signal channels must be unique")
    if any(
        isinstance(c, (bool, np.bool_))
        or not isinstance(c, (int, np.integer))
        or c < 0
        or c >= ds.n_channels
        for c in channels
    ):
        raise ValueError(f"signal channel out of range for {ds.n_channels} columns")
    x = np.asarray(ds.time, dtype=float)
    y = np.asarray(ds.values[:, channels], dtype=float)
    mask = np.isfinite(x) & np.all(np.isfinite(y), axis=1)
    if x_min is not None:
        mask &= x >= x_min
    if x_max is not None:
        mask &= x <= x_max
    x = x[mask]
    y = y[mask]
    if x.size < 4:
        raise ValueError("need at least 4 finite rows in the selected X range")
    return x, y


def uniform_grid(
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    *,
    resample: bool,
) -> tuple[NDArray[np.float64], NDArray[np.float64], bool]:
    x, y, dx = _ascending_grid(x, y)
    spacing, uniform = _spacing(dx)
    if uniform:
        return x, y, False
    if not resample:
        spread = float(np.max(np.abs(dx - spacing)) / abs(spacing))
        raise ValueError(
            f"X spacing is not uniform (maximum relative deviation {spread:.3g}); "
            "enable resampling explicitly"
        )
    grid = np.linspace(float(x[0]), float(x[-1]), x.size)
    values = np.column_stack([np.interp(grid, x, y[:, col]) for col in range(y.shape[1])])
    return np.asarray(grid, dtype=float), np.asarray(values, dtype=float), True


def even_axis(x: NDArray[np.float64]) -> NDArray[np.float64]:
    """The X axis a plain FFT can use, or ``ValueError``. It takes one sampling rate from the
    median step, so a gap, random sampling or a sorted sweep loop moved and shrank every peak.

    Jittered or rounded time stamps are still even sampling (unless the rounding unit is near
    the step itself): what counts is that the running distance stays within 0.3 step of a
    straight line (which one dropped sample does not) with nine steps in ten within a quarter
    step of the mean, or within one step when every step is within a tenth of the mean. A one-way axis that wobbles so is replaced by its even spacing
    (the median of rounded steps is not the sampling interval). Only step sizes are checked:
    a sweep and its return in acquisition order is still accepted."""
    steps = np.abs(np.diff(x))
    median, uniform = _spacing(steps)
    if uniform or not median > 0:
        return x
    n = np.arange(x.size, dtype=float)
    path = np.r_[0.0, np.cumsum(steps)]
    dt, start = np.polyfit(n, path, 1)
    drift = float(np.max(np.abs(path - (start + dt * n))) / dt)
    off = np.abs(steps - dt)
    odd = float(np.mean(off > 0.25 * dt))
    # no single step far out: a timer's jitter adds up slowly, and may drift a whole step
    smooth = bool(np.all(off <= 0.1 * dt))
    if not ((drift <= 0.3 and odd <= 0.1) or (smooth and drift <= 1.0)):
        raise ValueError(
            f"X spacing is not uniform (up to {drift:.3g} steps away from even sampling), so "
            "this FFT cannot be computed. Use the Signal Processing window, which can resample."
        )
    signed = np.diff(x)
    if np.all(signed >= 0) or np.all(signed <= 0):
        sign = 1.0 if x[-1] >= x[0] else -1.0
        return np.asarray(x[0] + sign * dt * n, dtype=float)
    return x


def _ascending_grid(
    x: NDArray[np.float64],
    y: NDArray[np.float64],
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
    dx = np.diff(x)
    ascending = bool(np.all(dx > 0))
    descending = bool(np.all(dx < 0))
    if not ascending and not descending:
        raise ValueError(
            "X must be strictly monotonic for spectral analysis; "
            "split closed or repeated sweeps first"
        )
    if descending:
        x = x[::-1]
        y = y[::-1]
        dx = -dx[::-1]
    return x, y, dx


def _spacing(dx: NDArray[np.float64]) -> tuple[float, bool]:
    spacing = float(np.median(dx))
    uniform = bool(np.allclose(dx, spacing, rtol=1e-3, atol=max(abs(spacing) * 1e-9, 1e-15)))
    return spacing, uniform


def aligned_correlation_arrays(
    left_ds: DataStruct,
    left_channel: int,
    right_ds: DataStruct,
    right_channel: int,
    *,
    x_min: float | None,
    x_max: float | None,
    resample: bool,
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64], bool]:
    """Return two signals on one explicit, shared grid.

    Different worksheets often have different missing rows or acquisition
    grids. Correlating row positions would be scientifically wrong, so a
    mismatch is refused unless the caller explicitly opts into interpolation.
    The coarser median spacing is used to avoid manufacturing resolution, and
    the aligned grid never has more rows than the denser measured overlap.
    """
    left_x, left_y = selected_arrays(left_ds, [left_channel], x_min, x_max)
    right_x, right_y = selected_arrays(right_ds, [right_channel], x_min, x_max)
    left_x, left_y, _ = _ascending_grid(left_x, left_y)
    right_x, right_y, _ = _ascending_grid(right_x, right_y)
    lo = max(float(left_x[0]), float(right_x[0]))
    hi = min(float(left_x[-1]), float(right_x[-1]))
    if hi <= lo:
        raise ValueError("the two X ranges do not overlap")
    left_mask = (left_x >= lo) & (left_x <= hi)
    right_mask = (right_x >= lo) & (right_x <= hi)
    lx, rx = left_x[left_mask], right_x[right_mask]
    ly, ry = left_y[left_mask, 0], right_y[right_mask, 0]
    if lx.size < 4 or rx.size < 4:
        raise ValueError(
            "the overlapping X range needs at least 4 measured rows from each worksheet"
        )
    left_spacing, left_uniform = _spacing(np.diff(lx))
    right_spacing, right_uniform = _spacing(np.diff(rx))
    same_grid = lx.size == rx.size and np.allclose(
        lx, rx, rtol=1e-9, atol=max(abs(hi - lo) * 1e-12, 1e-15)
    )
    if same_grid and left_uniform and right_uniform:
        return lx, ly, ry, False
    if not resample:
        reason = "X spacing is not uniform" if same_grid else "the two X grids differ"
        raise ValueError(f"{reason}; enable resampling explicitly")
    spacing = max(left_spacing, right_spacing)
    span = hi - lo
    if not np.isfinite(span):
        raise ValueError("the overlapping X range is too large to align safely")
    row_cap = max(lx.size, rx.size)
    ratio = span / spacing
    count = (
        row_cap
        if not np.isfinite(ratio) or ratio >= row_cap - 1
        else int(np.floor(ratio)) + 1
    )
    if count < 4:
        raise ValueError("the overlapping X range needs at least 4 aligned rows")
    grid = np.linspace(lo, hi, count)
    return (
        grid,
        np.interp(grid, left_x, left_y[:, 0]),
        np.interp(grid, right_x, right_y[:, 0]),
        True,
    )
