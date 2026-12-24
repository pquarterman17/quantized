"""Batch peak integration across a spectra series, with optional alignment.

ORIGIN_GAP_PLAN #35. Composes the shipped primitives — cross-correlation
alignment (``calc.spectral.cross_correlation``) and per-region trapezoid
integration (``calc.peak_integrate.integrate_peaks``) — over a stack of
spectra sharing one x-axis. Produces per-spectrum results plus area /
centroid / FWHM matrices (one row per spectrum, one column per region) so the
caller gets parameter-vs-spectrum trends for free. Failure is isolated
per spectrum: one bad trace yields a flagged row, never a dead batch (the
batch-run philosophy of #3).

Pure calc layer — ndarrays in, plain dict out.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.peak_dips import Direction, integrate_directed
from quantized.calc.peak_integrate import integrate_windows
from quantized.calc.peak_noise import estimate_noise
from quantized.calc.spectral import cross_correlation

__all__ = ["batch_integrate_peaks"]

#: The largest shift alignment will apply, as a fraction of the trace length.
MAX_LAG_FRACTION = 0.25
# A lag is believed only if the correlation there (1) stands this many noise sigmas
# above zero (noise alone reaches ~4 over all lags) and (2) is at least this share
# of the two signals' norms (noise alone ~0.1; a peak at twice the noise ~0.27).
_MIN_MATCH_SNR = 6.0
_MIN_MATCH_R = 0.2
_NOT_ALIGNED = "not aligned: no feature matching the reference was found within the shift limit"


def _shift_samples(y: NDArray[np.float64], s: int) -> NDArray[np.float64]:
    """Shift ``y`` by ``s`` samples (``s>0`` delays / moves right); edge-filled.

    Edge fill (not wrap-around) keeps a shifted feature from bleeding across the
    trace ends into an integration region.
    """
    n = y.size
    if s == 0:
        return y.copy()
    out = np.empty_like(y)
    if s > 0:
        out[:s] = y[0]
        out[s:] = y[: n - s]
    else:
        k = -s
        out[n - k:] = y[-1]
        out[: n - k] = y[k:]
    return out


def _peak_signal(y: NDArray[np.float64]) -> NDArray[np.float64]:
    """What the alignment correlates: ``y`` with gaps interpolated and the line through
    its two ends removed. Raw intensities are dominated by the baseline, whose
    overlap with itself is largest at lag 0, so the true shift was never found."""
    ok = np.isfinite(y)
    if ok.sum() < 2:
        raise ValueError("alignment needs at least two finite points")
    idx = np.arange(y.size, dtype=float)
    v = np.asarray(np.interp(idx, idx[ok], y[ok]), dtype=float)
    k = max(1, y.size // 20)  # medians of the outer 5 %: a noise spike moves neither end
    x0, x1 = float(np.mean(idx[:k])), float(np.mean(idx[-k:]))
    y0, y1 = float(np.median(v[:k])), float(np.median(v[-k:]))
    slope = (y1 - y0) / (x1 - x0) if x1 > x0 else 0.0
    return np.asarray(v - (y0 + slope * (idx - x0)), dtype=float)


def _lag(reference: NDArray[np.float64], y: NDArray[np.float64]) -> int | None:
    """Samples by which ``y`` trails ``reference`` (most POSITIVE correlation
    within ``MAX_LAG_FRACTION`` of the trace), or None when the evidence is too
    weak: without a shared feature the maximum is an arbitrary lag of noise."""
    a, b = _peak_signal(reference), _peak_signal(y)
    cc = cross_correlation(a, b, normalize="none")
    limit = max(1, int(MAX_LAG_FRACTION * a.size))
    near = np.abs(cc["lags"]) <= limit
    lags, xc = cc["lags"][near], cc["xcorr"][near]
    i = int(np.argmax(xc))
    best, lag = float(xc[i]), int(lags[i])
    norm = float(np.linalg.norm(a) * np.linalg.norm(b))
    noise = float(np.linalg.norm(a)) * estimate_noise(b)
    # A maximum ON the limit is still rising beyond it.
    if not (norm > 0 and abs(lag) < limit and best >= _MIN_MATCH_R * norm
            and best >= _MIN_MATCH_SNR * noise):
        return None
    return lag


def batch_integrate_peaks(
    x: ArrayLike | None,
    spectra: list[ArrayLike],
    regions: list[tuple[float, float]],
    *,
    baseline: str = "linear",
    align: bool = False,
    reference: int = 0,
    labels: list[str] | None = None,
    xs: list[ArrayLike] | None = None,
    direction: Direction = "up",
) -> dict[str, Any]:
    """Integrate ``regions`` across every spectrum in ``spectra`` (shared ``x``).

    Pass ``xs`` (one x array per spectrum) instead of ``x`` when the spectra
    were measured on different grids: each is then integrated on its OWN x,
    never resampled. Alignment shifts by whole samples, so it needs one shared
    grid and is refused with ``xs``. Non-finite points are dropped by the
    integrator, so a gap (NaN) cell is not an error.

    With ``align=True`` each spectrum is cross-correlated against the
    ``reference`` spectrum (both with their end-to-end baseline removed) and
    shifted by the integer sample lag so a common feature lines up before
    integrating (regions are defined in the reference frame). The shift is at
    most ``MAX_LAG_FRACTION`` of the trace, and a spectrum whose correlation is
    too weak to fix it (no peak, buried in noise, further away than the limit)
    is integrated UNSHIFTED with ``aligned: false`` and an ``align_note``; rows
    carry ``aligned`` only when ``align`` was asked for. A strongly curved
    background shared with the reference can still dominate the match. Returns
    per-spectrum results and area/centroid/FWHM matrices
    ``(n_spectra, n_regions)``; a spectrum that fails integration gets an
    ``error`` and an all-NaN row rather than aborting the batch; within a
    spectrum each window is isolated the same way (``peaks[k].ok`` /
    ``peaks[k].error``, NaN numbers), so one empty window never fails the rest.

    ``direction="down"`` integrates dips (calc/peak_dips.py): areas and heights
    are negative, and a baseline of ``"none"`` is refused per spectrum.
    """
    if (x is None) == (xs is None):
        raise ValueError("pass exactly one of x or xs")
    if len(spectra) == 0:
        raise ValueError("batch_integrate_peaks needs at least one spectrum")
    if not regions:
        raise ValueError("batch_integrate_peaks needs at least one region")
    if not 0 <= reference < len(spectra):
        raise ValueError(f"reference index {reference} out of range")
    if labels is not None and len(labels) != len(spectra):
        raise ValueError("labels length must match the number of spectra")

    ys = [np.asarray(s, dtype=float).ravel() for s in spectra]
    if xs is None:
        xv = np.asarray(x, dtype=float).ravel()
        grids = [xv] * len(ys)
    else:
        if len(xs) != len(ys):
            raise ValueError("xs needs one x array per spectrum")
        if align:
            raise ValueError("alignment needs one shared x grid; pass x instead of xs")
        grids = [np.asarray(g, dtype=float).ravel() for g in xs]
        xv = grids[reference]
    for i, (g, y) in enumerate(zip(grids, ys, strict=True)):
        if y.size != g.size:
            raise ValueError(f"spectrum {i} length ({y.size}) must equal x length ({g.size})")

    ref = ys[reference]
    dx = float(np.nanmedian(np.diff(xv))) if xv.size > 1 else 0.0
    n_reg = len(regions)
    results: list[dict[str, Any]] = []
    area_m, cen_m, fwhm_m = [], [], []

    for i, y in enumerate(ys):
        label = labels[i] if labels else f"spectrum {i + 1}"
        row: dict[str, Any] = {"index": i, "label": label, "shift_samples": 0, "shift_x": 0.0}
        try:
            shift = 0
            yi = y
            if align:
                row["aligned"] = True
            if align and i != reference:
                # shift y back by the lag it trails ref by, onto the reference.
                found = _lag(ref, y)
                if found is None:
                    row["aligned"], row["align_note"] = False, _NOT_ALIGNED
                else:
                    shift = found
                    yi = _shift_samples(y, -shift)
                    row["shift_samples"], row["shift_x"] = shift, shift * dx
            integ = integrate_directed(
                integrate_windows, grids[i], yi, regions, baseline=baseline, direction=direction)
            # Each window stands alone: an empty one is flagged in its own
            # entry (``peaks[k].ok/error``) and the others still integrate.
            # The row is ``ok`` only when every window did; ``error`` then names
            # the windows that did not.
            failed = [p["error"] for p in integ["peaks"] if not p["ok"]]
            row["ok"] = not failed
            if failed:
                row["error"] = "; ".join(failed)
            row["total_area"] = integ["total_area"]
            row["peaks"] = integ["peaks"]
            area_m.append([p["area"] for p in integ["peaks"]])
            cen_m.append([p["centroid"] for p in integ["peaks"]])
            fwhm_m.append([p["fwhm"] for p in integ["peaks"]])
        except ValueError as exc:
            row["ok"] = False
            row["error"] = str(exc)
            row["total_area"] = float("nan")
            area_m.append([float("nan")] * n_reg)
            cen_m.append([float("nan")] * n_reg)
            fwhm_m.append([float("nan")] * n_reg)
        results.append(row)

    return {
        "regions": [[float(lo), float(hi)] for lo, hi in regions],
        "n_spectra": len(ys),
        "n_regions": n_reg,
        "aligned": bool(align),
        "reference": reference,
        "baseline": baseline,
        "results": results,
        "area_matrix": area_m,
        "centroid_matrix": cen_m,
        "fwhm_matrix": fwhm_m,
        "n_failed": sum(1 for r in results if not r["ok"]),
    }
