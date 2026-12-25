"""Scale one scan onto the previous one over their overlap.

Counted scans: profile likelihood. Each shared point has an unknown true rate
mu; N_a ~ Poisson(beta_a + tau_a mu) and N_b ~ Poisson(beta_b + tau_b mu / f),
with tau the effective exposure and beta the background counts. mu is
profiled out point by point (a quadratic), f is the minimiser of the summed
negative log-likelihood and its error comes from the curvature. Without a
background this is the ratio of pooled counts (consistent at any count rate,
and swapping the scans gives exactly the inverse). Points are chosen from
the POOLED signal, never from each scan's own noisy value. Reduced (measured)
data use a Gaussian likelihood with variances that depend on f.

Pairs are points of the two scans at the same x (within half a step). Where
the grids differ, a pair is left out if the slope times its x difference
would bias the ratio by more than ``max_shift_bias`` (nothing is interpolated).
"""

from __future__ import annotations

from typing import Any

import numpy as np
from scipy.optimize import minimize_scalar
from scipy.special import xlogy

from quantized.calc.combine_pts import F, Options, Pts


def _step(x: F) -> float:
    d = np.diff(x)
    d = d[d > 0]
    return float(np.median(d)) if d.size else 0.0


def _profile_nll(f: float, na: F, nb: F, ta: F, tb0: F, ba: F, bb: F) -> float:
    c = tb0 / f
    qa = (ta + c) * ta * c
    qb = (ta + c) * (ba * c + bb * ta) - ta * c * (na + nb)
    qc = (ta + c) * ba * bb - na * ta * bb - nb * c * ba
    disc = np.sqrt(np.maximum(qb**2 - 4 * qa * qc, 0.0))
    cands = [np.zeros_like(na)]
    for sgn in (1.0, -1.0):
        cands.append(np.maximum((-qb + sgn * disc) / (2 * qa), 0.0))
    best: Any = None
    for mu in cands:
        ll = (xlogy(na, ba + ta * mu) - ba - ta * mu) + (xlogy(nb, bb + c * mu) - bb - c * mu)
        best = ll if best is None else np.maximum(best, ll)
    return float(-np.sum(best))


def _pairs(ref: Pts, p: Pts, opt: Options) -> tuple[Any, Any]:
    steps = [s for s in (_step(ref.x), _step(p.x)) if s > 0]
    tol = 0.5 * min(steps) if steps else 0.0
    j = np.array([int(np.argmin(np.abs(ref.x - xi))) for xi in p.x])
    ok = np.abs(ref.x[j] - p.x) <= tol
    return np.nonzero(ok)[0], j[ok]


