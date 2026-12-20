"""The fringe fit of one stretch of a scan (``calc.fft_flanks`` chooses the stretches).

Two witnesses, which have to agree:

* a periodogram of the log intensity with a smooth envelope projected out (a polynomial
  whose degree is cut where the stretch holds few periods) and a sinusoid with its first
  harmonics, over a fine grid of periods. Periods are ranked by their gain over the running
  median of the gains (envelope leakage is red), the position is the top of the raw gain,
  and a sub-harmonic is excluded by comparing the fundamentals at t and 2t.
* the positions of successive fringe minima: q against the minimum's index is a straight
  line whose slope is the period, as people measure it by hand. It needs at least 5 minima
  in a row and its own error comes from the scatter around the line.

A stretch counts when it holds at least 4 periods sampled at least 3 times each, the F
statistic of the fit is above ``F_STRONG`` (limit measured on film-free data), or above the
lower ``F_WITNESSED`` when the minima agree with the periodogram within their errors, and
the period holds in both halves with a coherent phase.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray
from scipy.ndimage import gaussian_filter1d, median_filter
from scipy.signal import find_peaks

__all__ = ["F_STRONG", "F_WITNESSED", "MIN_PERIODS", "Fit", "fit_segment"]

_F = NDArray[np.float64]

MIN_PERIODS = 4.0
MIN_SAMPLES_PER_PERIOD = 3.0
F_STRONG = 25.0
F_WITNESSED = 15.0
_POLY = 6
_HARMONICS = 2
_HALF_PHASE = 0.9  # rad
_MAX_POINTS = 320  # a stretch is binned down to about this many points before the scan
_ERR_INFLATION = 6.0  # envelope and shape misfit: fits were off by up to 4.4 times the formal error
# 1123 accepted fits of the two truth models: claimed error under 4 % was never more than 2.3 %
# off, 4 to 6 % up to 3.2 %, 6 to 10 % up to 4.2 %; the limit is where the 3 % goal still holds
_MAX_REL_ERR = 0.04


@dataclass
class Fit:
    side: str
    ok: bool = False
    thickness_nm: float = math.nan
    error_nm: float = math.nan
    periods: float = 0.0
    f_stat: float = 0.0
    samples_per_period: float = 0.0
    why: str = ""
    witnessed: bool = False
    minima: int = 0
    minima_nm: float = math.nan
    q_lo: float = math.nan
    q_hi: float = math.nan
    t_axis_nm: _F = field(default_factory=lambda: np.zeros(0))
    gain: _F = field(default_factory=lambda: np.zeros(0))


def _nm(t: float) -> str:
    """A period as text, two digits and never in exponent form: 9.3, 93, 160."""
    return f"{t:.1f}" if t < 10 else f"{float(f'{t:.2g}'):.0f}"


def _design(x: _F, t: float, harmonics: int) -> _F:
    cols = []
    for h in range(1, harmonics + 1):
        cols += [np.cos(h * t * x), np.sin(h * t * x)]
    return np.column_stack(cols)


def _nuisance(x: _F, t: float) -> _F:
    u = x / (float(np.abs(x).max()) or 1.0)
    periods = float(x[-1] - x[0]) * t / (2.0 * math.pi)
    deg = int(min(_POLY, max(2, periods // 1.5)))
    Q, _ = np.linalg.qr(np.vander(u, deg + 1, increasing=True))
    return np.asarray(Q)


def _scan(x: _F, y: _F, t_grid: _F) -> tuple[_F, _F]:
    gains = np.zeros(t_grid.size)
    rss0 = np.zeros(t_grid.size)
    cache: dict[int, tuple[_F, _F]] = {}
    for k, t in enumerate(t_grid):
        Q = _nuisance(x, float(t))
        key = Q.shape[1]
        if key not in cache:
            cache[key] = (Q, y - Q @ (Q.T @ y))
        Q, yp = cache[key]
        C = _design(x, t, _HARMONICS)
        Cp = C - Q @ (Q.T @ C)
        G = Cp.T @ Cp
        try:
            beta = np.linalg.solve(G + 1e-12 * np.eye(G.shape[0]) * np.trace(G), Cp.T @ yp)
        except np.linalg.LinAlgError:
            continue
        gains[k] = float(beta @ (Cp.T @ yp))
        rss0[k] = float(yp @ yp)
    return gains, rss0


def _bin(q: _F, inten: _F, factor: int) -> tuple[_F, _F]:
    if factor <= 1:
        return q, inten
    m = (q.size // factor) * factor
    return (
        q[:m].reshape(-1, factor).mean(axis=1),
        inten[:m].reshape(-1, factor).mean(axis=1),
    )


def _witness(x: _F, resid: _F, period: float) -> tuple[bool, float, float, int]:
    """(agrees, thickness_nm, error_nm, number of minima) from the positions of successive
    minima of the envelope-free log intensity: q against minimum index is a line."""
    dq = float(x[1] - x[0])
    rs = gaussian_filter1d(resid, max(period / dq / 12.0, 0.7))
    amp = float(np.percentile(rs, 95) - np.percentile(rs, 5))
    if amp <= 0:
        return False, math.nan, math.nan, 0
    pk, _ = find_peaks(-rs, prominence=0.25 * amp, distance=max(int(0.5 * period / dq), 1))
    if pk.size < 5:
        return False, math.nan, math.nan, int(pk.size)
    xs = x[pk]
    k = np.round((xs - xs[0]) / period)
    off = np.abs(xs - (xs[0] + k * period))
    keep = off < 0.15 * period
    xs, k = xs[keep], k[keep]
    # longest run of consecutive minima (none missing)
    best: list[int] = []
    run: list[int] = [0] if xs.size else []
    for i in range(1, xs.size):
        if k[i] - k[i - 1] == 1:
            run.append(i)
        else:
            best = max(best, run, key=len)
            run = [i]
    best = max(best, run, key=len)
    if len(best) < 5:
        return False, math.nan, math.nan, len(best)
    xs, k = xs[best], k[best]
    A = np.column_stack([np.ones(xs.size), k])
    coef, *_ = np.linalg.lstsq(A, xs, rcond=None)
    p = float(coef[1])
    res = xs - A @ coef
    sig_q = float(res.std(ddof=2)) if xs.size > 2 else math.inf
    sp = sig_q / math.sqrt(float(((k - k.mean()) ** 2).sum()) or 1e-12)
    t_w = 2.0 * math.pi / p / 10.0
    err_w = t_w * sp / p
    agrees = (
        abs(p - period) <= max(3.0 * sp, 0.03 * period) and sp / p <= 0.03 and sig_q <= 0.08 * p
    )
    return bool(agrees), t_w, err_w, int(xs.size)


def fit_segment(
    q: _F, inten: _F, bg: float, side: str, max_thickness_nm: float, *, bin_to: int = _MAX_POINTS
) -> Fit:
    """Fit the fringe period of the stretch ``q`` (uniform, 1/Angstrom) of ``inten``."""
    res = Fit(side, q_lo=float(q[0]), q_hi=float(q[-1]))
    n0 = q.size
    dq0 = float(q[1] - q[0])
    t_hi = min(max_thickness_nm * 10.0, 2.0 * math.pi / (MIN_SAMPLES_PER_PERIOD * dq0))
    factor = int(max(1, min(n0 // bin_to, 2.0 * math.pi / (MIN_SAMPLES_PER_PERIOD * t_hi * dq0))))
    q, inten = _bin(q, inten, factor)
    n = q.size
    span = float(q[-1] - q[0])
    t_lo = MIN_PERIODS * 2.0 * math.pi / span
    if n < 24 or t_lo >= t_hi:
        res.why = "too short to hold 4 fringe periods"
        return res
    y = np.log10(np.maximum(inten, max(bg, 1e-9)))
    x = q - q.mean()
    step_t = 2.0 * math.pi / span / 6.0
    t_grid = np.arange(t_lo, t_hi, step_t)
    if t_grid.size > 1500:
        t_grid = np.linspace(t_lo, t_hi, 1500)
    gains, rss0_t = _scan(x, y, t_grid)
    trend = median_filter(gains, size=max(int(t_grid.size / 4) | 1, 5), mode="nearest")
    k = int(np.argmax(gains / np.maximum(trend, 1e-300)))
    near = np.nonzero(np.abs(t_grid - t_grid[k]) <= 0.1 * t_grid[k])[0]
    k = int(near[np.argmax(gains[near])])
    t0 = float(t_grid[k])
    n_eff = min(float(n), 12.0 * span * t0 / (2 * math.pi))
    n_par = 2 * _HARMONICS
    rss0 = float(rss0_t[k])
    sigma2 = max(rss0 - float(gains[k]), 1e-300) / max(n - 6 - n_par, 1)
    res.f_stat = float((gains[k] / n_par) / sigma2 * (n_eff / n))
    res.t_axis_nm = t_grid / 10.0
    res.gain = gains / np.maximum(rss0_t, 1e-300)
    res.periods = span * t0 / (2 * math.pi)
    if k in (0, t_grid.size - 1):
        res.why = "the strongest period is at the edge of what the stretch can resolve"
        res.thickness_nm = t0 / 10.0
        return res
    g0, g1, g2 = gains[k - 1], gains[k], gains[k + 1]
    den = g0 - 2 * g1 + g2
    t_best = t0 + (0.5 * (g0 - g2) / den * step_t if den != 0 else 0.0)

    def fundamental(t: float) -> float:
        Qt = _nuisance(x, t)
        ypt = y - Qt @ (Qt.T @ y)
        Ct = _design(x, t, 1)
        bt, *_ = np.linalg.lstsq(Ct - Qt @ (Qt.T @ Ct), ypt, rcond=None)
        return float(math.hypot(bt[0], bt[1]))

    if 2.0 * t_best < t_hi and fundamental(2.0 * t_best) > 1.5 * fundamental(t_best):
        t_best *= 2.0
    Qb = _nuisance(x, t_best)
    yp = y - Qb @ (Qb.T @ y)
    amp_c, *_ = np.linalg.lstsq(
        _design(x, t_best, 1) - Qb @ (Qb.T @ _design(x, t_best, 1)), yp, rcond=None
    )
    amp = float(math.hypot(*amp_c))
    sig = math.sqrt(sigma2)
    err_t = (
        _ERR_INFLATION * math.sqrt(24.0 * sig**2 / (amp**2 * n_eff * span**2))
        if amp > 0
        else math.inf
    )
    res.thickness_nm = t_best / 10.0
    res.error_nm = err_t / 10.0
    res.periods = span * t_best / (2 * math.pi)
    res.samples_per_period = 2.0 * math.pi / (t_best * float(q[1] - q[0]))
    if res.periods < MIN_PERIODS:
        res.why = f"only {res.periods:.1f} fringe periods fit (4 are needed)"
        return res
    if res.samples_per_period < MIN_SAMPLES_PER_PERIOD:
        res.why = (
            f"the fringes are sampled only {res.samples_per_period:.1f} times per period "
            "(3 are needed)"
        )
        return res
    # the second witness: positions of successive minima
    ok_w, t_w, err_w, n_min = _witness(x, yp, 2.0 * math.pi / t_best)
    res.minima, res.minima_nm = n_min, t_w
    res.witnessed = ok_w
    if ok_w:
        res.error_nm = max(res.error_nm, abs(t_best / 10.0 - t_w), err_w)
    if res.f_stat < (F_WITNESSED if ok_w else F_STRONG):
        res.why = (
            f"not certain: a period of about {_nm(res.thickness_nm)} nm over "
            f"{res.periods:.1f} periods, but the evidence is too weak"
            + ("" if ok_w else " and the positions of the minima do not confirm it")
        )
        return res
    half = n // 2
    ph, amps = [], []
    for sl in (slice(0, half), slice(half, n)):
        xs, ys = x[sl] - x[sl].mean(), y[sl]
        u = xs / (np.abs(xs).max() or 1.0)
        M = np.column_stack(
            [np.vander(u, 3, increasing=True), _design(xs + x[sl].mean(), t_best, 1)]
        )
        beta, *_ = np.linalg.lstsq(M, ys, rcond=None)
        ph.append(math.atan2(beta[-1], beta[-2]))
        amps.append(math.hypot(beta[-2], beta[-1]))
    dphi = abs((ph[0] - ph[1] + math.pi) % (2 * math.pi) - math.pi)
    if min(amps) < 0.3 * max(amps) or dphi > _HALF_PHASE:
        res.why = (
            f"not certain: a period of about {_nm(res.thickness_nm)} nm, but it does not "
            "hold through the whole stretch"
        )
        return res
    if res.error_nm > _MAX_REL_ERR * res.thickness_nm:
        res.why = (
            f"not certain: a period of about {_nm(res.thickness_nm)} nm, known only to "
            f"{100 * res.error_nm / res.thickness_nm:.1f} % ({100 * _MAX_REL_ERR:.0f} % is needed)"
        )
        return res
    res.ok = True
    return res
