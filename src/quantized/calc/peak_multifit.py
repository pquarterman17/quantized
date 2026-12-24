"""Simultaneous multi-peak + polynomial-background fit. Port of the
``+bosonPlotter/peakAnalysis`` global fit (``onFitSimultaneous`` +
``buildCompositeModel``/``compositeEval`` + ``computeArea``) and the exposed
``+bosonPlotter/buildLinkedPacker``.

Pure calc layer. Fits N peaks and a degree-``bg_degree`` polynomial background in
one optimisation, optionally sharing FWHM (and η) across peaks and/or penalising
center drift. The composite model approximates Split-Pearson-VII as a symmetric
Pearson VII (m=1.5) and TCH-pV as an η=0.5 pseudo-Voigt — matching the MATLAB
global fit (the per-peak fit in ``peak_fit`` uses the full forms).
"""

from __future__ import annotations

import math
import time
from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.optimize import minimize

from quantized.calc.peak_ka2 import Ka2Spec, ka2_center
from quantized.calc.peak_multifit_polish import (
    DEADLINE_S,
    SKIP_NOISE_RATIO,
    Polish,
    bound_hits,
    free_bounds,
    linear_map,
    peak_sigmas,
    polish_fit,
)
from quantized.calc.peak_multifit_vp import rebase_polynomial, vp_fit
from quantized.calc.peak_noise import estimate_noise, noise_floor
from quantized.calc.peakshapes import pearson_vii_area, pseudo_voigt_area
from quantized.heavy_import import heavy_imports

__all__ = ["build_linked_packer", "compute_peak_area", "fit_multi_peak"]

_LN2 = math.log(2.0)
_EPS = float(np.finfo(float).eps)

ExpandFn = Callable[[NDArray[np.float64]], NDArray[np.float64]]
# Share of a polished fit's budget the Nelder-Mead seed pass may use; the
# bounded least-squares polish gets the rest.
_SIMPLEX_SHARE = 0.4


class _OutOfTime(Exception):
    """Raised inside the simplex objective once its slice of the budget is gone."""


def _composite_eval(
    p: NDArray[np.float64], x: NDArray[np.float64], n_peaks: int, n_per_peak: int,
    n_bg: int, model: str, ka2: Ka2Spec | None = None, frame: tuple[float, float] = (0.0, 1.0),
) -> NDArray[np.float64]:
    """Sum of ``n_peaks`` peaks + a polynomial background. Port of compositeEval.

    ``ka2`` adds each peak's tied K-alpha2 copy (``peak_ka2``: Bragg-law
    position, ``ka2.ratio`` x the height, same width and shape). The background
    coefficients are in ``(x - frame[0]) / frame[1]``."""
    bg_coeffs = p[len(p) - n_bg :]  # [c0, c1, ..., cn]
    y = np.polyval(bg_coeffs[::-1], (x - frame[0]) / frame[1])
    for k in range(n_peaks):
        base = k * n_per_peak
        height, x0 = p[base], p[base + 1]
        fw = p[base + 2] if p[base + 2] != 0 else _EPS
        eta = max(0.0, min(1.0, float(p[base + 3]))) if model == "Pseudo-Voigt" else 0.5
        y = y + _shape(model, x, height, x0, fw, eta)
        if ka2 is not None:
            c2 = ka2_center(float(x0), ka2)
            if math.isfinite(c2):
                y = y + _shape(model, x, ka2.ratio * height, c2, fw, eta)
    return np.asarray(y, dtype=float)


def _shape(
    model: str, x: NDArray[np.float64], height: float, x0: float, fw: float, eta: float
) -> NDArray[np.float64]:
    """One peak of ``model`` (Split Pearson VII = symmetric Pearson VII m=1.5,
    TCH-pV = eta 0.5 pseudo-Voigt, as in MATLAB's compositeEval)."""
    u = (x - x0) / fw
    if model == "Gaussian":
        return np.asarray(height * np.exp(-4.0 * _LN2 * u**2))
    if model == "Pseudo-Voigt" or model == "TCH-pV":
        return np.asarray(eta * (height / (1.0 + 4.0 * u**2))
                          + (1.0 - eta) * (height * np.exp(-4.0 * _LN2 * u**2)))
    if model == "Split Pearson VII":
        m = 1.5
        return np.asarray(height * (1.0 + 4.0 * (2.0 ** (1.0 / m) - 1.0) * u**2) ** (-m))
    return np.asarray(height / (1.0 + 4.0 * u**2))


