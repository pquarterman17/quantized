"""Background subtraction on a chosen set of FIT rows, applied to every row.

Pure calc layer. ``subtract_mag_background`` / ``subtract_hysteresis_background``
(``magnetometry.py``, golden vs MATLAB) fit AND subtract over the rows they are
given. A worksheet with excluded or filtered-out rows needs the fit to read only
the rows the user left in while the output stays row-aligned with the source, so
here the fit runs on ``fit_rows`` (a boolean mask over the input) and the result is
subtracted from every row: the same slope, intercept and offset as the same data
with the left-out rows deleted. Each function also returns the notices the plain
functions never gave (a silent fall-back to the whole range, a no-op).
"""

from __future__ import annotations

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .magnetometry import subtract_hysteresis_background, subtract_mag_background
from .magnetometry_tails import TailCheck, check_tails

__all__ = ["hysteresis_tail_check_rows", "subtract_hysteresis_background_rows", "subtract_mag_background_rows"]  # noqa: E501


def _mask(fit_rows: ArrayLike | None, n: int) -> NDArray[np.bool_]:
    if fit_rows is None:
        return np.ones(n, dtype=bool)
    mask = np.asarray(fit_rows, dtype=bool).ravel()
    if mask.size != n:
        raise ValueError("fit_rows must have one entry per row")
    return mask


def subtract_mag_background_rows(
    temperature: ArrayLike,
    moment: ArrayLike,
    *,
    fit_rows: ArrayLike | None = None,
    fit_range: tuple[float, float] | None = None,
    auto_fraction: float = 0.1,
) -> tuple[NDArray[np.float64], float, float, str]:
    """M(T): fit ``M = slope*T + intercept`` on ``fit_rows`` only (the high-T window
    is measured on those rows), subtract it from every row.

    Returns ``(corrected, slope, intercept, warning)``. ``warning`` is non-empty when
    the fit window held fewer than 2 rows and the fit used every fit row instead
    (the behaviour of :func:`subtract_mag_background`, now said).
    """
    t = np.asarray(temperature, dtype=float).ravel()
    m = np.asarray(moment, dtype=float).ravel()
    if m.size != t.size:
        raise ValueError("temperature and moment must be the same length")
    mask = _mask(fit_rows, t.size)
    tf, mf = t[mask], m[mask]
    _, slope, intercept = subtract_mag_background(
        tf, mf, fit_range=fit_range, auto_fraction=auto_fraction
    )
    in_window = (
        (tf >= tf.max() - auto_fraction * (tf.max() - tf.min()))
        if fit_range is None
        else ((tf >= fit_range[0]) & (tf <= fit_range[1]))
    )
    warning = ""
    if int(in_window.sum()) < 2:
        warning = (
            f"The high-T fit window held fewer than 2 rows, so the line was fitted to all "
            f"{tf.size} fit rows instead. Raise the high-T fraction to choose the window."
        )
    return np.asarray(m - (slope * t + intercept), dtype=float), slope, intercept, warning


def subtract_hysteresis_background_rows(
    h: ArrayLike,
    m: ArrayLike,
    *,
    fit_rows: ArrayLike | None = None,
    hi_fraction: float = 0.7,
    min_points: int = 4,
) -> tuple[NDArray[np.float64], float, float, str]:
    """M(H): find the saturated tails (``|H| > hi_fraction * max|H|``) on ``fit_rows``
    only, fit ``chi`` and the centring offset there, remove them from every row.

    Returns ``(corrected, slope, offset, warning)``; ``warning`` says when too few
    tail points were found and ``M`` is returned unchanged.
    """
    hv = np.asarray(h, dtype=float).ravel()
    mv = np.asarray(m, dtype=float).ravel()
    if hv.size != mv.size:
        raise ValueError("h and m must be the same length")
    mask = _mask(fit_rows, hv.size)
    _, slope, offset = subtract_hysteresis_background(
        hv[mask], mv[mask], hi_fraction=hi_fraction, min_points=min_points
    )
    warning = ""
    if slope == 0.0 and offset == 0.0:
        warning = (
            "No high-field background was found on the fit rows (too few saturated-tail "
            "points, or the field span is degenerate): the moment is unchanged."
        )
    elif slope == 0.0:
        warning = (
            "No high-field slope was found on the fit rows: only the vertical offset was "
            "removed. Lower the high-field fraction to widen the tails."
        )
    return np.asarray(mv - slope * hv - offset, dtype=float), slope, offset, warning


def hysteresis_tail_check_rows(
    h: ArrayLike,
    m: ArrayLike,
    *,
    fit_rows: ArrayLike | None = None,
    hi_fraction: float = 0.7,
) -> TailCheck:
    """Is the loop closed at the field ends, on the rows the background is fitted on?

    A background (and the centring offset) read from tails where the two branches
    have not merged removes real moment; callers refuse it unless told otherwise.
    """
    hv = np.asarray(h, dtype=float).ravel()
    mv = np.asarray(m, dtype=float).ravel()
    if hv.size != mv.size:
        raise ValueError("h and m must be the same length")
    mask = _mask(fit_rows, hv.size)
    return check_tails(hv[mask], mv[mask], hi_fraction=hi_fraction)
