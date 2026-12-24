"""Single-peak fitting + peak de-duplication. Port of +bosonPlotter/+peak.

Pure calc layer (ndarray in → result dict out). ``fit_single_peak`` fits one
peak inside a user window to one of five line-shape models via Nelder-Mead
(scipy's ``minimize`` ↔ MATLAB ``fminsearch`` — shared simplex constants), then
derives FWHM / area / eta exactly as ``+bosonPlotter/+peak/fitSinglePeak.m``.
``deduplicate_peaks`` is the overlap-merge rule from ``deduplicatePeaks.m``.

The objective mirrors MATLAB's choice of evaluator per model: raw inline
formulas (no clamping) for Gaussian/Lorentzian/Pseudo-Voigt, and the validating
``split_pearson_vii`` / ``tch_pseudo_voigt`` for the asymmetric/TCH models — so a
simplex that probes an invalid region aborts the fit with ``fminsearch-error``
the same way MATLAB's ``utilities.splitPearsonVII`` ``error`` does.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.optimize import minimize

from .peak_ka2 import Ka2Spec, doublet_eval
from .peakshapes import AREA_G as _A_G
from .peakshapes import AREA_L as _A_L
from .peakshapes import pearson_vii_area, split_pearson_vii, tch_pseudo_voigt

__all__ = [
    "MODELS",
    "deduplicate_peaks",
    "eval_multi_peak",
    "eval_multi_peak_pv",
    "fit_single_peak",
]

_LN2 = math.log(2.0)

MODELS = ("Lorentzian", "Gaussian", "Pseudo-Voigt", "Split Pearson VII", "TCH-pV")


def _model_eval(model: str, p: NDArray[np.float64], x: NDArray[np.float64]) -> NDArray[np.float64]:
    """Raw model evaluation used inside the objective (matches fitSinglePeak.m)."""
    if model == "Gaussian":
        return np.asarray(p[0] * np.exp(-4.0 * _LN2 * ((x - p[1]) / p[2]) ** 2) + p[3], dtype=float)
    if model == "Pseudo-Voigt":
        u = (x - p[1]) / p[2]
        lor = 1.0 / (1.0 + 4.0 * u**2)
        gau = np.exp(-4.0 * _LN2 * u**2)
        return np.asarray(p[0] * (p[4] * lor + (1.0 - p[4]) * gau) + p[3], dtype=float)
    if model == "Split Pearson VII":
        return split_pearson_vii(x, p)
    if model == "TCH-pV":
        return tch_pseudo_voigt(x, p)
    # Lorentzian (default)
    return np.asarray(p[0] / (1.0 + 4.0 * ((x - p[1]) / p[2]) ** 2) + p[3], dtype=float)


def _result(reason: str, model: str, window: list[float]) -> dict[str, Any]:
    nan = float("nan")
    return {
        "success": False, "reason": reason, "center": nan, "fwhm": nan, "height": nan,
        "bg": nan, "eta": nan, "area": nan, "params": [], "model": model, "window": window,
        "converged": False, "center_at_bound": False, "area_windowed": False,
    }


# The whole-line Split Pearson VII area diverges as an exponent nears 0.5, where the
# bounded fit's box ends and the optimiser often parks. It is not reported when an
# exponent is that close, or when it is this many times what the window holds.
_HEAVY_TAIL_M = 0.55
_MAX_TAIL_RATIO = 3.0


def _split_pearson_area(p: NDArray[np.float64], x_lo: float, x_hi: float) -> tuple[float, bool]:
    """``(area, windowed)``: the whole-line area, or, when the tails are too heavy
    for it to mean anything, the fitted profile's integral over the fit window."""
    height = float(p[0])
    # Half of each side's symmetric Pearson VII (wL / wR are half-widths).
    whole = 0.5 * sum(
        pearson_vii_area(height, 2.0 * float(p[w]), float(p[m])) for w, m in ((2, 4), (3, 5))
    )
    x = np.linspace(x_lo, x_hi, 500)  # fitSinglePeak.m's window integral
    window = float(np.trapezoid(split_pearson_vii(x, p) - float(p[6]), x))
    if (math.isfinite(whole) and min(float(p[4]), float(p[5])) > _HEAVY_TAIL_M
            and abs(whole) <= _MAX_TAIL_RATIO * abs(window)):
        return whole, False
    return window, True