def compute_peak_area(model: str, height: float, fwhm: float, eta: float) -> float:
    """Integral of the profile :func:`_shape` fits (all areas are linear in height
    and FWHM). Diverges from MATLAB's computeArea, which gave Split Pearson VII
    and TCH-pV the Lorentzian area, ~20 % more than their curves enclose."""
    if model == "Gaussian":
        return pseudo_voigt_area(height, fwhm, 0.0)
    if model == "Pseudo-Voigt":
        return pseudo_voigt_area(height, fwhm, 0.5 if math.isnan(eta) else eta)
    if model == "Split Pearson VII":
        return pearson_vii_area(height, fwhm, 1.5)
    if model == "TCH-pV":
        return pseudo_voigt_area(height, fwhm, 0.5)
    return pseudo_voigt_area(height, fwhm, 1.0)


def _build_composite_model(
    x: NDArray[np.float64], y: NDArray[np.float64], peaks: list[dict[str, Any]],
    model: str, bg_degree: int, *, faithful: bool = True,
) -> tuple[NDArray[np.float64], int, list[int], NDArray[np.float64]]:
    """Initial super-parameter vector + layout. Port of buildCompositeModel.

    ``faithful`` keeps MATLAB's floors (height >= 1 % of max(y), FWHM >= 0.5 % of
    the span). A polished fit starts from the DETECTED height and width instead:
    the height floor lifted a 77-count peak on a 1e7-count scan a thousandfold
    and the fit then spent its time undoing it (floors only against zero)."""
    n_peaks = len(peaks)
    x_span = float(np.max(x) - np.min(x))
    is_pv = model == "Pseudo-Voigt"
    n_per_peak = 4 if is_pv else 3
    n_bg = bg_degree + 1
    p0 = np.zeros(n_peaks * n_per_peak + n_bg)
    center_indices: list[int] = []
    seed_centers = np.zeros(n_peaks)
    y_max = float(np.max(y))
    h_floor = y_max * 0.01 if faithful else y_max * 1e-9
    steps = np.abs(np.diff(x))
    w_floor = x_span * 0.005 if faithful else (
        0.5 * float(np.median(steps[steps > 0])) if np.any(steps > 0) else x_span * 1e-4)
    for k in range(n_peaks):
        pk = peaks[k]
        base = k * n_per_peak
        p0[base] = max(float(pk["height"]), h_floor)
        p0[base + 1] = float(pk["center"])
        p0[base + 2] = max(float(pk["fwhm"]), w_floor)
        if is_pv:
            eta0 = 0.5
            pk_eta = pk.get("eta")
            if pk_eta is not None and not (isinstance(pk_eta, float) and math.isnan(pk_eta)):
                eta0 = float(pk_eta)
            p0[base + 3] = eta0
        center_indices.append(base + 1)
        seed_centers[k] = float(pk["center"])
    p0[len(p0) - n_bg] = float(np.min(y))  # c0 (intercept); c1.. default 0
    return p0, n_per_peak, center_indices, seed_centers


def build_linked_packer(
    p0: ArrayLike, n_peaks: int, n_per_peak: int, link_mode: str, center_indices: Sequence[int]
) -> tuple[NDArray[np.float64], ExpandFn, list[int]]:
    """Reduce/expand machinery for shared peak parameters. Port of buildLinkedPacker.

    Modes: ``None`` (identity), ``Shared FWHM`` (peak 0's FWHM is the master),
    ``Shared FWHM + eta`` (FWHM and, for pseudo-Voigt, η are masters). Returns
    ``(p_free0, expand_fn, free_center_idx)``; indices are 0-based.
    """
    p0a = np.asarray(p0, dtype=float)
    m = p0a.size
    if link_mode == "None" or n_peaks < 2:
        return p0a.copy(), (lambda p: p), list(center_indices)

    link_eta = link_mode == "Shared FWHM + eta" and n_per_peak == 4
    drop: set[int] = set()
    for k in range(1, n_peaks):
        base = k * n_per_peak
        drop.add(base + 2)  # slave FWHM
        if link_eta:
            drop.add(base + 3)  # slave eta
    keep_idx = [i for i in range(m) if i not in drop]
    p_free0 = p0a[keep_idx]

    master_fwhm_free = keep_idx.index(2)  # peak 0 FWHM (0-based)
    master_eta_free = keep_idx.index(3) if (link_eta and 3 in keep_idx) else -1

    src_map = [0] * m
    for pos, i in enumerate(keep_idx):
        src_map[i] = pos + 1  # 1-based positive
    for k in range(1, n_peaks):
        base = k * n_per_peak
        src_map[base + 2] = -1  # slave FWHM
        if link_eta:
            src_map[base + 3] = -2  # slave eta

    def expand(p_free: NDArray[np.float64]) -> NDArray[np.float64]:
        p_full = np.zeros(m)
        for i in range(m):
            s = src_map[i]
            if s > 0:
                p_full[i] = p_free[s - 1]
            elif s == -1:
                p_full[i] = p_free[master_fwhm_free]
            elif s == -2:
                p_full[i] = p_free[master_eta_free]
        return p_full

    free_center_idx = [keep_idx.index(ci) for ci in center_indices]
    return p_free0, expand, free_center_idx


