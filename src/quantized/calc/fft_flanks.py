"""Film thickness from the fringes between and outside the film and substrate peaks.

Why not one FFT of the window. Intensity near a film peak is dominated by a few lobes. A
transform of the whole window then reports what the lobes do: the spacing of the film and the
substrate peak (2*pi/distance), the width of one peak, a comb of both. That gave 6.9 nm for a
93 nm film, 21.5 nm for a 40 nm film on a substrate 60 times stronger, and 169 nm for noise.
Finding every Bragg peak and masking it cannot fix this: a rule that needs all peaks found
misses the weak one.

What is done instead. The fringes of ONE film are one period 2*pi/t that runs through the
stretches OUTSIDE the film and substrate peak and between them. The spacing of two peaks and
the shape of one peak do not. So:

1. The strong peaks are found (the leading peaks of the prominence ranking, up to its last drop
   of a factor 8). The stretches that remain are the flank below the lowest peak, the flank
   above the highest, and the gap between neighbouring peaks (the whole scan when there is no
   peak); a margin around each peak is left out and each stretch is cut where its signal falls
   into the background.
2. Inside a stretch the fringe train may be only a part of it (satellites, a steep skirt, a
   noisy far end), so windows of 100 down to 25 % of the stretch at a few offsets are fitted
   and the clearest one stands for the stretch (``calc.fft_flank_fit``: a periodogram with the
   envelope projected out, checked against the positions of successive minima).
3. Stretches that count must agree with each other within their errors. One stretch alone has
   to be clearer, and another stretch with a clear but different period refuses the result.
4. A result resting on ONE stretch is refused if it equals 2*pi over the distance of two local
   maxima that are not part of an evenly spaced train (weak ones included).
5. Evenly spaced strong peaks around the main peak are superlattice satellites: the fringes
   between them are those of the whole stack, and the result says so.

Anything else is refused with "no fringes found in this range" and, when a stretch came close,
the period it saw is named as not certain (never as a result).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
from scipy.signal import find_peaks

from quantized.calc.fft_flank_fit import F_STRONG, MIN_PERIODS, Fit, fit_segment

__all__ = ["Outcome", "flank_thickness"]

_F = NDArray[np.float64]

_LOBE_GAP = 8.0
_LEAD = 15.0
_MARGIN_FWHM = 1.2
_PAIR_TOL = 0.04
_AGREE = 0.04
_F_SINGLE = 30.0  # one stretch alone has to be clearer than that
_MAX_REL_ERR_SINGLE = 0.04
_WINDOWS = (
    (1.0, 1),
    (0.7, 3),
    (0.5, 4),
    (0.35, 5),
    (0.25, 5),
)  # (fraction of the stretch, number of offsets)
_SAT_TOL = 0.06  # satellites are evenly spaced within this fraction


@dataclass
class Outcome:
    thickness_nm: float = math.nan
    error_nm: float = math.nan
    fits: list[Fit] = field(default_factory=list)  # the clearest window of every stretch
    peaks_q: list[float] = field(default_factory=list)
    why: str = ""  # refusal; "" when a thickness is reported
    note: str = ""  # a remark that goes with a reported thickness
    satellites_q: list[float] = field(default_factory=list)
    superlattice_nm: float = math.nan  # 2*pi over the satellite spacing (the bilayer period)


def _noise(sm: _F) -> float:
    d = np.diff(sm - np.median(sm))
    return float(1.4826 * np.median(np.abs(d)) / math.sqrt(2.0))


def _major_peaks(sm: _F, thr: float) -> list[int]:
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
    if last == 0 and p.size == 1:
        last = 1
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
    i = start
    while 0 <= i + step < env.size and env[i + step] > thr:
        i += step
    return i


def _satellites(q: _F, sm: _F, peaks: list[int], noise: float) -> tuple[list[float], float]:
    """Evenly spaced peaks around the main one: (their Q, the spacing). Needs at least two
    satellites on a side or one on each side, their spacing equal within ``_SAT_TOL``."""
    if not peaks:
        return [], math.nan
    main = max(peaks, key=lambda i: sm[i])
    pk, props = find_peaks(sm, prominence=12.0 * noise)
    if pk.size < 3:
        return [], math.nan
    # candidates: the most prominent maxima other than fringes, i.e. clearly above the local level
    prom = props["prominences"]
    order = np.argsort(prom)[::-1][:6]
    cand = sorted(int(pk[j]) for j in order if pk[j] != main)
    qm = float(q[main])
    best: tuple[list[float], float] = ([], math.nan)
    for a in cand:
        d = abs(float(q[a]) - qm)
        if d < 1e-9:
            continue
        sat = [float(q[b]) for b in cand if abs(abs(float(q[b]) - qm) - d) <= _SAT_TOL * d]
        both = {np.sign(s - qm) for s in sat}
        if len(sat) >= 2 and len(both) == 2 and len(sat) > len(best[0]):
            best = (sorted(sat), d)
    return best


def _windows(a: int, b: int) -> list[tuple[int, int]]:
    out = []
    n = b - a + 1
    for frac, k in _WINDOWS:
        length = int(frac * n)
        if length < 24:
            continue
        for off in np.linspace(0.0, 1.0, k) if k > 1 else [0.0]:
            s = a + int(off * (n - length))
            out.append((s, s + length - 1))
    return out


def flank_thickness(q: _F, intensity: _F, max_thickness_nm: float) -> Outcome:
    """The thickness (or a refusal) from a scan on a uniform, increasing Q grid (1/Angstrom)."""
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
        mk, _ = find_peaks(sm, prominence=6.0 * noise)
        if mk.size >= 3 and sm[mk].max() > _LEAD * float(np.median(sm[mk])):
            peaks = [int(mk[np.argmax(sm[mk])])]
    out = Outcome(peaks_q=[float(q[p]) for p in peaks])

    stretches: list[tuple[str, int, int]] = []
    if peaks:
        margins = [int(max(_MARGIN_FWHM * _fwhm_points(sm, p), 4)) for p in peaks]
        lo_edge = peaks[0] - margins[0]
        if lo_edge > 24:
            stretches.append(("low", _active(env, thr, lo_edge, -1), lo_edge))
        for j in range(len(peaks) - 1):
            a, b = peaks[j] + margins[j], peaks[j + 1] - margins[j + 1]
            if b - a >= 24:
                stretches.append(("between", a, b))
        hi_edge = peaks[-1] + margins[-1]
        if n - hi_edge > 24:
            stretches.append(("high", hi_edge, _active(env, thr, hi_edge, +1)))
    else:
        above = np.nonzero(env > thr)[0]
        if above.size >= 24:
            stretches.append(("all", int(above[0]), int(above[-1])))
    if not stretches:
        out.why = "no stretch outside the peaks with signal above the background"
        return out

    sats, spacing = _satellites(q, sm, peaks, noise)
    out.satellites_q = sats
    out.superlattice_nm = 2.0 * math.pi / spacing / 10.0 if sats else math.nan

    used: list[tuple[float, float]] = []
    for side, a, b in stretches:
        wins = _windows(a, b)
        fits: list[Fit] = []
        if (b - a + 1) >= 24:
            whole = fit_segment(q[a : b + 1], inten[a : b + 1], bg, side, max_thickness_nm)
            fits.append(whole)
        # sub-windows only when the whole stretch is not already clear and precise
        if not (fits and fits[0].ok and fits[0].witnessed and fits[0].periods >= 8):
            fits += [
                fit_segment(q[s : e + 1], inten[s : e + 1], bg, side, max_thickness_nm)
                for s, e in wins[1:]
            ]
        if not fits:
            out.fits.append(
                Fit(
                    side,
                    why="too short to hold 4 fringe periods",
                    q_lo=float(q[a]),
                    q_hi=float(q[b]),
                )
            )
            continue
        # the most precise window that passes; else the clearest one (it is named as not certain)
        best = max(fits, key=lambda f: (f.ok, -f.error_nm / f.thickness_nm if f.ok else f.f_stat))
        out.fits.append(best)
        if best.ok:
            used.append((best.q_lo, best.q_hi))

    good = [f for f in out.fits if f.ok]
    if not good:
        out.why = "no stretch shows a clear periodicity"
        return out
    t, err, why = _combine(out.fits, good)
    if why:
        out.why = why
        return out
    if len(good) < 2 and not (good[0].witnessed and good[0].minima >= 8):
        why = _pair_trap(q, sm, noise, t, err, used)
        if why:
            out.why = why
            return out
    out.thickness_nm, out.error_nm = t, err * 2.5
    if sats:
        out.note = (
            f"superlattice satellites in the range (period {out.superlattice_nm:.3g} nm); "
            "the thickness is that of the whole stack"
        )
    return out


def _combine(fits: list[Fit], good: list[Fit]) -> tuple[float, float, str]:
    if len(good) >= 2:
        ref = max(good, key=lambda f: f.f_stat)
        agree = [
            f
            for f in good
            if abs(f.thickness_nm - ref.thickness_nm)
            <= _AGREE * max(f.thickness_nm, ref.thickness_nm)
            + 2.0 * math.hypot(f.error_nm, ref.error_nm)
        ]
        if len(agree) < len(good):
            other = next(f for f in good if f not in agree)
            return (
                math.nan,
                math.nan,
                (
                    f"the stretches disagree ({ref.thickness_nm:.3g} nm and "
                    f"{other.thickness_nm:.3g} nm)"
                ),
            )
        w = np.array([1.0 / max(f.error_nm, 1e-6) ** 2 for f in good])
        t = float(np.sum(w * np.array([f.thickness_nm for f in good])) / w.sum())
        spread = max(f.thickness_nm for f in good) - min(f.thickness_nm for f in good)
        return t, max(spread / 2.0, 1.0 / math.sqrt(float(w.sum()))), ""
    f = good[0]
    for x in fits:
        if (
            x is not f
            and not x.ok
            and x.f_stat >= F_STRONG
            and x.periods >= MIN_PERIODS
            and math.isfinite(x.thickness_nm)
            and not x.why.startswith("the strongest period is at the edge")
            and abs(x.thickness_nm - f.thickness_nm) > _AGREE * f.thickness_nm
        ):
            return (
                math.nan,
                math.nan,
                (
                    f"the {x.side} stretch shows a different period (about "
                    f"{x.thickness_nm:.2g} nm against "
                    f"{f.thickness_nm:.2g} nm)"
                ),
            )
    if (
        f.f_stat < _F_SINGLE and not f.witnessed
    ) or f.error_nm > _MAX_REL_ERR_SINGLE * f.thickness_nm:
        return (
            math.nan,
            math.nan,
            "only one stretch has fringes and they are not clear enough to stand alone",
        )
    return f.thickness_nm, max(f.error_nm, 0.01 * f.thickness_nm), ""


def _pair_trap(
    q: _F, sm: _F, noise: float, t: float, err: float, used: list[tuple[float, float]]
) -> str:
    pk, _ = find_peaks(sm, prominence=6.0 * noise)
    qs = q[pk]
    free = [not any(lo <= x <= hi for lo, hi in used) for x in qs]
    for ii in range(qs.size):
        for jj in range(ii + 1, qs.size):
            if not (free[ii] or free[jj]):
                continue
            spacing = float(qs[jj] - qs[ii])
            if abs(t - 2.0 * math.pi / spacing / 10.0) > max(_PAIR_TOL * t, 2.0 * err):
                continue
            train = np.any(np.abs(qs - (qs[jj] + spacing)) < 0.2 * spacing) or np.any(
                np.abs(qs - (qs[ii] - spacing)) < 0.2 * spacing
            )
            if not train:
                return (
                    f"the period ({t:.2g} nm) equals 2*pi over the distance of two peaks, so it "
                    "may be the spacing of the peaks and not fringes"
                )
    return ""