#: A centre within this fraction of the window width of a window edge counts as
#: "pinned to the bound" (the optimiser wanted to leave the window).
_AT_BOUND_FRAC = 1e-3


def _param_box(
    model: str, x_lo: float, x_hi: float, dx: float, fw0: float, h0: float,
) -> tuple[list[tuple[float | None, float | None]], list[float]]:
    """Per-parameter box and start-simplex step, in each model's parameter order.

    The centre may not leave the window and every width stays positive and no
    wider than the window: an unbounded simplex on a window that also holds a
    neighbour happily walks to the neighbour's maximum and widens to swallow
    the pair. Heights are >= 0 (a peak, not a dip); the background is free.
    The steps are fractions of the peak's own width/height, so the start
    simplex stays inside a window a few widths wide.
    """
    centre = (x_lo, x_hi)
    width = (0.5 * dx, x_hi - x_lo)
    height = (0.0, None)
    free: tuple[float | None, float | None] = (None, None)
    sw, sh = 0.25 * fw0, 0.25 * max(abs(h0), 1e-12)
    if model == "Split Pearson VII":
        shape = (0.5, 50.0)
        return [height, centre, width, width, shape, shape, free], [sh, sw, sw, sw, 0.3, 0.3, sh]
    if model == "TCH-pV":
        return [height, centre, width, width, free], [sh, sw, sw, sw, sh]
    if model == "Pseudo-Voigt":
        return [height, centre, width, free, (0.0, 1.0)], [sh, sw, sw, sh, 0.2]
    return [height, centre, width, free], [sh, sw, sw, sh]


def _bounded_simplex(
    p0: NDArray[np.float64], bounds: list[tuple[float | None, float | None]], steps: list[float],
) -> NDArray[np.float64]:
    """Start simplex: p0 plus one vertex per parameter, stepped inside its box."""
    sim = np.tile(p0, (p0.size + 1, 1))
    for k, (lo, hi) in enumerate(bounds):
        v = p0[k] + steps[k]
        if hi is not None and v > hi:
            v = p0[k] - steps[k]
        if lo is not None and v < lo:
            v = 0.5 * (p0[k] + (hi if hi is not None else p0[k] + steps[k]))
        sim[k + 1, k] = v
    return sim


