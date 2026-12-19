"""FFT-based thickness reductions (PORT_PLAN #19) — see reductions.py.

Split from calc/reductions.py to respect the 500-line ceiling. Both public
functions re-export through ``quantized.calc.reductions``.

- ``fft_thickness``    — ``+bosonPlotter/peakTools.m`` ``fftThickness/doFFT``
- ``reflectivity_fft`` — ``peakTools.m`` ``reflectivityFFT/doReflFFT``
  (including the superlattice harmonic analysis)
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.interpolate import PchipInterpolator

from quantized.calc.fft_axis import axis_to_q, check_thickness_limits, thickness_limits_nm
from quantized.calc.refl_fft_core import spectrum_peaks
from quantized.calc.refl_fft_evidence import evidence_result
from quantized.calc.refl_fft_finish import finish_peaks

__all__ = ["fft_thickness", "reflectivity_fft"]

_FloatArray = NDArray[np.float64]


def _window(name: str, n: int) -> _FloatArray:
    """MATLAB peakTools window formulas (symmetric, N-1 denominator)."""
    k = np.arange(n, dtype=float)
    if name == "hann":
        return np.asarray(0.5 * (1.0 - np.cos(2.0 * math.pi * k / (n - 1))), dtype=float)
    if name == "blackman":
        return np.asarray(
            0.42
            - 0.5 * np.cos(2.0 * math.pi * k / (n - 1))
            + 0.08 * np.cos(4.0 * math.pi * k / (n - 1)),
            dtype=float,
        )
    if name == "none":
        return np.ones(n, dtype=float)
    raise ValueError(f"unknown window {name!r} (expected 'hann', 'blackman' or 'none')")


def _next_pow2_len(n: int) -> int:
    """MATLAB ``2^nextpow2(4*N)`` — smallest power of two >= 4*N."""
    return 1 << (4 * n - 1).bit_length()


def _uniform_q_fft(
    q: _FloatArray, signal: _FloatArray, window: str
) -> tuple[_FloatArray, _FloatArray, _FloatArray]:
    """Shared tail of both FFT reductions: pchip onto a uniform Q grid is done
    by the callers (they differ in detrending); this applies the window and
    the 4x zero-padded FFT, returning (F_half, thickness_nm_axis, w) —
    thickness axis in nm from ``2*pi*k / (N_fft*dQ)`` Angstroms."""
    n = signal.size
    w = _window(window, n)
    windowed = signal * w
    n_fft = _next_pow2_len(n)
    f = np.asarray(np.abs(np.fft.fft(windowed, n_fft))[: n_fft // 2], dtype=float)
    dq = float(q[1] - q[0])
    thickness_a = 2.0 * math.pi * np.arange(n_fft // 2, dtype=float) / (n_fft * dq)
    return f, np.asarray(thickness_a / 10.0, dtype=float), w


def fft_thickness(
    two_theta_deg: Any,
    intensity: Any,
    wavelength_a: float | None = None,
    *,
    x_axis: str = "two_theta_deg",
    two_theta_min: float | None = None,
    two_theta_max: float | None = None,
    window: str = "hann",
    max_thickness_nm: float = 200.0,
) -> dict[str, Any]:
    """Film thickness from Laue-fringe periodicity via FFT (XRD).

    The x axis is 2-theta in degrees (``x_axis="two_theta_deg"``, converted to
    Q with the wavelength) or already Q (``"q_inv_angstrom"`` / ``"q_inv_nm"``,
    no wavelength needed); any other axis is refused. ``two_theta_deg`` holds
    the x values and ``two_theta_min/max`` the range, both in that axis's own
    unit. Then pchip-resample to a uniform Q grid, mean-subtract, window,
    4x zero-padded FFT; the strongest peak in bins 4..(t <= max) is the
    thickness, with the FFT-peak FWHM/2 as the uncertainty. A thickness below
    the Q-range resolution (2 pi / Q range) or above what the Q step can
    resolve (pi / dQ) is refused, not reported.
    """
    x_all = np.asarray(two_theta_deg, dtype=float).ravel()
    y_all = np.asarray(intensity, dtype=float).ravel()
    if x_all.size != y_all.size:
        raise ValueError("two_theta and intensity must have the same length")
    if x_axis == "two_theta_deg" and (
        wavelength_a is None or wavelength_a <= 0 or not math.isfinite(wavelength_a)
    ):
        raise ValueError("wavelength_a must be positive and finite")

    lo = float(x_all.min()) if two_theta_min is None else float(two_theta_min)
    hi = float(x_all.max()) if two_theta_max is None else float(two_theta_max)
    if lo >= hi:
        raise ValueError("two_theta_min must be less than two_theta_max")
    mask = (x_all >= lo) & (x_all <= hi)
    if int(mask.sum()) < 10:
        raise ValueError("too few data points in selected range (need >= 10)")
    x_sel = x_all[mask]
    i_sel = y_all[mask]

    q = axis_to_q(x_sel, x_axis, wavelength_a)
    order = np.argsort(q, kind="stable")  # interp1 sorts sample points internally
    q_sorted = q[order]
    i_sorted = i_sel[order]
    if np.any(np.diff(q_sorted) <= 0):
        raise ValueError("the x axis has repeated values; remove duplicate points and run again")

    n_pts = q_sorted.size
    q_uniform = np.linspace(float(q_sorted[0]), float(q_sorted[-1]), n_pts)
    i_uniform = np.asarray(PchipInterpolator(q_sorted, i_sorted)(q_uniform), dtype=float)
    i_uniform = np.asarray(i_uniform - np.mean(i_uniform), dtype=float)

    f, thickness_nm, _ = _uniform_q_fft(q_uniform, i_uniform, window)

    # MATLAB searches F(4:searchMax) (1-based) — skip the DC/low bins.
    search_min0 = 3  # 0-based index of MATLAB bin 4
    below = np.nonzero(thickness_nm <= max_thickness_nm)[0]
    search_max = int(below[-1]) + 1 if below.size else 0  # exclusive, = MATLAB count
    if search_max < search_min0 + 2:
        search_max = f.size
    seg = f[search_min0:search_max]
    peak_rel = int(np.argmax(seg))
    peak_val = float(seg[peak_rel])
    peak_idx = peak_rel + search_min0
    t_nm = float(thickness_nm[peak_idx])
    skipped: list[dict[str, Any]] = []
    lo_nm, hi_nm = thickness_limits_nm(q_sorted)
    if not lo_nm <= t_nm <= hi_nm:
        # The strongest peak lies outside what this Q range can resolve (low-frequency
        # leakage or an alias). Skip it and take the strongest peak inside the limits,
        # but only when that one clearly stands out; otherwise refuse.
        skipped.append(
            {
                "thickness_nm": t_nm,
                "reason": (
                    f"below the Q-range resolution {lo_nm:.3g} nm"
                    if t_nm < lo_nm
                    else f"above pi/dQ = {hi_nm:.3g} nm"
                ),
            }
        )
        inside = np.nonzero(
            (thickness_nm[search_min0:search_max] >= lo_nm)
            & (thickness_nm[search_min0:search_max] <= hi_nm)
        )[0]
        local = [
            int(i)
            for i in inside
            if 0 < i < seg.size - 1 and seg[i] > seg[i - 1] and seg[i] > seg[i + 1]
        ]
        ranked = sorted(local, key=lambda i: -float(seg[i]))
        best = float(seg[ranked[0]]) if ranked else 0.0
        runner = float(seg[ranked[1]]) if len(ranked) > 1 else 0.0
        floor_level = float(np.median(seg[inside])) if inside.size else 0.0
        if not ranked or best < 4.0 * floor_level or best < 1.5 * runner or best < 0.2 * peak_val:
            raise ValueError(
                "no FFT peak inside the resolvable range stands out: the strongest peak "
                f"({t_nm:.3g} nm) is outside it and the peaks inside are under a fifth of its "
                "height (a decaying reflectivity curve needs the Reflectivity FFT tool, which "
                "divides out the Q^-4 decay). Nothing was reported."
            )
        peak_rel = ranked[0]
        peak_val = best
        peak_idx = peak_rel + search_min0
        t_nm = float(thickness_nm[peak_idx])
    limits = check_thickness_limits(t_nm, q_sorted, "the strongest FFT peak, a thickness of")

    # Uncertainty from the FFT-peak FWHM (searched over the FULL half-spectrum
    # like MATLAB, not just the restricted range).
    half_max = peak_val / 2.0
    left_below = np.nonzero(f[: peak_idx + 1] < half_max)[0]
    right_below = np.nonzero(f[peak_idx:] < half_max)[0]
    if left_below.size and right_below.size:
        left_idx = int(left_below[-1])
        right_idx = peak_idx + int(right_below[0])
        fwhm_bins = right_idx - left_idx
        hw = math.ceil(fwhm_bins / 2)
        dt_nm = float(
            thickness_nm[min(peak_idx + hw, thickness_nm.size - 1)]
            - thickness_nm[max(peak_idx - hw, 0)]
        )
        uncertainty_nm = dt_nm / 2.0
    else:
        uncertainty_nm = float("nan")

    return {
        "thickness_nm": t_nm,
        "uncertainty_nm": uncertainty_nm,
        "uncertainty_note": (
            ""
            if math.isfinite(uncertainty_nm)
            else "no uncertainty: the FFT peak never falls below half its height on both sides"
        ),
        "wavelength_a": wavelength_a,
        "x_axis": x_axis,
        "two_theta_range": [lo, hi],
        "skipped_peaks": skipped,
        **limits,
        "fft_magnitude": f[:search_max].tolist(),
        "thickness_axis": thickness_nm[:search_max].tolist(),
        "n_points": int(mask.sum()),
    }


_PREPROCESS_MODES = ("logR", "logRQ4", "R", "RQ4")


def reflectivity_fft(
    x: Any,
    reflectivity: Any,
    *,
    is_neutron: bool = False,
    wavelength_a: float | None = None,
    x_min: float | None = None,
    x_max: float | None = None,
    window: str = "hann",
    preprocess: str = "logR",
    max_thickness_nm: float = 500.0,
    peak_prominence_threshold: float = 0.05,
    x_axis: str | None = None,
    superlattice_mode: str = "evidence",
    critical_q: float | str | None = "auto",
) -> dict[str, Any]:
    """Film thickness(es) from Kiessig-fringe periodicity via FFT.

    ``x_axis`` (``"two_theta_deg"``, ``"q_inv_angstrom"`` or ``"q_inv_nm"``)
    names the x axis and overrides ``is_neutron``; it also refuses values that
    cannot be that axis (2-theta outside 0-180 degrees, negative Q). Without
    it the legacy ``is_neutron`` switch decides and nothing is checked.

    ``superlattice_mode="evidence"`` (default) claims a superlattice only when
    a total-thickness peak rises above a comb of period peaks (a single film's
    overtones fade), drops peaks outside 2*pi/Q_range .. pi/dQ and adds peak
    uncertainties, and the result also carries the refraction correction
    (``critical_q``: ``"auto"`` estimates Qc from a total-reflection plateau and
    corrects only if one is there, a number in 1/Angstrom gives it, ``"off"``
    turns it off; both the corrected and the uncorrected strongest peak are
    reported), R <= 0 points left out of the log modes, and whether the four
    preprocess modes agree; ``"matlab"`` is the original harmonic heuristic and list
    (golden parity), which reports a single film as a superlattice.

    Supports neutron NR (``x`` already Q in 1/Angstrom) and XRR (``x`` in
    degrees 2-theta, converted with ``wavelength_a``). Preprocess modes
    ``logR`` / ``logRQ4`` / ``R`` / ``RQ4`` (Q^4 = Fresnel correction),
    linear detrend, window, 4x zero-padded FFT, multi-peak detection with a
    prominence filter, and the MATLAB superlattice heuristics (harmonic
    scoring at 8% tolerance, satellite counting, suppressed-order sublayer
    split).
    """
    if preprocess not in _PREPROCESS_MODES:
        raise ValueError(f"preprocess must be one of {_PREPROCESS_MODES} (got {preprocess!r})")
    if not 0.0 < peak_prominence_threshold <= 1.0:
        raise ValueError("peak_prominence_threshold must be in (0, 1]")
    x_all = np.asarray(x, dtype=float).ravel()
    r_all = np.asarray(reflectivity, dtype=float).ravel()
    if x_all.size != r_all.size:
        raise ValueError("x and reflectivity must have the same length")

    lo = float(x_all.min()) if x_min is None else float(x_min)
    hi = float(x_all.max()) if x_max is None else float(x_max)
    if lo >= hi:
        raise ValueError("x_min must be less than x_max")
    mask = (x_all >= lo) & (x_all <= hi)
    if int(mask.sum()) < 10:
        raise ValueError("too few data points in selected range (need >= 10)")
    x_sel = x_all[mask]
    r_sel = r_all[mask]

    if x_axis is not None:
        is_neutron = x_axis != "two_theta_deg"
        q = axis_to_q(x_sel, x_axis, wavelength_a)
    elif is_neutron:
        q = np.asarray(x_sel, dtype=float)
    else:
        if wavelength_a is None or not math.isfinite(wavelength_a) or wavelength_a <= 0:
            raise ValueError("wavelength_a is required (positive, finite) for XRR mode")
        q = np.asarray(
            (4.0 * math.pi / wavelength_a) * np.sin(x_sel / 2.0 * math.pi / 180.0), dtype=float
        )

    if superlattice_mode == "evidence":
        ev = evidence_result(
            q,
            r_sel,
            preprocess=preprocess,
            window=window,
            max_thickness_nm=max_thickness_nm,
            prominence=peak_prominence_threshold,
            critical_q=critical_q,
            fft=_uniform_q_fft,
            legacy=_superlattice_analysis,
        )
        pk_thick, pk_amps, superlattice, labels, extra = (
            ev["pk_thick"],
            ev["pk_amps"],
            ev["superlattice"],
            ev["labels"],
            ev["extra"],
        )
        f_search, t_search = ev["f_search"], ev["t_search"]
    else:
        sp = spectrum_peaks(
            q,
            r_sel,
            preprocess=preprocess,
            window=window,
            max_thickness_nm=max_thickness_nm,
            prominence=peak_prominence_threshold,
            matlab=True,
            fft=_uniform_q_fft,
        )
        f_search, t_search = sp["f_search"], sp["t_search"]
        pk_thick, pk_amps, superlattice, labels, extra = finish_peaks(
            superlattice_mode,
            sp["pk_thick"],
            sp["pk_amps"],
            sp["pk_idx"],
            f_search,
            t_search,
            sp["q_sorted"],
            _superlattice_analysis,
        )

    result: dict[str, Any] = {
        "thicknesses_nm": pk_thick.tolist(),
        "amplitudes": pk_amps.tolist(),
        "harmonic_labels": labels,
        "q_range": [float(q.min()), float(q.max())],
        "preprocess": preprocess,
        "fft_magnitude": f_search.tolist(),
        "thickness_axis": t_search.tolist(),
        "is_neutron": is_neutron,
        "superlattice": superlattice,
        **extra,
    }
    if not is_neutron:
        result["wavelength_a"] = wavelength_a
    return result


_HARM_TOL = 0.08  # MATLAB harmTol: 8% relative tolerance for harmonic matching


def _ml_round(x: float) -> int:
    """MATLAB round(): half away from zero (Python round() is half-to-even)."""
    return int(math.floor(x + 0.5)) if x >= 0 else int(math.ceil(x - 0.5))


def _superlattice_analysis(
    pk_thick: _FloatArray,
) -> tuple[dict[str, Any], list[str]]:
    """Port of the doReflFFT superlattice block: try the 5 smallest peak
    thicknesses as bilayer-period candidates, score how many peaks sit on
    integer harmonics, and accept at >= 3 matches."""
    n_pk = pk_thick.size
    labels = [""] * n_pk

    detected = False
    lambda_nm = float("nan")
    total_nm = float("nan")
    n_repeats: float = float("nan")
    sub_a_nm = float("nan")
    sub_b_nm = float("nan")
    suppressed: list[int] = []

    if n_pk >= 2:
        t_asc = np.sort(pk_thick)
        best_score = 0
        best_lambda = float("nan")
        for cand in t_asc[: min(5, n_pk)]:
            score = 0
            for t in pk_thick:
                ratio = t / cand
                nr = _ml_round(ratio)
                if nr >= 1 and abs(ratio - nr) / nr < _HARM_TOL:
                    score += 1
            if score > best_score:
                best_score = score
                best_lambda = float(cand)

        if best_score >= 3:
            detected = True
            lambda_nm = best_lambda

            n_max = 1
            for t in pk_thick:
                ratio = t / lambda_nm
                nr = _ml_round(ratio)
                if nr >= 1 and abs(ratio - nr) / nr < _HARM_TOL and nr > n_max:
                    n_max = nr

            # Satellites between Lambda and 2*Lambda imply extra repeats.
            n_sub = 0
            for t in pk_thick:
                if 1.15 * lambda_nm < t < 1.85 * lambda_nm:
                    ratio = t / lambda_nm
                    nr = _ml_round(ratio)
                    if not (nr == 2 and abs(ratio - 2) / 2 < _HARM_TOL):
                        n_sub += 1

            n_repeats = n_sub + 2 if n_sub > 0 else n_max
            total_nm = n_repeats * lambda_nm

            for order in range(2, min(6, max(n_max, 3)) + 1):
                expected = order * lambda_nm
                if not any(abs(t - expected) / expected < _HARM_TOL for t in pk_thick):
                    suppressed.append(order)

            if suppressed:
                sub_a_nm = lambda_nm / suppressed[0]
                sub_b_nm = lambda_nm - sub_a_nm

            bilayer_assigned = False
            for j, t in enumerate(pk_thick):
                ratio = t / lambda_nm
                nr = _ml_round(ratio)
                is_harm = nr >= 1 and abs(ratio - nr) / nr < _HARM_TOL
                if is_harm and nr == 1 and not bilayer_assigned:
                    labels[j] = "Bilayer Λ"
                    bilayer_assigned = True
                elif is_harm and nr >= 2:
                    labels[j] = f"SL order {nr}"
                elif 1.15 * lambda_nm < t < 1.85 * lambda_nm:
                    nr2 = _ml_round(t / lambda_nm)
                    if not (nr2 == 2 and abs(t / lambda_nm - 2) / 2 < _HARM_TOL):
                        labels[j] = "Satellite"
                    # MATLAB leaves the order-2-within-tol case unlabeled here
                else:
                    labels[j] = "Independent"

    superlattice = {
        "detected": detected,
        "bilayer_period_nm": lambda_nm,
        "total_thickness_nm": total_nm,
        "n_repeats": n_repeats,
        "sublayer_a_nm": sub_a_nm,
        "sublayer_b_nm": sub_b_nm,
        "suppressed_orders": suppressed,
    }
    return superlattice, labels
