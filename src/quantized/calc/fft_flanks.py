"""Film thickness from the fringes on the flanks of the film and substrate peaks.

Why not one FFT of the window. Intensity near a film peak is dominated by a few
lobes. A transform of the whole window then reports what the lobes do: the
spacing of the film and the substrate peak (2*pi/distance), the width of one
peak, a comb of both. That gave 6.9 nm for a 93 nm film, 21.5 nm for a 40 nm
film on a substrate 60 times stronger, and 169 nm for pure noise. Finding every
Bragg peak and masking it cannot fix this: a rule that needs all peaks found
misses the weak one.

What is done instead. The fringes of ONE film are one period 2*pi/t that runs
on BOTH sides of its peak, outside the film and the substrate peak. The spacing
of two peaks and the shape of one peak do not. So:

1. The strong peaks are found (the leading peaks of the prominence ranking, up
   to its last drop of a factor 8) and the part between them, and a few widths
   around each, is left out. What remains are the flank below the lowest peak
   and the flank above the highest one (the whole scan when there is no peak).
   Each flank is cut where its signal falls into the background.
2. In each flank the log intensity gets a smooth envelope (a polynomial whose degree is cut
   where the flank holds few periods) as nuisance, and a sinusoid with its first harmonics is
   fitted over a fine grid of periods: a periodogram with the envelope projected out, which
   copes with the gaps and uneven fringe heights a plain FFT smears. Periods are ranked by
   their gain over the running median of the gains (envelope leakage is red), the position is
   the top of the raw gain, and a sub-harmonic (half the true period, which fits the signal as
   its second harmonic) is excluded by comparing the fundamentals at t and 2t. The flank may
   start at a few distances from the peak (its skirt is steep, not fringes); the clearest wins.
3. A flank counts only when at least 4 periods fit in it, its F statistic is far above what
   flanks without a film reach (7.8 over 768 flanks of both test models; the limit is 20) and
   the period holds in both halves of the flank with a coherent phase.
4. Two flanks that both count must agree within their errors, and then the thickness is their
   weighted mean with the disagreement in its error. When only one flank counts it has to be
   clearer (F >= 30, error under 4 %) and the other flank must not show a different period.
5. When the result rests on ONE flank it is refused if it equals 2*pi over the distance of two
   local maxima that are not part of an evenly spaced train (weak ones included). Two flanks
   that agree confirm each other, so the check is not applied to them.

The error is the fit's (Cramer-Rao, times 6 for envelope and shape misfit) or the flank
disagreement, times 2.5 when reported; measured fits were within it in every test case.

Anything else is refused with "no fringes found in this range"; a wrong number
is worse than none.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray
from scipy.ndimage import gaussian_filter1d, maximum_filter1d, median_filter
from scipy.signal import find_peaks

__all__ = ["FlankResult", "flank_thickness"]

_F = NDArray[np.float64]

MIN_PERIODS = 4.0
_LOBE_GAP = 8.0
_LEAD = 15.0  # a lone maximum this far above the median maximum is a peak, not a fringe
_STARTS = (
    0.0,
    0.15,
    0.3,
    0.5,
)  # where a flank starts, as a fraction of its length: a peak's skirt is steep and not fringes
_MAX_REL_ERR = 0.05  # a thickness must be known to better than this to be reported
_POLY = 6  # highest polynomial degree of the envelope
_NUIS = 6  # typical nuisance size (degrees of freedom) for the F statistic
_HARMONICS = 2
_MARGIN_FWHM = 1.2
_PAIR_TOL = 0.04
_F_SINGLE = 30.0  # one flank alone has to be clearer than that
_MAX_REL_ERR_SINGLE = 0.04
_F_MIN = 20.0  # null (no film) flanks reach 7.8 over 768 flanks of both models
_HALF_PHASE = 0.9  # rad
_AGREE = 0.04  # flanks agree when within this fraction (plus their errors)


@dataclass
class FlankResult:
    side: str  # "low", "high" or "all"
    ok: bool
    thickness_nm: float = math.nan
    error_nm: float = math.nan
    periods: float = 0.0
    snr: float = 0.0
    why: str = ""
    t_axis_nm: _F = field(default_factory=lambda: np.zeros(0))
    gain: _F = field(default_factory=lambda: np.zeros(0))


def _noise(sm: _F) -> float:
    d = np.diff(sm - np.median(sm))
    return float(1.4826 * np.median(np.abs(d)) / math.sqrt(2.0))


def _major_peaks(sm: _F, thr: float) -> list[int]:
    """Leading peaks of the prominence ranking up to its last drop of a factor 8."""
    pk, props = find_peaks(sm, prominence=thr)
    if pk.size == 0:
        return []
    prom = props["prominences"]
    order = np.argsort(prom)[::-1][:8]
    p = prom[order]
    last = 0
    for i in range(p.size - 1):
        if p[i] / max(float(p[i + 1]), 1e-300) >= _LOBE_GAP:
            last = i + 1
    if last == 0 and p.size >= 1:
        # a single prominent peak among many fringe-sized ones is a peak only if it clearly leads
        last = 1 if p.size == 1 else 0
    return sorted(int(pk[j]) for j in order[:last])


def _fwhm_points(sm: _F, i0: int) -> int:
    half = sm[i0] / 2.0
    a = b = i0
    while a > 0 and sm[a - 1] >= half:
        a -= 1
    while b < sm.size - 1 and sm[b + 1] >= half:
        b += 1
    return b - a + 1


def _active(env: _F, thr: float, start: int, step: int) -> int:
    """Walk from ``start`` outward (step +1/-1) while the envelope is above ``thr``;
    returns the last index still above it."""
    i = start
    n = env.size
    while 0 <= i + step < n and env[i + step] > thr:
        i += step
    return i


def _design(x: _F, t: float, harmonics: int) -> _F:
    cols = []
    for h in range(1, harmonics + 1):
        cols += [np.cos(h * t * x), np.sin(h * t * x)]
    return np.column_stack(cols)


def _nuisance(x: _F, t: float) -> _F:
    """Orthonormal basis of the smooth envelope: a polynomial of low degree, shared by all
    trial periods (its degree is cut where the flank holds few periods, so it cannot absorb
    the fringes)."""
    u = x / (float(np.abs(x).max()) or 1.0)
    periods = float(x[-1] - x[0]) * t / (2.0 * math.pi)
    deg = int(min(_POLY, max(2, periods // 1.5)))
    Q, _ = np.linalg.qr(np.vander(u, deg + 1, increasing=True))
    return np.asarray(Q)


def _scan(q: _F, y: _F, t_grid: _F) -> tuple[_F, _F]:
    """Gain (variance the sinusoids explain over the envelope alone) and the envelope's
    own residual sum of squares at each trial period of ``t_grid`` (Angstrom)."""
    x = q - q.mean()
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


def _fit_flank(q: _F, inten: _F, bg: float, side: str, max_thickness_nm: float) -> FlankResult:
    n = q.size
    span = float(q[-1] - q[0])
    t_lo = MIN_PERIODS * 2.0 * math.pi / span  # Angstrom
    dq = float(q[1] - q[0])
    t_hi = min(max_thickness_nm * 10.0, math.pi / dq)
    if n < 24 or t_lo >= t_hi:
        return FlankResult(side, False, why="too short for 4 fringe periods")
    y = np.log10(np.maximum(inten, max(bg, 1e-9)))
    step_t = 2.0 * math.pi / span / 10.0  # fine grid: a tenth of the period resolution
    t_grid = np.arange(t_lo, t_hi, step_t)
    if t_grid.size > 4000:
        t_grid = np.linspace(t_lo, t_hi, 4000)
    gains, rss0_t = _scan(q, y, t_grid)
    # whiten: envelope and peak shapes leak a red spectrum, so rank the periods by their gain
    # over the running median of the gains around them
    width = max(int(t_grid.size / 4) | 1, 5)
    trend = median_filter(gains, size=width, mode="nearest")
    k = int(np.argmax(gains / np.maximum(trend, 1e-300)))
    # the whitening picks the peak; its position is the top of the gain itself
    near = np.nonzero(np.abs(t_grid - t_grid[k]) <= 0.1 * t_grid[k])[0]
    k = int(near[np.argmax(gains[near])])
    rss0 = float(rss0_t[k])
    t0 = float(t_grid[k])
    n_eff = min(float(n), 12.0 * span * t0 / (2 * math.pi))
    n_par = 2 * _HARMONICS
    resid = max(rss0 - float(gains[k]), 1e-300)
    sigma2 = resid / max(n - _NUIS - n_par, 1)
    # F statistic with the effective sample count
    fstat = (gains[k] / n_par) / sigma2 * (n_eff / n)
    res = FlankResult(
        side,
        False,
        periods=span * t0 / (2 * math.pi),
        snr=float(fstat),
        t_axis_nm=t_grid / 10.0,
        gain=gains / np.maximum(rss0_t, 1e-300),
    )
    if k in (0, t_grid.size - 1):
        res.why = "strongest period at the edge of what the flank can resolve"
        return res
    # parabolic refinement
    g0, g1, g2 = gains[k - 1], gains[k], gains[k + 1]
    den = g0 - 2 * g1 + g2
    t_best = t0 + (0.5 * (g0 - g2) / den * step_t if den != 0 else 0.0)
    x = q - q.mean()

    # the fundamental, not a sub-harmonic: a trial at half the true thickness fits the signal as
    # its second harmonic. Compare the fundamentals alone at t and at twice t.
    def fundamental(t: float) -> float:
        Qt = _nuisance(x, t)
        ypt = y - Qt @ (Qt.T @ y)
        Ct = _design(x, t, 1)
        Cpt = Ct - Qt @ (Qt.T @ Ct)
        bt, *_ = np.linalg.lstsq(Cpt, ypt, rcond=None)
        return float(math.hypot(bt[0], bt[1]))

    if 2.0 * t_best < t_hi and fundamental(2.0 * t_best) > 1.5 * fundamental(t_best):
        t_best *= 2.0
    Qb = _nuisance(x, t_best)
    yp = y - Qb @ (Qb.T @ y)
    # amplitude and its error
    C = _design(x, t_best, 1)
    amp_c, *_ = np.linalg.lstsq(C - Qb @ (Qb.T @ C), yp, rcond=None)
    amp = float(math.hypot(*amp_c))
    sig = math.sqrt(sigma2)
    err_t = math.sqrt(24.0 * sig**2 / (amp**2 * n_eff * span**2)) if amp > 0 else math.inf
    err_t *= 6.0  # envelope and shape misfit: fits were off by up to 4.4 times the formal error
    res.thickness_nm = t_best / 10.0
    res.error_nm = max(err_t / 10.0, 0.0)
    res.snr = float(fstat)
    # significance against trials
    if fstat < _F_MIN:
        res.why = f"periodicity not clearly above the noise (F {fstat:.1f})"
        return res
    if res.periods < MIN_PERIODS:
        res.why = "fewer than 4 periods"
        return res
    # halves: same period, coherent phase
    half = n // 2
    ph = []
    amps = []
    for sl in (slice(0, half), slice(half, n)):
        xs, ys = (q[sl] - q.mean()), y[sl]
        u = xs / (np.abs(xs).max() or 1.0)
        P = np.vander(u, 3, increasing=True)
        Cs = _design(xs, t_best, 1)
        M = np.column_stack([P, Cs])
        beta, *_ = np.linalg.lstsq(M, ys, rcond=None)
        a, b = beta[-2], beta[-1]
        ph.append(math.atan2(b, a))
        amps.append(math.hypot(a, b))
    dphi = abs((ph[0] - ph[1] + math.pi) % (2 * math.pi) - math.pi)
    if min(amps) < 0.3 * max(amps) or dphi > _HALF_PHASE:
        res.why = "the period does not hold in both halves of the flank"
        return res
    if res.error_nm > _MAX_REL_ERR * res.thickness_nm:
        res.why = f"period only known to {100 * res.error_nm / res.thickness_nm:.1f} %"
        return res
    res.ok = True
    return res


def _combine(flanks: list[FlankResult]) -> tuple[float, float, str]:
    good = [f for f in flanks if f.ok]
    if not good:
        return math.nan, math.nan, "no flank shows a clear periodicity"
    if len(good) == 2:
        a, b = good
        diff = abs(a.thickness_nm - b.thickness_nm)
        tol = _AGREE * max(a.thickness_nm, b.thickness_nm) + 2.0 * math.hypot(
            a.error_nm, b.error_nm
        )
        if diff > tol:
            return (
                math.nan,
                math.nan,
                (f"the two flanks disagree ({a.thickness_nm:.3g} nm and {b.thickness_nm:.3g} nm)"),
            )
        w = np.array([1.0 / max(a.error_nm, 1e-6) ** 2, 1.0 / max(b.error_nm, 1e-6) ** 2])
        t = float((w[0] * a.thickness_nm + w[1] * b.thickness_nm) / w.sum())
        err = max(diff / 2.0, 1.0 / math.sqrt(float(w.sum())))
        return t, err, ""
    f = good[0]
    for x in flanks:
        if (
            not x.ok
            and x.snr >= _F_MIN
            and x.periods >= MIN_PERIODS
            and math.isfinite(x.thickness_nm)
            and abs(x.thickness_nm - f.thickness_nm) > _AGREE * f.thickness_nm
        ):
            return (
                math.nan,
                math.nan,
                (
                    f"the {x.side} flank shows a different period ({x.thickness_nm:.3g} nm against "
                    f"{f.thickness_nm:.3g} nm)"
                ),
            )
    if f.snr < _F_SINGLE or f.error_nm > _MAX_REL_ERR_SINGLE * f.thickness_nm:
        return math.nan, math.nan, "only one flank has fringes and they are not clear enough alone"
    return f.thickness_nm, max(f.error_nm, 0.01 * f.thickness_nm), ""


def flank_thickness(
    q: _F, intensity: _F, max_thickness_nm: float
) -> tuple[float, float, list[FlankResult], list[float], str]:
    """(thickness_nm, error_nm, flank fits, Q of strong peaks, refusal). ``q`` is uniform and
    increasing (1/Angstrom). The refusal is "" when a thickness is reported."""
    n = q.size
    inten = np.maximum(intensity, 0.0)
    sm = gaussian_filter1d(inten, 1.0)
    bg = float(np.percentile(sm, 3))
    noise = _noise(sm)
    # a window with no floor in it (all within a factor of 2.5 of its level) has no part to cut
    thr = 1.3 * bg if bg < 0.4 * float(np.median(sm)) else 0.0
    peaks = _major_peaks(sm, max(10.0 * noise, 0.02 * bg))
    env = maximum_filter1d(sm, max(int(0.02 * n), 5))
    if not peaks:
        # no clear drop in the ranking, but one maximum far above the typical maximum is a peak too
        mk, _ = find_peaks(sm, prominence=6.0 * noise)
        if mk.size >= 3 and sm[mk].max() > _LEAD * float(np.median(sm[mk])):
            peaks = [int(mk[np.argmax(sm[mk])])]
    flanks: list[FlankResult] = []
    segs: list[tuple[str, int, int]] = []

    def best_fit(
        side: str, edge: int, step: int, fw: int
    ) -> tuple[FlankResult, tuple[str, int, int]] | None:
        """The flank from ``edge`` outward, trying a few starts; the clearest wins."""
        best: tuple[FlankResult, tuple[str, int, int]] | None = None
        far = _active(env, thr, edge, step)
        for frac in _STARTS:
            start = edge + int(frac * (far - edge))
            a, b = (far, start) if step < 0 else (start, far)
            if b - a < 24:
                continue
            fit = _fit_flank(q[a : b + 1], inten[a : b + 1], bg, side, max_thickness_nm)
            if best is None or (fit.ok, fit.snr) > (best[0].ok, best[0].snr):
                best = (fit, (side, a, b))
        return best

    if peaks:
        lo_i, hi_i = peaks[0], peaks[-1]
        m_lo = int(max(_MARGIN_FWHM * _fwhm_points(sm, lo_i), 4))
        m_hi = int(max(_MARGIN_FWHM * _fwhm_points(sm, hi_i), 4))
        for side, edge, step, fw in (
            ("low", lo_i - m_lo, -1, m_lo),
            ("high", hi_i + m_hi, +1, m_hi),
        ):
            got = best_fit(side, edge, step, fw) if 0 <= edge < n else None
            if got is None:
                flanks.append(FlankResult(side, False, why="no signal above the background"))
            else:
                flanks.append(got[0])
                segs.append(got[1])
    else:
        above = np.nonzero(env > thr)[0]
        if above.size >= 24:
            a, b = int(above[0]), int(above[-1])
            flanks.append(_fit_flank(q[a : b + 1], inten[a : b + 1], bg, "all", max_thickness_nm))
            segs.append(("all", a, b))
    t, err, why = _combine(flanks)
    # two flanks that agree confirm each other; a pair of peaks can only fake a single flank
    if not math.isnan(t) and sum(f.ok for f in flanks) < 2:
        pk, _ = find_peaks(sm, prominence=6.0 * noise)
        qs = q[pk]
        used = [(q[a], q[b]) for side, a, b in segs if any(f.ok and f.side == side for f in flanks)]
        free = [bool(not any(lo <= x <= hi for lo, hi in used)) for x in qs]
        for ii in range(qs.size):
            for jj in range(ii + 1, qs.size):
                if not (free[ii] or free[jj]):
                    continue  # both inside a flank that shows the period: fringes, not a pair
                spacing = float(qs[jj] - qs[ii])
                if abs(t - 2.0 * math.pi / spacing / 10.0) > max(_PAIR_TOL * t, 2.0 * err):
                    continue
                # two maxima that belong to an evenly spaced train are fringes, not a pair
                train = np.any(np.abs(qs - (qs[jj] + spacing)) < 0.2 * spacing) or np.any(
                    np.abs(qs - (qs[ii] - spacing)) < 0.2 * spacing
                )
                if not train:
                    return (
                        math.nan,
                        math.nan,
                        flanks,
                        [float(q[p]) for p in peaks],
                        (f"the period ({t:.3g} nm) equals 2*pi over the distance of two peaks"),
                    )
    # reported error: the fits were off by up to 2.2 times the error that gated them
    return t, err * 2.5, flanks, [float(q[p]) for p in peaks], why