def fit_multi_peak(
    x: ArrayLike,
    y: ArrayLike,
    peaks: list[dict[str, Any]],
    *,
    model: str = "Lorentzian",
    bg_degree: int = 1,
    constrain: bool = False,
    link_mode: str = "None",
    max_fev: int | None = None,
    polish: bool = False,
    deadline_s: float | None = DEADLINE_S,
    ka2: Ka2Spec | None = None,
    sigma: ArrayLike | None = None,
    bg_auto: bool = False,
) -> dict[str, Any]:
    """Fit ``peaks`` + a polynomial background simultaneously. Port of
    ``peakAnalysis.onFitSimultaneous``.

    ``model`` ∈ {Lorentzian, Gaussian, Pseudo-Voigt, Split Pearson VII, TCH-pV}.
    ``bg_degree`` is the background polynomial degree. ``constrain=True`` adds a
    soft center-drift penalty; ``link_mode`` shares FWHM/η across peaks. Returns a
    dict with fitted ``peaks`` (center/fwhm/height/bg/eta/area/status), ``bgCoeffs``,
    ``R2``, ``rmse``, ``params``, ``nPeaks``, ``model``.

    Faithful-port note: MATLAB's ``onFitSimultaneous`` sets ``MaxIter`` to 30000
    but leaves ``MaxFunEvals`` at fminsearch's default ``200·nFree`` — so the GUI
    fit is *function-evaluation-limited*, often stopping before full convergence.
    We replicate that budget by default (``max_fev=None`` → ``200·nFree``) so the
    Python result matches the MATLAB GUI bit-for-bit (scipy and MATLAB share the
    Lagarias simplex). Pass an explicit ``max_fev`` to let the fit converge further
    (diverges from MATLAB parity — use only when you want the best fit, not parity).

    ``polish=True`` (the ``/api/peaks/fit-multi`` default; UX audit 9 lane B)
    follows the simplex with a bounded least-squares polish and returns 1σ
    errors — ``centerErr``/``fwhmErr``/``heightErr``/``areaErr``/``etaErr`` per
    peak (None where no honest σ exists) — plus ``noiseSigma`` (the peak
    detector's white-noise estimate of ``y``), ``converged``, ``fitMessage``
    and ``polishStart``. See :mod:`quantized.calc.peak_multifit_polish` for
    why and how it diverges from MATLAB. ``polish=False`` (the default here) is
    the golden-parity path, unchanged; it reports ``converged`` as the
    simplex's own flag (False when the eval budget ran out) and no errors.

    ``deadline_s`` (polish only; the parity path is never time-limited) is ONE
    wall-clock budget for the whole call: the simplex may use 40 % of it, the
    polish starts the rest. On running out, the best point so far is returned
    with ``converged: False`` and no errors. Non-finite (x, y) points are
    dropped before fitting.

    ``ka2`` fits every peak as a tied K-alpha1 + K-alpha2 doublet (powder
    XRD); each reported centre, height and area is then the K-alpha1 line's.

    ``polish=True`` also keeps every peak in its own window (``peak_windows``,
    the rule "Fit each" uses): centre inside it, width at most the window's
    width, height >= 0, and starts from the detected heights and widths. Each
    fitted peak reports ``atBound``: the names of the parameters that ended on
    such a bound ("centre", "width", "height"), so a collapsed peak is named.

    ``bg_auto`` (polish only): ``bg_degree`` is not used; the degree is chosen from the data
    (``peak_multifit_bg``) and reported as ``bgDegree``. Each polished fit starts from the
    variable-projection optimum (``peak_multifit_vp``), so a fit that cannot converge says so in
    ``fitMessage`` rather than reporting its last point with uncertainties.

    ``sigma`` (one 1-sigma per point, aligned with ``x``) weights the fit by
    1/sigma (simplex objective, polish and the sandwich errors alike); the
    result then carries ``chi2Red``, the reduced chi-squared. Without it the fit
    is unweighted, as before.
    """
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    if xv.size != yv.size:
        raise ValueError("x and y must have the same length")
    sv: NDArray[np.float64] | None = None
    if sigma is not None:
        sv = np.asarray(sigma, dtype=float).ravel()
        if sv.size != xv.size:
            raise ValueError("sigma must have the same length as x")
        if not (np.all(sv[np.isfinite(sv)] > 0)):
            raise ValueError("sigma must be positive")
    keep = np.isfinite(xv) & np.isfinite(yv) & (np.isfinite(sv) if sv is not None else True)
    if not np.all(keep):
        xv, yv = xv[keep], yv[keep]
        sv = None if sv is None else sv[keep]
    if xv.size < 2:
        raise ValueError("need at least two finite (x, y) points to fit")
    t_start = time.monotonic()
    n_peaks = len(peaks)
    if n_peaks < 1:
        raise ValueError("need at least one peak to fit")
    x_span = float(np.max(xv) - np.min(xv))
    is_pv = model == "Pseudo-Voigt"
    wt = None if sv is None else 1.0 / sv
    if polish and bg_auto:  # degree from the data (peak_multifit_bg); a typed one is kept
        with heavy_imports("quantized.calc.peak_multifit_bg"):
            from quantized.calc.peak_multifit_bg import auto_degree

        bg_degree = auto_degree(
            xv, yv, wt, peaks, model=model, link_mode=link_mode, constrain=constrain, ka2=ka2,
            deadline_s=None if deadline_s is None else 0.4 * deadline_s,
        )
    n_bg = bg_degree + 1
    # The polished fit solves the background in centred, scaled x: in raw x (2-theta, cm^-1)
    # its columns are nearly collinear, so errors depended on the x origin and a high degree
    # diverged. The parity path keeps MATLAB's raw x.
    frame = (0.0, 1.0)
    if polish:
        frame = (0.5 * float(xv.min() + xv.max()), 0.5 * x_span or 1.0)

    p0, n_per_peak, center_indices, seed_centers = _build_composite_model(
        xv, yv, peaks, model, bg_degree, faithful=not polish
    )
    p_free0, expand, free_center_idx = build_linked_packer(
        p0, n_peaks, n_per_peak, link_mode, center_indices
    )

    def model_eval(pf: NDArray[np.float64]) -> NDArray[np.float64]:
        return _composite_eval(expand(pf), xv, n_peaks, n_per_peak, n_bg, model, ka2, frame)

    center_bnd: NDArray[np.float64] | None = None
    if constrain and n_peaks > 1:
        center_bnd = np.array(
            [max(3.0 * abs(p0[k * n_per_peak + 2]), x_span * 0.02) for k in range(n_peaks)]
        )
        penalty_wt = float(np.sum(((yv - np.mean(yv)) * (1.0 if wt is None else wt)) ** 2)) * 10.0
        fci = np.asarray(free_center_idx, dtype=int)

        def objective(pf: NDArray[np.float64]) -> float:
            resid = model_eval(pf) - yv
            if wt is not None:
                resid = resid * wt
            pen = np.sum(np.maximum(0.0, ((pf[fci] - seed_centers) / center_bnd) ** 2 - 1.0))
            return float(np.sum(resid**2) + penalty_wt * pen)
    else:
        def objective(pf: NDArray[np.float64]) -> float:
            resid = model_eval(pf) - yv
            if wt is not None:
                resid = resid * wt
            return float(np.sum(resid**2))

    n_free_full = int(np.asarray(p_free0).size)
    fev = 200 * n_free_full if max_fev is None else max_fev
    t_end = t_start + deadline_s if (polish and deadline_s is not None) else None
    sigmas: list[dict[str, float | None]] | None = None
    hits: list[list[str]] | None = None
    if polish:
        # The detected seed is polished first; the Nelder-Mead start (a 40 % share of what is
        # left) is only computed when that start is not already as good as the noise allows.
        def simplex_start() -> NDArray[np.float64]:
            return _simplex(objective, p_free0, fev, t_end, deadline_s)[0]

        p_fit, sigmas, extra = _polish(
            model_eval, xv, yv, [("seed", np.asarray(p_free0, dtype=float)),
                                 ("simplex", simplex_start)],
            expand, n_peaks, n_per_peak, seed_centers, center_bnd, model, t_end,
            seed_fwhm=np.array([float(pk["fwhm"]) for pk in peaks]), wt=wt,
            seed_height=np.array([float(pk["height"]) for pk in peaks]), vp=(model, ka2),
            frame=frame,
        )
        hits = extra.pop("boundHits")
    else:
        x_simplex, ok, msg = _simplex(objective, p_free0, fev, None, None)
        p_fit = expand(x_simplex)
        extra = {"solver": "nelder-mead", "converged": ok, "fitMessage": msg}
    y_fit = _composite_eval(p_fit, xv, n_peaks, n_per_peak, n_bg, model, ka2, frame)
    bg_frame = np.array(p_fit[len(p_fit) - n_bg :], dtype=float)
    bg_coeffs = rebase_polynomial(bg_frame, frame)  # raw x: cannot be evaluated far from x = 0
    p_fit = np.concatenate([p_fit[: len(p_fit) - n_bg], bg_coeffs])
    fitted: list[dict[str, Any]] = []
    for k in range(n_peaks):
        base = k * n_per_peak
        height = float(p_fit[base])
        x0 = float(p_fit[base + 1])
        fw = abs(float(p_fit[base + 2]))
        eta = max(0.0, min(1.0, float(p_fit[base + 3]))) if is_pv else float("nan")
        fitted.append({
            "center": x0,
            "fwhm": fw,
            "height": height,
            "bg": float(np.polyval(bg_frame[::-1], (x0 - frame[0]) / frame[1])),
            "eta": eta,
            "area": compute_peak_area(model, height, fw, eta),
            "status": "fitted(global)",
            "model": model,
            **({} if sigmas is None else sigmas[k]),
            **({} if hits is None else {"atBound": hits[k]}),
        })

    ss_res = float(np.sum((yv - y_fit) ** 2))
    ss_tot = float(np.sum((yv - np.mean(yv)) ** 2))
    return {
        "peaks": fitted,
        "bgCoeffs": [float(c) for c in bg_coeffs],
        **({} if not polish else {  # evaluate these: sum c[i] * ((x - xCenter) / xScale)**i
            "xCenter": frame[0], "xScale": frame[1], "bgCoeffsScaled": bg_frame.tolist()}),
        "R2": 1.0 - ss_res / max(ss_tot, _EPS),
        "rmse": math.sqrt(ss_res / xv.size),
        "params": [float(v) for v in p_fit],
        "nPeaks": n_peaks,
        "model": model,
        "bgDegree": bg_degree,
        "bgAuto": bool(polish and bg_auto),
        **({} if sv is None else {
            "chi2Red": float(np.sum(((yv - y_fit) / sv) ** 2)) / max(xv.size - n_free_full, 1)}),
        **extra,
    }


