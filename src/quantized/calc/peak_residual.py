"""Weak peaks beside strong ones: search the residual of a fitted cluster.

Pure calc layer. A peak on the flank of a taller one (a 1:10 neighbour 0.2-0.4
deg away, a Kα2-contaminated shoulder) has no valley of its own, so the plain
local-maximum search cannot see it. Here each cluster of detected peaks is fitted
jointly (shared pseudo-Voigt mixing, tied Kα1/Kα2 doublets when the source
lines are known), the fit is subtracted and the RESIDUAL is searched for
significant maxima. A candidate is accepted only if adding a peak there lowers
the weighted chi-square by ``MIN_CHI2_DROP`` and the added peak is a plausible
one (its width within ``WIDTH_BAND`` of the cluster's, standing ``MIN_SNR`` sigma
above the noise, not a duplicate of a fitted peak). Profile misfit of a strong
peak (a few percent of its height) therefore cannot masquerade as a peak: its
residual sits at the strong peak's own centre and is smaller than the
Poisson noise there.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import least_squares

from .peak_ka2 import Ka2Spec, ka2_center

__all__ = ["add_residual_peaks"]

#: Detected peaks closer than this many FWHM (of the wider) form one cluster.
CLUSTER_FWHM = 6.0
#: The cluster's fitting window extends this many FWHM beyond its outer peaks.
WINDOW_FWHM = 4.0
#: A residual maximum must stand this many sigma above the (smoothed) noise.
MIN_SNR = 6.0
#: ... and adding the peak must lower the weighted chi-square by at least this.
MIN_CHI2_DROP = 100.0
#: The added peak's fitted width must lie within this factor of the cluster's.
WIDTH_BAND = (0.5, 2.5)
#: An added peak must be at least this many (mean) FWHM from every fitted peak.
#: Closer than that it is not a neighbour but the wing of the peak's own
#: profile, which a symmetric pseudo-Voigt cannot follow (real tops are narrow
#: core + broad base, and asymmetric at low angle). Measured over the sweep this
#: moves exactly one candidate: quartz 45.688 beside (201) at 45.765, 0.8 FWHM
#: away, 14 % of its height, with no valley between them.
MIN_SEPARATION_FWHM = 1.0
#: ... except down to this separation when the data themselves show a valley
#: between the two (smoothed data dipping ``VALLEY_SIGMA`` sigma below both tops):
#: two peaks that close and still resolved are two peaks, not a wing.
VALLEY_SEPARATION_FWHM = 0.75
VALLEY_SIGMA = 3.0
#: An added peak must be at least this fraction of the cluster's tallest fitted peak: the
#: residual of a very strong peak (2e6 counts) carries profile misfit of a few tenths of
#: a percent that is statistically "significant" yet is the peak's own wing, not a peak.
#: 5 %: the weak neighbours this search exists for are 1:10 (10 %, a chi-square drop of
#: 350-1500); a 4.7 % one 1.3 FWHM from La2NiO4_1's 32.8 deg peak drops it by only 119, the size of
#: the asymmetry a symmetric profile leaves, so it stays unlisted.
MIN_REL_HEIGHT = 0.05
#: A cluster whose narrowest peak spans fewer scan steps than this is not searched: with
#: under two samples per FWHM the profile is not resolved, and the "residual" of a fitted
#: peak is the sampling of its own top, not a neighbour (a 0.014 deg line at 0.02 deg steps
#: grew a phantom 8 % peak 0.12 deg away once the K-alpha2 copy was in the model).
MIN_STEPS_PER_FWHM = 2.0
#: At most this many peaks are added to one cluster.
MAX_ADDED = 3
_ETA0 = 0.6


def _pv(x: NDArray[np.float64], c: float, fw: float, eta: float) -> NDArray[np.float64]:
    u = (x - c) / fw
    gauss = np.exp(-4.0 * math.log(2.0) * u * u)
    return np.asarray(eta / (1.0 + 4.0 * u * u) + (1.0 - eta) * gauss)


def _model(
    th: NDArray[np.float64], x: NDArray[np.float64], k: int, spec: Ka2Spec | None, x0: float
) -> NDArray[np.float64]:
    eta = th[0]
    y = th[1] + th[2] * (x - x0)
    for i in range(k):
        h, c, fw = th[3 + 3 * i : 6 + 3 * i]
        y = y + h * _pv(x, c, fw, eta)
        if spec is not None:
            c2 = ka2_center(float(c), spec)
            if math.isfinite(c2):
                y = y + spec.ratio * h * _pv(x, c2, fw, eta)
    return np.asarray(y)


def _fit(
    x: NDArray[np.float64], r: NDArray[np.float64], sig: NDArray[np.float64],
    seeds: list[tuple[float, float, float]], spec: Ka2Spec | None,
) -> tuple[NDArray[np.float64], float] | None:
    """Joint fit of ``seeds`` (h, c, fw); returns (theta, weighted chi-square)."""
    x0 = float(x.mean())
    k = len(seeds)
    th0 = [_ETA0, 0.0, 0.0]
    lo = [0.0, -np.inf, -np.inf]
    hi = [1.0, np.inf, np.inf]
    rmax = float(np.max(r)) if r.size else 1.0
    for h, c, fw in seeds:
        th0 += [max(h, 1e-6), c, fw]
        lo += [0.0, c - 0.6 * fw, 0.4 * fw]
        hi += [max(3.0 * rmax, 1e-6), c + 0.6 * fw, 3.0 * fw]
    th0a = np.clip(np.array(th0), np.array(lo) + 1e-12, np.array(hi) - 1e-12)

    def resid(th: NDArray[np.float64]) -> NDArray[np.float64]:
        return np.asarray((_model(th, x, k, spec, x0) - r) / sig)

    try:
        sol = least_squares(resid, th0a, bounds=(lo, hi), method="trf", max_nfev=200)
    except (ValueError, FloatingPointError):
        return None
    return np.asarray(sol.x), float(np.sum(sol.fun**2))


def _clusters(peaks: list[dict[str, Any]]) -> list[list[int]]:
    order = sorted(range(len(peaks)), key=lambda i: peaks[i]["center"])
    groups: list[list[int]] = []
    for i in order:
        if groups:
            j = groups[-1][-1]
            gap = peaks[i]["center"] - peaks[j]["center"]
            if gap < CLUSTER_FWHM * max(peaks[i]["fwhm"], peaks[j]["fwhm"]):
                groups[-1].append(i)
                continue
        groups.append([i])
    return groups


def _apart(a: dict[str, Any], b: dict[str, Any]) -> bool:
    gap = abs(a["center"] - b["center"])
    return bool(gap >= VALLEY_SEPARATION_FWHM * 0.5 * (a["fwhm"] + b["fwhm"]))


def _separated(
    x: NDArray[np.float64], smooth_data: NDArray[np.float64], noise: float,
    c_new: float, fw_new: float, others: list[tuple[float, float]],
) -> bool:
    """Is the added peak far enough from each fitted peak to be a peak of its own?

    At least ``MIN_SEPARATION_FWHM`` mean FWHM, or ``VALLEY_SEPARATION_FWHM`` with
    a valley in the smoothed data between the pair."""
    for c, fw in others:
        gap = abs(c_new - c)
        mean_fw = 0.5 * (fw_new + fw)
        if gap >= MIN_SEPARATION_FWHM * mean_fw:
            continue
        if gap < VALLEY_SEPARATION_FWHM * mean_fw:
            return False
        lo, hi = sorted((c_new, c))
        between = smooth_data[(x >= lo) & (x <= hi)]
        tops = min(float(np.interp(c_new, x, smooth_data)), float(np.interp(c, x, smooth_data)))
        if between.size == 0 or float(between.min()) > tops - VALLEY_SIGMA * noise:
            return False
    return True


def add_residual_peaks(
    x: NDArray[np.float64], y: NDArray[np.float64], bg: NDArray[np.float64],
    peaks: list[dict[str, Any]], *, spec: Ka2Spec | None, sigma: NDArray[np.float64],
    smooth_pts: int,
    veto: Callable[[dict[str, Any], list[dict[str, Any]]], dict[str, Any] | None] | None = None,
    rejected: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Return ``peaks`` plus the weak ones the residual search finds.

    ``sigma`` is the per-sample noise sigma (global sigma x the count-noise
    scale of the SIGNAL, not the background). Members of a cluster that gained
    a peak take their centre/FWHM/height from the joint fit; the others are
    returned untouched. The result is sorted by centre.

    ``veto(candidate, listed)`` is asked about each peak the search would add: an entry
    returned is the candidate's rejection (appended to ``rejected``) and the peak is not
    listed. A satellite of a strong parent has no valley of its own either, so it is found
    here as readily as a weak phase; the veto is the same physics the first-pass screen uses.
    """
    out = [dict(p) for p in peaks]
    if not peaks or x.size < 20:
        return out
    step = float(np.median(np.abs(np.diff(x))))
    r_all = y - bg
    w = max(3, int(smooth_pts) | 1)
    added_total: list[dict[str, Any]] = []
    for grp in _clusters(peaks):
        fws = [peaks[i]["fwhm"] for i in grp]
        fw_med = float(np.median(fws))
        fw_max = max(fws)
        if min(fws) < MIN_STEPS_PER_FWHM * step:
            continue
        lo_x = min(peaks[i]["center"] for i in grp) - WINDOW_FWHM * fw_max
        hi_x = max(peaks[i]["center"] for i in grp) + WINDOW_FWHM * fw_max
        if spec is not None:
            hi_x += ka2_center(hi_x, spec) - hi_x
        sel = (x >= lo_x) & (x <= hi_x)
        if int(sel.sum()) < 12:
            continue
        xs, rs, ss = x[sel], r_all[sel], sigma[sel]
        seeds = [(float(peaks[i]["height"]), float(peaks[i]["center"]), float(peaks[i]["fwhm"]))
                 for i in grp]
        base = _fit(xs, rs, ss, seeds, spec)
        if base is None:
            continue
        th, chi2 = base
        data_smooth = np.convolve(np.pad(rs, w // 2, mode="edge"), np.ones(w) / w, mode="valid")
        new = 0
        for _ in range(MAX_ADDED):
            k = len(seeds)
            res = rs - _model(th, xs, k, spec, float(xs.mean()))
            smooth = np.convolve(np.pad(res, w // 2, mode="edge"), np.ones(w) / w, mode="valid")
            sm_sigma = ss / math.sqrt(w)
            score = smooth / sm_sigma
            # the best-scoring MAXIMUM of the smoothed residual: beside a strong peak the
            # noise sigma falls with distance, so the raw argmax of the score can sit on
            # the slope of the very shoulder it should have found the top of
            tops = np.flatnonzero((smooth[1:-1] >= smooth[:-2]) & (smooth[1:-1] >= smooth[2:])) + 1
            tops = tops[score[tops] >= MIN_SNR]
            if tops.size == 0:
                break
            idx = int(tops[np.argmax(score[tops])])
            c_new = float(xs[idx])
            fits = [(float(th[4 + 3 * i]), float(th[5 + 3 * i])) for i in range(k)]
            if any(abs(c_new - c) < VALLEY_SEPARATION_FWHM * 0.5 * (fw + fw_med) for c, fw in fits):
                break
            trial = _fit(xs, rs, ss, [*[(float(th[3 + 3 * i]), float(th[4 + 3 * i]),
                                         float(th[5 + 3 * i])) for i in range(k)],
                                      (float(smooth[idx]), c_new, fw_med)], spec)
            if trial is None:
                break
            th2, chi2b = trial
            h_new, c_fit, fw_fit = (float(v) for v in th2[3 + 3 * k : 6 + 3 * k])
            sig_here = float(np.interp(c_fit, xs, ss))
            ok = (
                chi2 - chi2b >= MIN_CHI2_DROP
                and WIDTH_BAND[0] * fw_med <= fw_fit <= WIDTH_BAND[1] * fw_med
                and h_new >= MIN_SNR * sig_here / math.sqrt(w)
                and h_new >= MIN_REL_HEIGHT * max(float(th2[3 + 3 * i]) for i in range(k))
                and _separated(
                    xs, data_smooth, float(np.median(sm_sigma)), c_fit, fw_fit,
                    [(float(th2[4 + 3 * i]), float(th2[5 + 3 * i])) for i in range(k)],
                )
            )
            if not ok:
                break
            th, chi2 = th2, chi2b
            seeds.append((h_new, c_fit, fw_fit))
            new += 1
            added_total.append({
                "center": c_fit, "fwhm": fw_fit, "height": h_new, "area": float("nan"),
                "xRange": [], "status": "auto", "bg": float(np.interp(c_fit, x, bg)),
                "model": "", "eta": float("nan"), "prominence": h_new,
                "localSNR": h_new / max(sig_here, 1e-12),
            })
        if new:
            for n_i, i in enumerate(grp):
                out[i]["center"] = float(th[4 + 3 * n_i])
                out[i]["fwhm"] = float(th[5 + 3 * n_i])
                out[i]["height"] = float(th[3 + 3 * n_i])
    for a in added_total:  # overlapping cluster windows can find one peak twice
        if not all(_apart(a, o) for o in out):
            continue
        gone = veto(a, out) if veto is not None else None
        if gone is None:
            out.append(a)
        elif rejected is not None:
            rejected.append(gone)
    out.sort(key=lambda p: p["center"])
    return out
