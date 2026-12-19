"""One pass of the reflectivity FFT: preprocess, resample, window, FFT, find peaks.

Shared by the default (evidence) path, which runs it several times (corrected and
uncorrected for refraction, every preprocess mode), and the MATLAB-parity path,
which runs it once with the original clamp and bin-centre peak positions.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.interpolate import PchipInterpolator

__all__ = ["PREPROCESS_MODES", "spectrum_peaks"]

_FloatArray = NDArray[np.float64]
PREPROCESS_MODES = ("logR", "logRQ4", "R", "RQ4")


def spectrum_peaks(
    q: _FloatArray,
    r: _FloatArray,
    *,
    preprocess: str,
    window: str,
    max_thickness_nm: float,
    prominence: float,
    matlab: bool,
    fft: Any,
) -> dict[str, Any]:
    """Peaks of the FFT of R(Q) for one preprocess mode. ``matlab=True`` clamps a
    non-positive R to 1e-30 before the log (the original); otherwise those points
    are left out and counted (a clamp turns each into a spike of about -30 decades
    that the FFT reports as a thickness) and peak positions are interpolated
    between FFT bins. ``fft`` is ``reductions_fft._uniform_q_fft``."""
    r_proc = np.asarray(r, dtype=float)
    qq = np.asarray(q, dtype=float)
    n_dropped = 0
    if "Q4" in preprocess:
        r_proc = np.asarray(r_proc * np.maximum(qq, 1e-6) ** 4, dtype=float)
    if preprocess.startswith("log"):
        if matlab:
            r_proc = np.asarray(np.log10(np.maximum(r_proc, 1e-30)), dtype=float)
        else:
            good = np.isfinite(r_proc) & (r_proc > 0)
            n_dropped = int(good.size - good.sum())
            qq, r_proc = qq[good], np.log10(r_proc[good])
            if qq.size < 10:
                raise ValueError(
                    f"only {qq.size} points have R > 0 ({n_dropped} left out); too few"
                )
    order = np.argsort(qq, kind="stable")
    q_sorted, r_sorted = qq[order], r_proc[order]
    if np.any(np.diff(q_sorted) <= 0):
        raise ValueError(
            "the x axis has repeated values (for example two polarization blocks stacked in "
            "one worksheet); analyse one block at a time. Nothing was computed."
        )
    q_uniform = np.linspace(float(q_sorted[0]), float(q_sorted[-1]), q_sorted.size)
    r_uniform = np.asarray(PchipInterpolator(q_sorted, r_sorted)(q_uniform), dtype=float)
    trend = np.polyfit(q_uniform, r_uniform, 1)
    r_uniform = np.asarray(r_uniform - np.polyval(trend, q_uniform), dtype=float)
    f, thickness_nm, _ = fft(q_uniform, r_uniform, window)

    search_min0 = 3  # MATLAB bin 4, 0-based
    below = np.nonzero(thickness_nm <= max_thickness_nm)[0]
    search_max = int(below[-1]) + 1 if below.size else 0
    if search_max < search_min0 + 2:
        search_max = f.size
    f_search = np.asarray(f[search_min0:search_max], dtype=float)
    t_search = np.asarray(thickness_nm[search_min0:search_max], dtype=float)

    n_s = f_search.size
    interior = np.arange(1, n_s - 1)
    is_max = (f_search[interior] > f_search[interior - 1]) & (
        f_search[interior] > f_search[interior + 1]
    )
    max_idx = interior[is_max]
    if max_idx.size == 0:
        max_idx = np.asarray([int(np.argmax(f_search))])
    pk_amps = f_search[max_idx]
    pk_thick = t_search[max_idx]
    pk_idx = np.asarray(max_idx, dtype=np.int64)

    prominences = np.empty(pk_amps.size, dtype=float)
    for j, idx in enumerate(max_idx):  # height above the higher flanking minimum
        prominences[j] = pk_amps[j] - max(
            float(np.min(f_search[: idx + 1])), float(np.min(f_search[idx:]))
        )
    keep = prominences > prominence * float(np.max(prominences))
    pk_amps, pk_thick, pk_idx = pk_amps[keep], pk_thick[keep], pk_idx[keep]
    order2 = np.argsort(-pk_amps, kind="stable")[:20]
    pk_amps, pk_thick, pk_idx = pk_amps[order2], pk_thick[order2], pk_idx[order2]
    if not matlab:
        pk_thick = _interpolate(f_search, t_search, pk_idx, pk_thick)
    return {
        "q_sorted": q_sorted,
        "f_search": f_search,
        "t_search": t_search,
        "pk_thick": pk_thick,
        "pk_amps": pk_amps,
        "pk_idx": pk_idx,
        "n_dropped": n_dropped,
    }


def _interpolate(
    f: _FloatArray, t: _FloatArray, idx: NDArray[np.int64], t_bin: _FloatArray
) -> _FloatArray:
    """Parabola through the peak bin and its two neighbours: the position between bins."""
    out = np.array(t_bin, dtype=float)
    dt = float(t[1] - t[0]) if t.size > 1 else 0.0
    for k, i in enumerate(idx):
        if 0 < i < f.size - 1:
            a, b, c = float(f[i - 1]), float(f[i]), float(f[i + 1])
            den = a - 2.0 * b + c
            if den < 0.0:
                out[k] = t_bin[k] + 0.5 * (a - c) / den * dt
    return out