def _curve_terms(
    ref: Pts, p: Pts, opt: Options, shared: bool
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """One curve's share of a seam: its pairs, point selection and
    negative log-likelihood of log f (``None`` without pairs). ``shared``:
    other curves count towards ``min_pairs``, so the slope limit holds however
    few pairs this one has."""
    ib, ja = _pairs(ref, p, opt)
    info: dict[str, Any] = {"nPairs": 0, "nSlopeDropped": 0, "seam": []}
    if ib.size == 0:
        return info, None
    counted = not (np.isnan(ref.n[ja]).any() or np.isnan(p.n[ib]).any())
    ka, kb = ref.f * ref.k0[ja], p.k0[ib]
    ra, rb = ref.y[ja] * ka, p.y[ib] * kb  # corrected rates (p at f = 1)
    # pooled-signal selection and the slope limit
    f0 = float(np.sum(ra) / np.sum(rb)) if np.sum(rb) > 0 and np.sum(ra) > 0 else 1.0
    if counted:
        ta, tb0 = ref.t[ja] / (ref.a[ja] * ka), p.t[ib] / (p.a[ib] * kb)
        na, nb = ref.n[ja], p.n[ib]
        ba = ref.t[ja] * ref.b[ja] / ref.a[ja]
        bb = p.t[ib] * p.b[ib] / p.a[ib]
        tot = na + nb
        sig = (tot - ba - bb) / np.sqrt(np.maximum(tot, 1.0))
    else:
        va, vb = ref.var(ref.f)[ja], p.var(1.0)[ib]
        pooled = (ra / va + f0 * rb / (f0**2 * vb)) / np.sqrt(1 / va + 1 / (f0**2 * vb))
        sig = pooled
    keep = sig > opt.min_snr
    dxp = np.abs(ref.x[ja] - p.x[ib])
    if np.any(dxp > 0) and (shared or keep.sum() >= 3):
        lnmu = np.log(np.maximum(0.5 * (ra + rb * f0), 1e-300))
        order = np.argsort(p.x[ib])
        sl = np.zeros(ib.size)
        if ib.size > 1:
            sl[order] = np.abs(np.gradient(lnmu[order], p.x[ib][order]))
        else:  # a lone offset pair: its slope cannot be measured, so it cannot be trusted
            sl[:] = np.where(dxp > 0, np.finfo(float).max, 0.0)
        with np.errstate(over="ignore"):
            slope_bad = sl * dxp > opt.max_shift_bias
        info["nSlopeDropped"] = int(np.sum(keep & slope_bad))
        keep &= ~slope_bad
    info["nPairs"] = int(keep.sum())
    nll: Any
    if counted:
        args = (na[keep], nb[keep], ta[keep], tb0[keep], ba[keep], bb[keep])

        def nll(lf: float) -> float:
            return _profile_nll(float(np.exp(lf)), *args)
    else:
        a_, b_ = ra[keep], rb[keep]
        sa2, sb2 = ref.var(ref.f)[ja][keep], p.var(1.0)[ib][keep]

        def nll(lf: float) -> float:
            f = float(np.exp(lf))
            v = sa2 + f * f * sb2
            return float(0.5 * np.sum((a_ - f * b_) ** 2 / v + np.log(v)))

    def seam(f: float) -> list[list[float]]:
        return [
            [float(p.x[i]), float(ra[m] / (f * rb[m]))]
            for m, i in enumerate(ib)
            if keep[m] and rb[m] != 0
        ]

    return info, {"nll": nll, "ra": ra, "rb": rb, "seam": seam}


def fit_shared(
    pairs: list[tuple[Pts, Pts]], opt: Options
) -> tuple[float | None, float, list[dict[str, Any]]]:
    """ONE factor f with ref ~ f * p for every ``(ref, p)`` pair (one per
    curve), and its error: the minimiser of the SUM of the curves' negative
    log-likelihoods. ``min_pairs`` counts the pairs of all curves together.
    Returns ``(f or None, err, one info per curve)``."""
    got = [_curve_terms(ref, p, opt, len(pairs) > 1) for ref, p in pairs]
    infos = [info for info, _ in got]
    used = [t for info, t in got if t is not None and info["nPairs"]]
    if not used or sum(i["nPairs"] for i in infos) < opt.min_pairs:
        return None, 0.0, infos
    every = [t for _, t in got if t is not None]
    sa, sb = sum(float(np.sum(t["ra"])) for t in every), sum(float(np.sum(t["rb"])) for t in every)
    f0 = sa / sb if sb > 0 and sa > 0 else 1.0

    def total(lf: float) -> float:
        return float(sum(t["nll"](lf) for t in used))

    c = float(np.log(max(f0, 1e-6)))
    res = minimize_scalar(
        total, bounds=(c - 4.0, c + 4.0), method="bounded", options={"xatol": 1e-9}
    )
    lf = float(res.x)
    h = 0.01
    curv = (total(lf + h) - 2 * total(lf) + total(lf - h)) / h**2
    if not curv > 0:
        return None, 0.0, infos
    f = float(np.exp(lf))
    for info, t in got:
        if t is not None:
            info["seam"] = t["seam"](f)
    return f, float(f / np.sqrt(curv)), infos


def fit_scale(ref: Pts, p: Pts, opt: Options) -> tuple[float | None, float, dict[str, Any]]:
    """Factor f with ref ~ f * p (and its error) over the overlap, or None."""
    f, err, infos = fit_shared([(ref, p)], opt)
    return f, err, infos[0]