def fit_single_peak(
    x: ArrayLike,
    y: ArrayLike,
    x_lo: float,
    x_hi: float,
    *,
    seed_center: float,
    seed_fwhm: float = float("nan"),
    model: str = "Lorentzian",
    snip_bg: ArrayLike | None = None,
    bounded: bool = False,
    ka2: Ka2Spec | None = None,
    sloped: bool = False,
) -> dict[str, Any]:
    """Fit one peak in ``[x_lo, x_hi]`` to ``model``. Port of fitSinglePeak.m.

    ``bounded`` (off = the MATLAB-parity simplex, the default here) confines
    the centre to the window and each width to (0, window width], so the fit
    stays attributable to its own window; the result then also reports
    ``center_at_bound`` (the centre sits on a window edge) and ``converged``.

    ``ka2`` (powder XRD) fits the peak as a tied K-alpha1 + K-alpha2 doublet
    (``peak_ka2.doublet_eval``: the copy sits where Bragg's law puts it, at
    ``ka2.ratio`` x the intensity, sharing the width); ``center``/``height``/
    ``area`` are then the K-alpha1 line's and the result carries
    ``doublet: True``.

    ``sloped`` (bounded path only) adds a linear background term: a window that
    holds the tail of a taller neighbour is not flat, and with a constant
    background a weak peak on that tail is fitted as the slope (or vanishes).
    ``bg`` is then the background at the fitted centre.

    ``model`` ∈ ``MODELS``. ``seed_center``/``seed_fwhm`` seed the initial guess
    (``seed_fwhm`` NaN → derived from the window). ``snip_bg`` (optional, aligned
    with ``x``) is subtracted at finite positions before fitting. Returns a dict
    with ``success``/``reason`` and, on success, ``center``/``fwhm``/``height``/
    ``bg``/``eta``/``area``/``params`` (``area_windowed``: a Split Pearson VII whose
    area covers ``[x_lo, x_hi]`` only, its tails being too heavy to integrate).
    ``reason`` ∈ {``too-few-points``,
    ``window-too-narrow``, ``center-drift``, ``fwhm-too-wide``, ``fminsearch-error``}.
    """
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    window = [float(x_lo), float(x_hi)]

    if xv.size < 5:
        return _result("too-few-points", model, window)
    x_span = float(np.max(xv) - np.min(xv))

    y_work = yv.copy()
    if snip_bg is not None:
        bgv = np.asarray(snip_bg, dtype=float).ravel()
        if bgv.size == yv.size:
            ok = np.isfinite(bgv)
            y_work[ok] = yv[ok] - bgv[ok]

    in_win = (xv >= x_lo) & (xv <= x_hi) & np.isfinite(y_work)  # gap rows are not data
    if int(np.sum(in_win)) < 4:
        return _result("window-too-narrow", model, window)
    x_fit = xv[in_win]
    y_fit = y_work[in_win]

    # ── Initial guesses (interp1 'linear' with max(y_fit) as the extrap value) ─
    bg0 = float(np.min(y_fit))
    if x_fit[0] <= x_fit[-1]:
        xi, yi = x_fit, y_fit
    else:  # honour decreasing-x active data
        xi, yi = x_fit[::-1], y_fit[::-1]
    if xi[0] <= seed_center <= xi[-1]:
        h0 = float(np.interp(seed_center, xi, yi)) - bg0
    else:
        h0 = float(np.max(y_fit)) - bg0
    if h0 <= 0:
        h0 = float(np.max(y_fit)) - bg0
    if math.isfinite(seed_fwhm) and seed_fwhm > 0:
        fw0 = float(seed_fwhm)
    else:
        dx = (x_fit[-1] - x_fit[0]) / max(1, x_fit.size - 1)
        fw0 = max((x_hi - x_lo) * 0.3, dx * 2.0)

    is_pv = model == "Pseudo-Voigt"
    is_spvii = model == "Split Pearson VII"
    is_tch = model == "TCH-pV"
    if is_spvii:
        hw0 = fw0 / 2.0
        p0 = np.array([h0, seed_center, hw0, hw0, 1.5, 1.5, bg0], dtype=float)
    elif is_tch:
        fw_seed = fw0 / math.sqrt(2.0)
        p0 = np.array([h0, seed_center, fw_seed, fw_seed, bg0], dtype=float)
    elif is_pv:
        p0 = np.array([h0, seed_center, fw0, bg0, 0.5], dtype=float)
    else:
        p0 = np.array([h0, seed_center, fw0, bg0], dtype=float)

    def single(p: NDArray[np.float64], xx: NDArray[np.float64]) -> NDArray[np.float64]:
        return _model_eval(model, p, xx)

    core: Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]] = single
    if ka2 is not None:
        core = doublet_eval(single, 6 if is_spvii else 4 if is_tch else 3, ka2)
    sloped = sloped and bounded
    x_mid = 0.5 * (x_lo + x_hi)
    n_core = p0.size
    if sloped:
        p0 = np.append(p0, 0.0)

    def evaluate(p: NDArray[np.float64], xx: NDArray[np.float64]) -> NDArray[np.float64]:
        if sloped:
            return np.asarray(core(p[:-1], xx) + p[-1] * (xx - x_mid), dtype=float)
        return core(p, xx)

    def objective(p: NDArray[np.float64]) -> float:
        resid = evaluate(p, x_fit) - y_fit
        return float(np.sum(resid**2))

    bounds = None
    if bounded:
        dx_med = float(np.median(np.abs(np.diff(x_fit)))) if x_fit.size > 1 else 0.0
        bounds, steps = _param_box(model, x_lo, x_hi, dx_med, fw0, h0)
        if sloped:
            bounds.append((None, None))
            steps.append(0.25 * max(abs(h0), 1e-12) / max(x_hi - x_lo, 1e-12))
        lo_arr = np.array([-np.inf if b[0] is None else b[0] for b in bounds])
        hi_arr = np.array([np.inf if b[1] is None else b[1] for b in bounds])
        p0 = np.clip(p0, lo_arr, hi_arr)

    options: dict[str, Any] = {"maxiter": 8000, "maxfev": 8000, "xatol": 1e-10, "fatol": 1e-14}
    if bounded and bounds is not None:
        # MATLAB's 5%-of-value start simplex throws the centre several window
        # widths away; here it is scaled to the window, and the stop rules are
        # relative so "converged" means the simplex really collapsed.
        options["initial_simplex"] = _bounded_simplex(p0, bounds, steps)
        options["xatol"] = 1e-9 * (x_hi - x_lo)
        options["fatol"] = 1e-12 * max(float(np.sum((y_fit - np.mean(y_fit)) ** 2)), 1e-300)

    try:
        res = minimize(objective, p0, method="Nelder-Mead", bounds=bounds, options=options)
        p_fit = np.asarray(res.x, dtype=float)
    except Exception:  # noqa: BLE001 — mirror MATLAB's blanket fminsearch try/catch
        return _result("fminsearch-error", model, window)

    slope_fit = float(p_fit[-1]) if sloped else 0.0
    p_fit = p_fit[:n_core]
    if is_spvii:
        fwhm_fit = abs(float(p_fit[2])) + abs(float(p_fit[3]))
        eta_fit = float("nan")
        bg_fit = float(p_fit[6])
    elif is_tch:
        f_g, f_l = abs(float(p_fit[2])), abs(float(p_fit[3]))
        f5 = (
            f_g**5 + 2.69269 * f_g**4 * f_l + 2.42843 * f_g**3 * f_l**2
            + 4.47163 * f_g**2 * f_l**3 + 0.07842 * f_g * f_l**4 + f_l**5
        )
        fwhm_fit = f5 ** (1.0 / 5.0)
        if fwhm_fit > 0:
            rr = f_l / fwhm_fit
            eta_fit = max(0.0, min(1.0, 1.36603 * rr - 0.47719 * rr**2 + 0.11116 * rr**3))
        else:
            eta_fit = float("nan")
        bg_fit = float(p_fit[4])
    else:
        fwhm_fit = abs(float(p_fit[2]))
        eta_fit = max(0.0, min(1.0, float(p_fit[4]))) if is_pv else float("nan")
        bg_fit = float(p_fit[3])

    if p_fit[1] < x_lo or p_fit[1] > x_hi:
        return _result("center-drift", model, window)
    if not (fwhm_fit > 0 and fwhm_fit < x_span * 0.5):
        return _result("fwhm-too-wide", model, window)
    bg_fit += slope_fit * (float(p_fit[1]) - x_mid)
    if bounded and float(p_fit[0]) <= 1e-3 * float(np.max(y_fit) - np.min(y_fit)):
        # A peak whose height ran to its lower bound is no peak: reporting
        # it as a fit would put a zero-height row in the table.
        return _result("no-peak", model, window)

    height = float(p_fit[0])
    windowed = False
    if model == "Gaussian":
        area = height * fwhm_fit * math.sqrt(math.pi / _LN2) / 2.0
    elif model in ("Pseudo-Voigt", "TCH-pV"):
        area = height * fwhm_fit * (eta_fit * _A_L + (1.0 - eta_fit) * _A_G)
    elif is_spvii:
        # The whole line, as every other model (fitSinglePeak.m integrated the
        # window only, so the area shrank with it); see _split_pearson_area.
        area, windowed = _split_pearson_area(p_fit, x_lo, x_hi)
    else:  # Lorentzian
        area = height * fwhm_fit * math.pi / 2.0

    return {
        "success": True, "reason": "", "center": float(p_fit[1]), "fwhm": fwhm_fit,
        "height": height, "bg": bg_fit, "eta": eta_fit, "area": area,
        "params": [float(v) for v in p_fit], "model": model, "window": window,
        "converged": bool(res.success), "doublet": ka2 is not None, "area_windowed": windowed,
        "center_at_bound": bool(
            bounded and min(p_fit[1] - x_lo, x_hi - p_fit[1]) <= _AT_BOUND_FRAC * (x_hi - x_lo)
        ),
    }