def _simplex(
    objective: Callable[[NDArray[np.float64]], float], p0: NDArray[np.float64], fev: int,
    t_end: float | None, deadline_s: float | None,
) -> tuple[NDArray[np.float64], bool, str]:
    """Nelder-Mead from ``p0``. With ``t_end`` it may use ``_SIMPLEX_SHARE`` of the time
    left and returns its best point so far when that runs out (``ok`` False)."""
    simplex_end = None if t_end is None else time.monotonic() + _SIMPLEX_SHARE * (
        t_end - time.monotonic())
    best: list[Any] = [np.asarray(p0, dtype=float), math.inf]
    if simplex_end is None:
        obj = objective
    else:
        def obj(pf: NDArray[np.float64]) -> float:
            if time.monotonic() > simplex_end:
                raise _OutOfTime
            f = objective(pf)
            if f < best[1]:
                best[0], best[1] = np.array(pf, dtype=float), f
            return f
    try:
        res = minimize(
            obj, p0, method="Nelder-Mead",
            options={"maxiter": 30000, "maxfev": fev, "xatol": 1e-10, "fatol": 1e-14},
        )
        return np.asarray(res.x, dtype=float), bool(res.success), str(res.message)
    except _OutOfTime:
        return (np.asarray(best[0], dtype=float), False,
                f"simplex stopped at its share of the {deadline_s:g} s time limit")


