r"""Variable-projection start for the simultaneous peak fit. Pure calc layer.

WHY. The polished fit (``peak_multifit_polish``) is a trust-region least squares over EVERY
parameter: with 25 peaks and a Kalpha doublet that is 77 unknowns, and its finite-difference
Jacobian costs 77 model evaluations per iteration. On La2NiO4 (6474 points) it ran a hundred
iterations and still stopped at the 10 s limit (R^2 0.884): the heights and background
coefficients are strongly coupled to the widths (a wider peak with a taller apex and a
different background fits nearly as well), which is exactly what makes the full problem
ill-conditioned.

The model is LINEAR in the heights and in the background coefficients. For given centres,
widths (and eta) the best of those follows exactly from one small linear least squares
(``heights >= 0``, background free; scipy ``lsq_linear`` when the plain solution has a negative
height). Eliminating them leaves a problem of only 2 (3 with eta) nonlinear parameters per
peak, and its minimum IS the full problem's minimum (Golub & Pereyra, variable projection).
That reduced minimum is the start the full polish then confirms and takes its covariance from.

The columns are built from the same shapes as ``peak_multifit._shape`` (a Kalpha2 copy added
through ``ka2_center``), so the reduced and the full model are one function.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.polynomial import Polynomial
from numpy.typing import NDArray
from scipy.optimize import lsq_linear

from quantized.calc._bounded_lsq import solve_bounded
from quantized.calc.peak_ka2 import Ka2Spec, ka2_center

__all__ = ["rebase_polynomial", "vp_fit"]

_EPS = float(np.finfo(float).eps)


def rebase_polynomial(
    coef: NDArray[np.float64], frame: tuple[float, float], to: tuple[float, float] = (0.0, 1.0),
) -> NDArray[np.float64]:
    """Coefficients (lowest first) in ``(x - to[0]) / to[1]`` of the polynomial whose
    coefficients in ``(x - frame[0]) / frame[1]`` are ``coef``; ``(0, 1)`` is raw x."""
    lin = Polynomial([(to[0] - frame[0]) / frame[1], to[1] / frame[1]])
    out = Polynomial([0.0])
    for j, c in enumerate(coef):
        out = out + float(c) * lin**j
    return np.asarray(np.pad(out.coef, (0, coef.size - out.coef.size)), dtype=float)


def _columns(
    shape: Any,
    x: NDArray[np.float64],
    centres: NDArray[np.float64],
    widths: NDArray[np.float64],
    etas: NDArray[np.float64],
    ka2: Ka2Spec | None,
) -> NDArray[np.float64]:
    cols = np.empty((x.size, centres.size))
    for k in range(centres.size):
        col = shape(x, 1.0, float(centres[k]), float(widths[k]) or _EPS, float(etas[k]))
        if ka2 is not None:
            c2 = ka2_center(float(centres[k]), ka2)
            if math.isfinite(c2):
                col = col + shape(x, ka2.ratio, c2, float(widths[k]) or _EPS, float(etas[k]))
        cols[:, k] = col
    return cols


class _State:
    """The linear solution at one nonlinear point (cached: scipy asks for the residual and then
    the Jacobian at the same ``q``)."""

    def __init__(
        self,
        cols: NDArray[np.float64],
        a_act: NDArray[np.float64],
        act: NDArray[np.intp],
        coef: NDArray[np.float64],
        res: NDArray[np.float64],
    ) -> None:
        self.cols, self.a_act, self.act, self.coef, self.res = cols, a_act, act, coef, res


def _solve_linear(
    peak_cols: NDArray[np.float64],
    t: NDArray[np.float64],
    y: NDArray[np.float64],
    wt: NDArray[np.float64] | None,
    n_bg: int,
) -> _State:
    """Heights (>= 0) and background (scaled basis ``t``, free) by linear least squares. A
    height the constraint holds at zero drops out of the design (``act`` lists what is left)."""
    n_pk = peak_cols.shape[1]
    a = np.hstack([peak_cols, np.vander(t, n_bg, increasing=True)])
    z = y
    if wt is not None:
        a, z = a * wt[:, None], y * wt
    coef, *_ = np.linalg.lstsq(a, z, rcond=None)
    if n_pk and np.min(coef[:n_pk]) < 0.0:
        lb = np.concatenate([np.zeros(n_pk), np.full(n_bg, -np.inf)])
        coef = lsq_linear(a, z, bounds=(lb, np.full(lb.size, np.inf)), method="bvls").x
    act = np.array([i for i in range(a.shape[1]) if i >= n_pk or coef[i] > 0.0], dtype=np.intp)
    a_act = a[:, act]
    full = np.zeros(a.shape[1])
    full[act] = coef[act]
    return _State(peak_cols, a_act, act, full, a_act @ coef[act] - z)


def vp_fit(
    model_shape: Any,
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    wt: NDArray[np.float64] | None,
    *,
    n_peaks: int,
    n_per_peak: int,
    n_bg: int,
    emap: NDArray[np.float64],
    p_free0: NDArray[np.float64],
    lo: NDArray[np.float64],
    hi: NDArray[np.float64],
    ka2: Ka2Spec | None,
    deadline_s: float | None,
    max_nfev: int = 200,
    frame: tuple[float, float] = (0.0, 1.0),
) -> tuple[NDArray[np.float64], float, bool]:
    """``(free vector, cost, converged)`` of the reduced problem, from the seed ``p_free0``.

    Background entries of the returned vector are in ``(x - frame[0]) / frame[1]``.

    ``model_shape(x, height, centre, fwhm, eta)`` is one peak (``peak_multifit._shape``),
    ``emap`` the free -> full parameter map (shared FWHM / eta included), ``lo`` / ``hi`` the
    free-vector bounds. Heights and background entries of the returned vector are the exact
    linear solution at the nonlinear optimum. The Jacobian is the exact variable-projection
    one (Golub & Pereyra): for each nonlinear parameter, the projected derivative of its own
    column plus the term from the projector's change."""
    n_full = emap.shape[0]
    owner = np.argmax(emap != 0, axis=1)  # free column feeding each full parameter
    lin_full = [k * n_per_peak for k in range(n_peaks)] + list(range(n_full - n_bg, n_full))
    lin_cols = {int(owner[i]) for i in lin_full}
    nl = [j for j in range(emap.shape[1]) if j not in lin_cols]
    e_nl = emap[:, nl]
    is_pv = n_per_peak == 4
    idx = np.arange(n_peaks) * n_per_peak
    xm = 0.5 * (float(x.min()) + float(x.max()))
    xs = 0.5 * (float(x.max()) - float(x.min())) or 1.0
    t = (x - xm) / xs

    def column(c: float, w: float, eta: float) -> NDArray[np.float64]:
        col = model_shape(x, 1.0, c, w or _EPS, eta)
        if ka2 is not None:
            c2 = ka2_center(c, ka2)
            if math.isfinite(c2):
                col = col + model_shape(x, ka2.ratio, c2, w or _EPS, eta)
        return np.asarray(col, dtype=float)

    def unpack(
        q: NDArray[np.float64],
    ) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
        p = e_nl @ q
        etas = np.clip(p[idx + 3], 0.0, 1.0) if is_pv else np.full(n_peaks, 0.5)
        return p[idx + 1], np.abs(p[idx + 2]), etas

    cache: dict[str, Any] = {}

    def state(q: NDArray[np.float64]) -> _State:
        key = q.tobytes()
        if cache.get("key") != key:
            c, w, e = unpack(q)
            cols = np.column_stack([column(c[k], w[k], e[k]) for k in range(n_peaks)])
            cache.update(key=key, st=_solve_linear(cols, t, y, wt, n_bg))
        st: _State = cache["st"]
        return st

    def residual(q: NDArray[np.float64]) -> NDArray[np.float64]:
        return state(q).res

    def jacobian(q: NDArray[np.float64]) -> NDArray[np.float64]:
        st = state(q)
        c, w, e = unpack(q)
        u, sv, vt = np.linalg.svd(st.a_act, full_matrices=False)
        keep = sv > sv[0] * 1e-12
        u, sv, vt = u[:, keep], sv[keep], vt[keep]
        wv = 1.0 if wt is None else wt
        jfull = np.zeros((x.size, n_full))
        for k in range(n_peaks):
            hit = np.nonzero(st.act == k)[0]
            if not hit.size:  # held at zero height: it does not move the fit
                continue
            pos = int(hit[0])
            for off, step in (
                (1, 1e-6 * max(w[k], 1e-9) + 1e-9),
                (2, 1e-6 * max(w[k], 1e-9)),
                (3, -1e-6 if e[k] > 0.99 else 1e-6),
            ):
                if off == 3 and not is_pv:
                    continue
                if off == 2 and w[k] <= 0.0:
                    continue
                cc, ww, ee = (
                    c[k] + (step if off == 1 else 0.0),
                    w[k] + (step if off == 2 else 0.0),
                    e[k] + (step if off == 3 else 0.0),
                )
                d = (column(cc, ww, ee) - st.cols[:, k]) / step * wv
                pr = st.coef[k] * (d - u @ (u.T @ d))
                other = u @ ((vt[:, pos] / sv) * 1.0)  # A^+T e_pos
                jfull[:, idx[k] + off] = pr - other * float(d @ st.res)
        return np.asarray(jfull @ e_nl, dtype=float)

    q0 = np.clip(p_free0[nl], lo[nl], hi[nl])
    sol = solve_bounded(
        residual, q0, (lo[nl], hi[nl]), max_nfev=max_nfev, deadline_s=deadline_s, jac=jacobian
    )
    st = state(sol.x)
    n_pk = n_peaks
    bgx = rebase_polynomial(st.coef[n_pk:], (xm, xs), frame)
    p_full = e_nl @ sol.x
    for k in range(n_peaks):
        p_full[k * n_per_peak] = st.coef[k]
    p_full[n_full - n_bg :] = bgx
    out = np.array(p_free0, dtype=float)
    for j in range(out.size):
        out[j] = p_full[int(np.argmax(emap[:, j] != 0))]
    return out, float(np.sum(st.res**2)), sol.status == "converged"
