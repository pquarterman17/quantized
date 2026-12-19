"""Last step of the reflectivity FFT: limits, uncertainties and the verdict.

Takes the detected peaks (strongest first) and returns what the result reports.
``superlattice_mode="evidence"`` (default) drops peaks the Q grid cannot
resolve, gives each peak a width-based uncertainty and claims a superlattice
only on positive evidence (``refl_fft_verdict``). ``"matlab"`` keeps the
MATLAB list and harmonic heuristic byte-for-byte (the golden-parity path),
which calls any single film with overtones a superlattice; the limits are then
reported as warnings only.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.fft_axis import thickness_limits_nm
from quantized.calc.refl_fft_verdict import judge_peaks

__all__ = ["SUPERLATTICE_MODES", "finish_peaks"]

_FloatArray = NDArray[np.float64]
SUPERLATTICE_MODES = ("evidence", "matlab")

UNCERTAINTY_NOTE = (
    "Half the FFT peak's full width at half height: the resolution of the Q range and window, "
    "not a statistical error. It excludes the bias from refraction when the Q range starts "
    "below the critical edge: simulated films and stacks under about 50 nm came out 5 to 20 % high."
)


def _half_width_nm(f: _FloatArray, t: _FloatArray, idx: int) -> float | None:
    """Half the FWHM (nm) of the FFT peak at ``idx``, or None when a neighbouring
    peak keeps the spectrum above half height on a side."""
    half = float(f[idx]) / 2.0
    left = idx
    while left > 0 and f[left] >= half:
        if f[left - 1] > f[left] and f[left] > half and left < idx:
            return None  # a rising shoulder: another peak merges here
        left -= 1
    right = idx
    while right < f.size - 1 and f[right] >= half:
        if f[right + 1] > f[right] and f[right] > half and right > idx:
            return None
        right += 1
    if f[left] >= half or f[right] >= half:
        return None  # ran off the searched range still above half height
    return float(t[right] - t[left]) / 2.0


def finish_peaks(
    mode: str,
    pk_thick: _FloatArray,
    pk_amps: _FloatArray,
    pk_idx: NDArray[np.int64],
    f_search: _FloatArray,
    t_search: _FloatArray,
    q_sorted: _FloatArray,
    legacy: Callable[[_FloatArray], tuple[dict[str, Any], list[str]]],
) -> tuple[_FloatArray, _FloatArray, dict[str, Any], list[str], dict[str, Any]]:
    """(thicknesses, amplitudes, superlattice block, labels, extra result fields)."""
    if mode not in SUPERLATTICE_MODES:
        raise ValueError(f"superlattice_mode must be one of {SUPERLATTICE_MODES} (got {mode!r})")
    lo, hi = thickness_limits_nm(q_sorted)
    extra: dict[str, Any] = {
        "superlattice_mode": mode,
        "thickness_limits_nm": [lo, hi],
        "uncertainty_note": UNCERTAINTY_NOTE,
    }
    outside = (pk_thick < lo) | (pk_thick > hi)
    if mode == "matlab":
        superlattice, labels = legacy(pk_thick)
        superlattice = {
            **superlattice,
            "verdict": "matlab",
            "reason": (
                "MATLAB harmonic heuristic (parity mode); a single film with overtones "
                "is reported as a superlattice"
            ),
        }
        extra["warnings"] = [
            f"{t:.3g} nm lies outside the resolvable range {lo:.3g} to {hi:.3g} nm "
            "(2*pi/Q_range to pi/dQ)"
            for t in pk_thick[outside]
        ]
        extra["thickness_uncertainties_nm"] = [_hw(f_search, t_search, int(i)) for i in pk_idx]
        return pk_thick, pk_amps, superlattice, labels, extra

    extra["excluded_peaks"] = [
        {
            "thickness_nm": float(t),
            "reason": (
                f"below the Q-range resolution {lo:.3g} nm (less than one fringe period fits)"
                if t < lo
                else f"above pi/dQ = {hi:.3g} nm (sampled less than twice per period: an alias)"
            ),
        }
        for t in pk_thick[outside]
    ]
    keep = ~outside
    pk_thick, pk_amps, pk_idx = pk_thick[keep], pk_amps[keep], pk_idx[keep]
    if pk_thick.size == 0:
        raise ValueError(
            f"no thickness peak lies inside the resolvable range {lo:.3g} to {hi:.3g} nm "
            "(2*pi/Q_range to pi/dQ); widen the Q range or use finer steps. Nothing was reported."
        )
    extra["thickness_uncertainties_nm"] = [_hw(f_search, t_search, int(i)) for i in pk_idx]
    noise = float(np.median(f_search))
    verdict = judge_peaks(pk_thick, pk_amps, lo, noise)
    nan = float("nan")
    ti, pi = verdict["total_index"], verdict["period_index"]
    superlattice = {
        "detected": verdict["verdict"] == "superlattice",
        "verdict": verdict["verdict"],
        "reason": verdict["reason"],
        "bilayer_period_nm": float(pk_thick[pi]) if pi is not None else nan,
        "total_thickness_nm": float(pk_thick[ti]) if ti is not None else nan,
        "n_repeats": verdict["n_repeats"],
        "sublayer_a_nm": nan,
        "sublayer_b_nm": nan,
        "suppressed_orders": [],
    }
    return pk_thick, pk_amps, superlattice, list(verdict["labels"]), extra


def _hw(f: _FloatArray, t: _FloatArray, idx: int) -> float | None:
    v = _half_width_nm(f, t, idx)
    return None if v is None or not math.isfinite(v) else v