def _polish(
    model_eval: ExpandFn, xv: NDArray[np.float64], yv: NDArray[np.float64],
    starts: list[tuple[str, Any]], expand: ExpandFn, n_peaks: int,
    n_per_peak: int, seed_centers: NDArray[np.float64],
    center_bnd: NDArray[np.float64] | None, model: str, t_end: float | None = None,
    *, seed_fwhm: NDArray[np.float64] | None = None, wt: NDArray[np.float64] | None = None,
    seed_height: NDArray[np.float64] | None = None, vp: tuple[str, Ka2Spec | None] | None = None,
    frame: tuple[float, float] = (0.0, 1.0),
) -> tuple[NDArray[np.float64], list[dict[str, float | None]], dict[str, Any]]:
    """Bounded LSQ polish of the simplex result (peak_multifit_polish). With ``vp`` (model, ka2) the
    first start is the variable-projection optimum (peak_multifit_vp), the others lazy."""
    n_free = int(np.asarray(starts[0][1]).size)
    emap = linear_map(expand, n_free)
    lo, hi = free_bounds(emap, n_peaks, n_per_peak, xv, seed_centers, center_bnd, seed_fwhm)
    fwhm_full = np.zeros(emap.shape[0], dtype=bool)
    fwhm_full[[k * n_per_peak + 2 for k in range(n_peaks)]] = True
    fwhm_free = np.asarray((emap[fwhm_full] != 0).any(axis=0), dtype=bool)

    def residuals(pf: NDArray[np.float64]) -> NDArray[np.float64]:
        r = np.asarray(model_eval(pf) - yv, dtype=float)
        return r if wt is None else r * wt

    noise = estimate_noise(yv)
    if vp is not None and np.all(lo < hi):
        seed = np.asarray(starts[0][1], dtype=float)

        def vp_start() -> NDArray[np.float64]:
            left = None if t_end is None else max(0.6 * (t_end - time.monotonic()), 0.05)
            n_bg = emap.shape[0] - n_peaks * n_per_peak
            return vp_fit(
                lambda x, h, c, w, e: _shape(vp[0], x, h, c, w, e), xv, yv, wt, n_peaks=n_peaks,
                n_per_peak=n_per_peak, n_bg=n_bg, emap=emap, p_free0=seed, lo=lo, hi=hi,
                ka2=vp[1], deadline_s=left, frame=frame,
            )[0]

        lazy = [(nm, a if callable(a) else (lambda a=a: a)) for nm, a in starts]
        starts = [("vp", vp_start), *lazy]
    if not np.all(lo < hi):  # a zero-span x: no box to search, keep the simplex
        pol = Polish(x=starts[0][1], converged=False, message="x has no span to bound a polish",
                     usable=[False] * n_free)
    else:
        skip = (SKIP_NOISE_RATIO * noise) ** 2 * xv.size if (
            wt is None and math.isfinite(noise) and noise > 0.0) else None
        pol = polish_fit(residuals, starts, lo, hi, fwhm_free, int(xv.size),
                         t_end=t_end, skip_cost=skip)
    p_fit = expand(pol.x)
    hits = bound_hits(pol.x, emap, lo, hi, n_peaks, n_per_peak,
                      np.zeros(n_peaks) if seed_height is None else seed_height)
    extra: dict[str, Any] = {
        "boundHits": hits,
        "solver": "nelder-mead+trf", "converged": pol.converged, "fitMessage": pol.message,
        "polishStart": pol.start,
        # None when the estimate sits at its 1e-6*max(y) floor (noise-free
        # data: there is no noise to measure, so no ratio to judge a fit by).
        "noiseSigma": noise if (math.isfinite(noise) and noise > noise_floor(yv) * (1 + 1e-9))
        else None,
    }
    return p_fit, peak_sigmas(pol, emap, p_fit, n_peaks, n_per_peak, model), extra