def eval_multi_peak(
    p: ArrayLike, x: ArrayLike, n_peaks: int, *, gaussian: bool = False
) -> NDArray[np.float64]:
    """Sum of ``n_peaks`` Lorentzian (or Gaussian) peaks + linear background.

    Port of evalMultiPeak.m. ``p`` layout: ``[H, x0, fw] * n_peaks`` then
    ``[slope, intercept]``. ``gaussian=True`` selects the Gaussian shape.
    """
    pv = np.asarray(p, dtype=float).ravel()
    xv = np.asarray(x, dtype=float)
    y = pv[-2] * xv + pv[-1]
    for k in range(n_peaks):
        height, x0, fw = pv[k * 3], pv[k * 3 + 1], abs(pv[k * 3 + 2])
        if gaussian:
            y = y + height * np.exp(-4.0 * _LN2 * ((xv - x0) / fw) ** 2)
        else:
            y = y + height / (1.0 + 4.0 * ((xv - x0) / fw) ** 2)
    return np.asarray(y, dtype=float)


def eval_multi_peak_pv(p: ArrayLike, x: ArrayLike, n_peaks: int) -> NDArray[np.float64]:
    """Sum of ``n_peaks`` pseudo-Voigt peaks + linear background.

    Port of evalMultiPeakPV.m. ``p`` layout: ``[H, x0, fw, eta] * n_peaks`` then
    ``[slope, intercept]``; ``eta`` is clamped to [0, 1].
    """
    pv = np.asarray(p, dtype=float).ravel()
    xv = np.asarray(x, dtype=float)
    y = pv[-2] * xv + pv[-1]
    for k in range(n_peaks):
        height, x0, fw = pv[k * 4], pv[k * 4 + 1], abs(pv[k * 4 + 2])
        eta = max(0.0, min(1.0, float(pv[k * 4 + 3])))
        u = (xv - x0) / fw
        lor = height / (1.0 + 4.0 * u**2)
        gau = height * np.exp(-4.0 * _LN2 * u**2)
        y = y + eta * lor + (1.0 - eta) * gau
    return np.asarray(y, dtype=float)


def deduplicate_peaks(peaks: list[dict[str, Any]], min_sep: float) -> list[dict[str, Any]]:
    """Drop peaks within ``min_sep`` of each other, keeping the taller (``auto``
    beats ``manual`` at equal height). Port of deduplicatePeaks.m."""
    n = len(peaks)
    if n <= 1:
        return list(peaks)
    keep = [True] * n
    for i in range(n):
        if not keep[i]:
            continue
        for j in range(i + 1, n):
            if not keep[j]:
                continue
            if abs(float(peaks[i]["center"]) - float(peaks[j]["center"])) < min_sep:
                hi, hj = float(peaks[i]["height"]), float(peaks[j]["height"])
                i_wins = hi > hj or (hi == hj and peaks[i].get("status") == "auto")
                if i_wins:
                    keep[j] = False
                else:
                    keep[i] = False
                    break
    return [pk for pk, k in zip(peaks, keep, strict=True) if k]
