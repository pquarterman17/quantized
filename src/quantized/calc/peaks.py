"""Robust peak detection. Port of utilities.findPeaksRobust.

Pure calc layer (no Signal Toolbox equivalent — hand-rolled to match MATLAB).
Detects local maxima on a background-subtracted residual, then filters by
prominence, background slope, width (FWHM + points above half-max), local SNR,
and a greedy minimum-separation rule. Returns ``(peaks, background)`` where
``peaks`` is a list of dicts (one per peak).
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .ascending_x import ascending_x
from .baseline import estimate_background
from .peak_edge_noise import edge_noise_scale
from .peak_ghosts import drop_gap_ghosts
from .peak_noise import (
    COUNT_FLOOR_REL,
    FLOOR_REL,
    estimate_noise,
    matched_filter_keep,
    noise_floor,
    noise_floor_offset,
    poisson_noise_scale,
    rolling_noise,
)
from .peak_prominence import compute_prominence
from .processing import _matlab_gradient

__all__ = ["find_peaks_robust"]

_EPS = float(np.finfo(float).eps)


def resolve_max_width(max_width: float, x_span: float) -> float:
    """The widest accepted FWHM; ``0`` = automatic: a tenth of the x range (twice the
    SNIP window, beyond which a band is background to it), and never under 10 x units.
    A fixed 10 suits degrees two-theta; infrared and Raman bands are wider in cm^-1."""
    return max_width if max_width > 0 else max(10.0, 0.1 * x_span)


def _width_reason(fw: float, n_above: int, need: int, lo: float, hi: float) -> str:
    """Why a candidate's width failed, naming only what is true of it."""
    parts = []
    if fw > hi:
        parts.append(f"its width {fw:.3g} is wider than the {hi:.3g} allowed")
    elif fw < lo:
        parts.append(f"its width {fw:.3g} is narrower than the {lo:.3g} allowed")
    if n_above < need:
        parts.append(f"only {n_above} samples are above half height, {need} are needed")
    return " and ".join(parts) or f"its width {fw:.3g} is outside {lo:.3g} to {hi:.3g}"


def _matlab_round(x: float) -> int:
    return int(math.copysign(math.floor(abs(x) + 0.5), x))


def _estimate_fwhm(
    x: NDArray[np.float64], residual: NDArray[np.float64], idx: int, n: int,
    base: float = 0.0,
) -> tuple[float, int]:
    """FWHM via half-max crossings (linearly interpolated) + points above half.

    ``base`` is the level the half is measured from (0 = MATLAB's: half of the
    residual). A peak on the flank of a taller one never falls to half of its
    residual before the neighbour's flank rises again, so callers that resolve
    neighbours pass its prominence base: the half-PROMINENCE width.
    """
    half_max = base + (residual[idx] - base) / 2.0

    l_idx = 0
    for j in range(idx - 1, -1, -1):
        if residual[j] <= half_max:
            l_idx = j
            break
    if 0 <= l_idx < idx:
        r1, r2 = residual[l_idx], residual[min(l_idx + 1, n - 1)]
        if abs(r2 - r1) > _EPS:
            frac = (half_max - r1) / (r2 - r1)
            x_left = x[l_idx] + frac * (x[min(l_idx + 1, n - 1)] - x[l_idx])
        else:
            x_left = x[l_idx]
    else:
        x_left = x[max(0, idx - 1)]

    r_idx = n - 1
    for j in range(idx + 1, n):
        if residual[j] <= half_max:
            r_idx = j
            break
    if idx < r_idx <= n - 1:
        r1, r2 = residual[r_idx], residual[max(r_idx - 1, 0)]
        if abs(r2 - r1) > _EPS:
            frac = (half_max - r1) / (r2 - r1)
            x_right = x[r_idx] + frac * (x[max(r_idx - 1, 0)] - x[r_idx])
        else:
            x_right = x[r_idx]
    else:
        x_right = x[min(n - 1, idx + 1)]

    fw = abs(x_right - x_left)
    if fw <= 0:
        fw = abs(x[min(n - 1, idx + 1)] - x[max(0, idx - 1)])
    n_above = int(np.sum(residual[max(0, l_idx) : min(n, r_idx + 1)] >= half_max))
    return fw, n_above


def _is_raw_bump(y: NDArray[np.float64], idx: NDArray[np.intp], width: int) -> NDArray[np.bool_]:
    """Candidates that are a bump of the RAW data, not a bend in a flank.

    On the tail of a very strong peak the residual over a smooth baseline can have a
    maximum although the data fall monotonically (a 0.5 % "peak" on the 41.2 deg
    flank of a 2e6-count film peak). A real peak, however small, is higher than the
    data one peak width to each side, on a ``width``-point average.
    """
    w = max(3, int(width) | 1)
    n = y.size
    ys = np.convolve(np.pad(y, w // 2, mode="edge"), np.ones(w) / w, mode="valid")
    out = np.zeros(idx.size, dtype=bool)
    for k, i in enumerate(idx):
        lo, hi = max(0, int(i) - w), min(n - 1, int(i) + w)
        top = float(np.max(ys[max(0, int(i) - w // 2) : int(i) + w // 2 + 1]))
        out[k] = top >= float(ys[lo]) and top >= float(ys[hi])
    return out


@ascending_x()
def find_peaks_robust(
    x: ArrayLike,
    y: ArrayLike,
    *,
    snr_threshold: float = 5.0,
    min_separation: float = 0.0,
    max_peaks: int = 50,
    max_window_deg: float = 2.0,
    min_width_deg: float = 0.01,
    max_width_deg: float = 10.0,
    min_prominence: float = 0.02,
    sensitivity: str = "medium",
    bg_method: str = "snip",
    bg_poly_degree: int = 4,
    bg_iterative: bool = False,
    strict_prominence: bool = False,
    resolve_neighbours: bool = False,
    noise_model: str = "constant",
    noise_prominence_floor: float | None = None,
    waive_count_snr: float | None = None,
    edge_noise: bool = True,
    dropped: list[dict[str, Any]] | None = None,
) -> tuple[list[dict[str, Any]], NDArray[np.float64]]:
    """Detect peaks robustly. Port of utilities.findPeaksRobust.

    Returns ``(peaks, background)``. Each peak dict carries center/fwhm/height/
    area/xRange/status/bg/model/eta/prominence/localSNR (area/eta are NaN and
    xRange empty — filled later by an explicit fit). ``sensitivity`` (low/medium/
    high) tightens or loosens the SNR and prominence thresholds.

    ``bg_method`` / ``bg_poly_degree`` / ``bg_iterative`` pass straight through
    to :func:`estimate_background` (``snip`` or ``polynomial``, optionally
    peak-masked and refined). The defaults are MATLAB's (SNIP, one pass), so
    the golden path is untouched; the others are a quantized extension.

    ``strict_prominence`` makes ``min_prominence`` a true global floor: a
    candidate must stand out by that fraction of the tallest residual peak.
    The MATLAB-compatible default keeps the historical local-prominence
    escape hatch; XRD callers enable the stricter behaviour because a slowly
    varying diffraction background can otherwise produce dozens of weak,
    locally-prominent false peaks.

    ``resolve_neighbours`` keeps weak peaks beside strong ones. The default
    minimum separation (0.5 % of the x span, ~0.43 deg on a 5-90 deg scan) is
    wider than two resolved reflections 0.3 deg apart, so it is replaced by
    half the median detected FWHM: the resolution limit of THIS pattern
    (maxima that close are one peak with a noisy top; farther apart the
    prominence and matched-filter tests above separate them). And each width
    is measured at half the peak's PROMINENCE rather than half its height
    above the background, so a peak on a neighbour's flank is not as wide as
    the gap to the neighbour. An explicit ``min_separation`` still wins.

    ``noise_model="poisson"`` scales every noise threshold by
    ``poisson_noise_scale`` (counting noise grows as sqrt of the signal), so
    the falling low-angle background and the tops of strong peaks stop
    producing noise "peaks". ``"constant"`` is the MATLAB-compatible default.
    ``"measured"`` is ``"poisson"`` with the noise floored at the scatter measured
    around each sample (``rolling_noise``), for data noisier than counting
    statistics (a saturated peak top).

    ``noise_prominence_floor`` (sigma; XRD callers) caps the relative prominence
    floor at that many local sigma: ``min_prominence`` is a fraction of the
    TALLEST peak, so on a pattern with a 1e6-count substrate peak it hides every
    real reflection under 2 % of it however far above the noise it stands. With
    the cap a candidate needs ``min(relative floor, N sigma)`` of prominence
    (never below the 4 sigma every candidate needs). ``waive_count_snr`` (sigma)
    waives the "at least ``min_width_pts`` samples above half maximum" rule for
    a candidate whose top AND both neighbouring samples are that many local sigma
    up: three adjacent samples that far above the noise are not a noise spike, and
    a sharp peak on a coarse step (a 1.6e5-count line, 1-2 samples above half) has
    no more samples to give. ``None`` for either keeps the MATLAB behaviour.

    ``edge_noise`` (constant noise model, not ``strict_prominence``): a scan end that is
    clearly noisier than the bulk (``peak_edge_noise``: a run of blocks at an END, 3x the
    median block) judges its candidates against its own noise instead of the one global
    sigma, so noise there is not listed as peaks of SNR 44 to 300. Scans without such an
    end, the Poisson models and the XRD searches are unchanged.

    ``dropped`` (an empty list) collects every candidate maximum a filter below
    removed, as ``{"center", "height", "prominence", "snr", "reason"}`` -- the caller decides
    which of them deserve to be shown; nothing is dropped silently.
    """
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    n = yv.size
    if n < 5:
        return [], yv.copy()
    finite = np.isfinite(xv) & np.isfinite(yv)
    if not finite.all():  # one gap row used to blank the background and list no peaks
        options: dict[str, Any] = dict(
            snr_threshold=snr_threshold, min_separation=min_separation, max_peaks=max_peaks,
            max_window_deg=max_window_deg, min_width_deg=min_width_deg,
            max_width_deg=max_width_deg, min_prominence=min_prominence,
            sensitivity=sensitivity, bg_method=bg_method, bg_poly_degree=bg_poly_degree,
            bg_iterative=bg_iterative, strict_prominence=strict_prominence,
            resolve_neighbours=resolve_neighbours, noise_model=noise_model,
            noise_prominence_floor=noise_prominence_floor, waive_count_snr=waive_count_snr,
            edge_noise=edge_noise, dropped=dropped,
        )
        found, part = find_peaks_robust(xv[finite], yv[finite], **options)
        full = np.full(n, np.nan)
        full[finite] = part
        return found, full

    if sensitivity == "high":
        snr_thr, min_prom = min(snr_threshold, 3.0), min(min_prominence, 0.005)
    elif sensitivity == "low":
        snr_thr, min_prom = max(snr_threshold, 8.0), max(min_prominence, 0.05)
    else:
        snr_thr, min_prom = snr_threshold, min_prominence

    x_span = float(xv.max() - xv.min())
    max_width_deg = resolve_max_width(max_width_deg, x_span)
    bg = estimate_background(
        xv, yv, method=bg_method, max_window_deg=max(max_window_deg, x_span * 0.05),
        poly_degree=bg_poly_degree, iterative=bg_iterative,
    )
    floor_rel = COUNT_FLOOR_REL if noise_model in ("poisson", "measured") else FLOOR_REL
    global_noise = estimate_noise(yv, floor_rel)
    # With measurable noise (not on noise-free data such as the MATLAB golden
    # case), heights are measured from the centre of the noise band rather
    # than the lower envelope SNIP follows -- the returned background carries
    # the shift -- and candidates must survive a matched filter (peak_noise).
    noisy = global_noise > noise_floor(yv, floor_rel)
    if noisy:
        bg = bg + noise_floor_offset(yv - bg, global_noise)
    residual = yv - bg
    dx = float(np.median(np.diff(xv))) or x_span / (n - 1)  # 0: mostly repeated x
    min_width_pts = max(4, _matlab_round(min_width_deg / max(dx, _EPS)))
    poisson = noise_model in ("poisson", "measured") and noisy
    scale = poisson_noise_scale(yv, 40 * min_width_pts) if poisson else np.ones(n)
    if poisson and noise_model == "measured":
        # ... and never below the scatter actually MEASURED around each sample
        win = max(61, round(0.25 / max(dx, _EPS)))
        scale = np.maximum(scale, rolling_noise(yv, win) / global_noise)
    use_edge = edge_noise and noisy and noise_model == "constant" and not strict_prominence
    edge = edge_noise_scale(yv) if use_edge else None
    if edge is not None:
        scale = scale * edge
    local_noise = global_noise * scale

    is_max = np.zeros(n, dtype=bool)
    is_max[1:-1] = (residual[1:-1] >= residual[:-2]) & (residual[1:-1] > residual[2:])
    is_max &= residual >= snr_thr * (local_noise if edge is not None else global_noise)
    max_idx = np.flatnonzero(is_max)
    if max_idx.size == 0:
        return [], bg

    def note(idx: NDArray[np.intp], pr: NDArray[np.float64], why: str) -> None:
        # "snr" is the candidate's PROMINENCE over its local noise: a noise maximum
        # on a strong peak's flank is high above the background but not above its
        # neighbourhood, and is not a candidate worth reporting
        if dropped is None:
            return
        for i, q in zip(idx, pr, strict=True):
            dropped.append({
                "center": float(xv[i]), "height": float(residual[i]), "prominence": float(q),
                "snr": float(q) / max(float(local_noise[i]), _EPS), "reason": why,
            })

    prom = compute_prominence(residual, max_idx)
    rel_floor = np.full(max_idx.size, min_prom * float(residual.max()))
    if noise_prominence_floor is not None:
        rel_floor = np.minimum(rel_floor, noise_prominence_floor * local_noise[max_idx])
    abs_prom_thresh = np.maximum(rel_floor, 4 * local_noise[max_idx])
    rel_prom_ratio = prom / np.maximum(residual[max_idx], _EPS)
    keep = prom >= abs_prom_thresh
    if not strict_prominence:
        keep |= (rel_prom_ratio >= 0.15) & (prom >= 4 * local_noise[max_idx])
    note(max_idx[~keep], prom[~keep], "prominence below the floor")
    max_idx, prom = max_idx[keep], prom[keep]
    if max_idx.size == 0:
        return [], bg

    # three rows on one x have no slope in x: space such a trace by the mean step
    xg = xv[0] + dx * np.arange(n) if np.any(xv[2:] == xv[:-2]) else xv
    bg_grad = np.abs(_matlab_gradient(bg, xg))
    nbr_span = np.abs(xg[np.minimum(n - 1, max_idx + 1)] - xg[np.maximum(0, max_idx - 1)])
    slope_span = bg_grad[max_idx] * nbr_span
    keep_slope = slope_span <= residual[max_idx] * 0.3
    note(max_idx[~keep_slope], prom[~keep_slope], "rides the background slope")
    max_idx, prom = max_idx[keep_slope], prom[keep_slope]
    if max_idx.size == 0:
        return [], bg

    wres = np.convolve(np.pad(residual, 1, mode="edge"), np.ones(3) / 3.0, mode="valid")
    pk_fwhm = np.zeros(max_idx.size)
    valid = np.ones(max_idx.size, dtype=bool)
    why = [""] * max_idx.size
    for k in range(max_idx.size):
        base = float(residual[max_idx[k]] - prom[k]) if resolve_neighbours else 0.0
        fw, n_above = _estimate_fwhm(xv, residual, int(max_idx[k]), n, base)
        if resolve_neighbours and n_above < min_width_pts and fw >= 0.5 * min_width_pts * dx:
            # one noise dip at the half level can cut the count of a real, noisy top
            # short; give a candidate whose half-width still spans half the minimum
            # peak width the count on a 3-point average (a single-sample spike does
            # not qualify, and the matched filter below still has to confirm it).
            n_above = _estimate_fwhm(xv, wres, int(max_idx[k]), n, base)[1]
        pk_fwhm[k] = fw
        need_pts = min_width_pts
        i0 = int(max_idx[k])
        if (
            waive_count_snr is not None and (poisson or noise_model == "constant")
            and bool(np.all(residual[i0 - 1 : i0 + 2] >= waive_count_snr * local_noise[i0]))
        ):
            need_pts = 1  # the top and both neighbours are far above the noise: no spike
        if fw < min_width_deg or fw > max_width_deg or n_above < need_pts:
            valid[k] = False
            why[k] = _width_reason(fw, n_above, need_pts, min_width_deg, max_width_deg)
    if resolve_neighbours:
        bump = _is_raw_bump(yv, max_idx, min_width_pts)
        for j in np.flatnonzero(valid & ~bump):
            why[j] = "a bend in a flank, not a bump of the data"
        valid &= bump
    if noisy:
        mf_scale = scale if (poisson or edge is not None) else None
        mf = matched_filter_keep(residual, max_idx, global_noise, min_width_pts, snr_thr, mf_scale)
        for j in np.flatnonzero(valid & ~mf):
            why[j] = "did not stand out of the smoothed noise"
        valid &= mf
    if dropped is not None:
        for j in np.flatnonzero(~valid):
            note(max_idx[j : j + 1], prom[j : j + 1], why[j])
    max_idx, prom, pk_fwhm = max_idx[valid], prom[valid], pk_fwhm[valid]
    if max_idx.size == 0:
        return [], bg

    pk_x = xv[max_idx]
    pk_h = residual[max_idx]
    pk_bg = bg[max_idx]
    pk_snr = pk_h / np.maximum(local_noise[max_idx], _EPS)
    if min_separation > 0:
        min_sep = min_separation
    elif resolve_neighbours:
        min_sep = max(0.5 * float(np.median(pk_fwhm)), 2.0 * dx)
    else:
        min_sep = x_span * 0.005

    # Greedy minimum-separation suppression, strongest peak first.
    order = np.argsort(-pk_h, kind="stable")
    cx, ch, cbg, cfw, cprom, csnr = (
        pk_x[order], pk_h[order], pk_bg[order], pk_fwhm[order], prom[order], pk_snr[order],
    )
    keep2 = np.ones(cx.size, dtype=bool)
    for ii in range(cx.size):
        if not keep2[ii]:
            continue
        for jj in range(ii + 1, cx.size):
            if keep2[jj] and abs(cx[ii] - cx[jj]) < min_sep:
                keep2[jj] = False
                if dropped is not None:
                    dropped.append({
                        "center": float(cx[jj]), "height": float(ch[jj]),
                        "snr": float(csnr[jj]),
                        "reason": f"within {min_sep:.3g} of the stronger peak at {cx[ii]:.3f}",
                    })
    cx, ch, cbg, cfw, cprom, csnr = (
        cx[keep2], ch[keep2], cbg[keep2], cfw[keep2], cprom[keep2], csnr[keep2],
    )
    if cx.size > max_peaks:
        sl = slice(0, max_peaks)
        cx, ch, cbg, cfw, cprom, csnr = cx[sl], ch[sl], cbg[sl], cfw[sl], cprom[sl], csnr[sl]

    reorder = np.argsort(cx, kind="stable")
    cx, ch, cbg, cfw, cprom, csnr = (
        cx[reorder], ch[reorder], cbg[reorder], cfw[reorder], cprom[reorder], csnr[reorder],
    )

    nan = float("nan")
    peaks = [
        {
            "center": float(cx[k]),
            "fwhm": float(cf),
            "height": float(ch[k]),
            "area": nan,
            "xRange": [],
            "status": "auto",
            "bg": float(cbg[k]),
            "model": "",
            "eta": nan,
            "prominence": float(cprom[k]),
            "localSNR": float(csnr[k]),
        }
        for k, cf in enumerate(cfw)
    ]
    peaks = drop_gap_ghosts(xv, peaks, dropped)  # a peak on left-out rows: peak_ghosts.py
    return peaks, bg
