"""The fringe signal and the peak choice of the XRD film-thickness FFT.

A film peak with Laue fringes is a sum of lobes, not a sinusoid: a window that
holds a Bragg peak (the film's, and usually the substrate's too) puts almost all
of the intensity into a few lobes, and a plain mean-subtracted FFT then reports
the lobes' own shape. Two ways this went wrong with no warning: the distance
between the film and the substrate peak came out as "the thickness" (6.9 nm for
a 93 nm and a 206 nm film alike), and a pure noise floor gave 169 nm.

What is done instead:

1. The scan is cut to where it rises clearly above its own background.
2. Each Bragg peak (a lobe at least 8 times more prominent than the strongest
   fringe) is found, and ``log10(I) + log10(d^2 + w^2)`` is formed, with ``d`` the
   distance to the nearest lobe and ``w`` its half width. A lobe's envelope falls
   as ``1/d^2`` (sinc^2 for a film, a Lorentzian tail for a substrate), so what is
   left is the fringe pattern itself, a periodic signal of period 2*pi/t.
3. A low-order polynomial and a slow Gaussian are taken out, then the usual
   window and zero-padded FFT.

A thickness is reported only when its peak is clearly above the spectrum around
it and at least ``MIN_PERIODS`` fringe periods fit into the (cut) range; the
strongest periodicity of a window shorter than that cannot be told from the
envelope. A periodicity equal to the spacing of two Bragg peaks is refused too.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
from scipy.signal import find_peaks

__all__ = [
    "FringeSignal",
    "MIN_PEAK_TO_FLOOR",
    "MIN_PERIODS",
    "check_persistence",
    "fringe_signal",
    "pick_peak",
]

_FloatArray = NDArray[np.float64]

MIN_PERIODS = 4.0  # fringe periods that must fit into the analysed range
MIN_PEAK_TO_FLOOR = 7.0  # FFT peak over the median of the searched spectrum
_SMOOTH = 1.0  # points of Gaussian smoothing before peak finding
_MAX_Q_SPAN = 2.0  # 1/Angstrom; wider holds unrelated reflections, whose spacings fake a thickness
_LOBE_GAP = 8.0  # a Bragg lobe is this many times more prominent than the next peak
_PAIR_TOL = 0.03  # a thickness this close to k * 2*pi/(peak spacing) is the spacing, not a film
_HALF_RATIO = 3.0  # each half of the range must show the period this much over its own median
_PAIR_ORDERS = 6  # a pair of strong peaks modulates the spectrum as a comb of k = 1, 2, 3 ...


@dataclass(frozen=True)
class FringeSignal:
    q: _FloatArray  # uniform Q grid actually analysed (1/Angstrom)
    s: _FloatArray  # flattened, detrended fringe signal on that grid
    bragg_q: list[float]  # Q of the Bragg lobes taken out of the envelope
    major_q: list[float]  # Q of the strongest peaks (their spacing makes a spectral comb)


def _lobes(sm: _FloatArray, floor: float, gap: float = 8.0) -> list[int]:
    """Indices of the Bragg lobes: the leading peaks that are >= ``_LOBE_GAP`` times
    more prominent than the next one (and clearly above the noise floor)."""
    pk, props = find_peaks(sm, prominence=0.0)
    if pk.size == 0:
        return []
    prom = props["prominences"]
    order = np.argsort(prom)[::-1][:8]
    p = prom[order]
    for i in range(p.size - 1):
        if p[i] / max(float(p[i + 1]), 1e-300) >= gap:
            return [int(pk[j]) for j in order[: i + 1] if prom[j] > floor]
    return []


def _major_peaks(q: _FloatArray, sm: _FloatArray, floor: float) -> list[float]:
    """Q of the distinct strong peaks (up to 5): taller than the noise floor, and each
    at least 3 times more prominent than the next weaker one in the ranking."""
    return [float(q[i]) for i in _lobes(sm, floor, 3.0)][:5]


def _half_width(sm: _FloatArray, i0: int) -> int:
    """Points above half maximum around ``i0`` (the lobe's full width at half maximum)."""
    half = sm[i0] / 2.0
    a = b = i0
    while a > 0 and sm[a - 1] >= half:
        a -= 1
    while b < sm.size - 1 and sm[b + 1] >= half:
        b += 1
    return b - a + 1


def fringe_signal(q: _FloatArray, intensity: _FloatArray) -> FringeSignal:
    """The envelope-free fringe signal of a scan on a uniform, increasing Q grid.
    Raises ValueError when nothing rises above the background."""
    n = q.size
    dq = float(q[1] - q[0])
    if float(q[-1] - q[0]) > _MAX_Q_SPAN:
        raise ValueError(
            f"no fringes found in this range: it spans {q[-1] - q[0]:.2f} 1/Angstrom of Q "
            f"(more than {_MAX_Q_SPAN:g}), which holds several unrelated reflections; their "
            "spacings give periodicities that are not a film thickness. Choose a range of a few "
            "degrees around one film peak."
        )
    inten = np.maximum(intensity, 0.0)
    sm = gaussian_filter1d(inten, _SMOOTH)
    bg = float(np.percentile(sm, 20))
    noise = float(1.4826 * np.median(np.abs(np.diff(sm - np.median(sm)))) / math.sqrt(2.0))
    thr = bg + max(2.0 * bg, 12.0 * noise)
    env = maximum_filter1d(sm, max(int(0.02 * n), 5))
    above = np.nonzero(env > thr)[0]
    if above.size >= 10:  # a peak stands out of a background: analyse where it does
        a, b = int(above[0]), int(above[-1]) + 1
        q, inten, sm = q[a:b], inten[a:b], sm[a:b]
    n = q.size
    lobes = _lobes(sm, thr - bg)
    floor = bg if bg > 0 else float(np.min(inten[inten > 0])) if np.any(inten > 0) else 1.0
    s = np.log10(np.maximum(inten, floor))
    if lobes:
        dist2 = np.stack(
            [(q - q[i]) ** 2 + (max(_half_width(sm, i) / 2.0, 1.0) * dq) ** 2 for i in lobes]
        )
        s = s + np.log10(dist2.min(axis=0))
    x = np.linspace(-1.0, 1.0, n)
    s = s - np.polyval(np.polyfit(x, s, min(3, n // 5)), x)
    s = s - gaussian_filter1d(s, 0.04 * n, mode="nearest")
    return FringeSignal(
        q=q,
        s=np.asarray(s, dtype=float),
        bragg_q=[float(q[i]) for i in lobes],
        major_q=_major_peaks(q, sm, thr - bg),
    )


def pick_peak(
    f: _FloatArray,
    thickness_nm: _FloatArray,
    q_range: float,
    top_nm: float,
    major_q: list[float],
) -> tuple[int, float]:
    """Index of the thickness peak in the spectrum ``f`` and its height over the
    median of the searched spectrum. Raises ValueError, in plain words, when there
    is no peak to report. ``q_range`` is the analysed Q span, ``top_nm`` the
    largest thickness searched, ``major_q`` the Q of the strongest peaks."""
    lo_nm = 2.0 * math.pi / q_range / 10.0
    start = MIN_PERIODS * lo_nm
    band = (thickness_nm >= start) & (thickness_nm <= top_nm)
    if int(band.sum()) < 5:
        raise ValueError(
            f"no fringes found in this range: fewer than {MIN_PERIODS:g} fringe periods of "
            f"anything up to {top_nm:.3g} nm fit into the analysed range (the shortest "
            f"thickness that can be told from the envelope is {start:.3g} nm). Widen the range."
        )
    inside = np.nonzero(band)[0]
    pk = int(inside[np.argmax(f[inside])])
    ratio = float(f[pk] / max(float(np.median(f[inside])), 1e-300))
    wide = np.nonzero((thickness_nm >= 1.5 * lo_nm) & (thickness_nm <= top_nm))[0]
    pk_wide = int(wide[np.argmax(f[wide])])
    if thickness_nm[pk_wide] < start and f[pk_wide] > 1.2 * f[pk]:
        raise ValueError(
            "no fringes found in this range: the strongest periodicity "
            f"({thickness_nm[pk_wide]:.3g} nm) is shorter than {MIN_PERIODS:g} fringe periods of "
            f"the analysed range ({start:.3g} nm), so it cannot be told from the peak shapes. "
            "Nothing was reported."
        )
    if pk in (int(inside[0]), int(inside[-1])):
        raise ValueError(
            f"no fringes found in this range: the strongest peak ({thickness_nm[pk]:.3g} nm) lies "
            "at the edge of what the range can resolve (the lowest resolvable thickness is "
            f"2*pi/Q_range = {lo_nm:.3g} nm). Nothing was reported."
        )
    if ratio < MIN_PEAK_TO_FLOOR:
        raise ValueError(
            "no fringes found in this range: the strongest peak "
            f"({thickness_nm[pk]:.3g} nm) is only {ratio:.1f} times the spectrum around it "
            f"(at least {MIN_PEAK_TO_FLOOR:g} is required). Nothing was reported."
        )
    t_nm = float(thickness_nm[pk])
    sub, _ = find_peaks(np.where(band & (thickness_nm < t_nm / 1.8), f, 0.0))
    for j in sub:
        k = round(t_nm / float(thickness_nm[j]))
        if f[j] >= 0.5 * f[pk] and k == 2 and abs(t_nm - k * float(thickness_nm[j])) <= 0.04 * t_nm:
            raise ValueError(
                f"no fringes found in this range: the strongest periodicity ({t_nm:.3g} nm) is "
                f"double a strong one at {thickness_nm[j]:.3g} nm: a comb like that "
                "comes from evenly spaced peaks (satellites of a superlattice, two reflections), "
                "not from fringes of one film. Nothing was reported."
            )
    for i, qi in enumerate(major_q):
        for qj in major_q[i + 1 :]:
            spacing_nm = 2.0 * math.pi / abs(qj - qi) / 10.0
            for k in range(1, _PAIR_ORDERS + 1):
                if abs(t_nm - k * spacing_nm) <= _PAIR_TOL * t_nm:
                    raise ValueError(
                        f"no fringes found in this range: the strongest periodicity ({t_nm:.3g} nm)"
                        " equals 2*pi over the distance between two strong peaks in the window"
                        " (or a multiple of it), which is not a film thickness. Use the fringe"
                        " region on one side of a peak."
                    )
    return pk, ratio


def check_persistence(sig: FringeSignal, t_nm: float) -> None:
    """Fringes run through the range; the beat of two peaks or the shape of one
    lives in one place. The period must show up, on its own, in each half of the
    analysed range (a period of fewer than 2 repeats per half is not checked)."""
    n = sig.q.size
    dq = float(sig.q[1] - sig.q[0])
    for part in (sig.s[: n // 2], sig.s[n // 2 :]):
        m = part.size
        if t_nm * 10.0 * m * dq / (2.0 * math.pi) < 2.0:
            continue
        nf = 1 << (4 * m - 1).bit_length()
        w = 0.5 * (1.0 - np.cos(2.0 * math.pi * np.arange(m) / (m - 1)))
        mag = np.abs(np.fft.fft((part - part.mean()) * w, nf))[: nf // 2]
        t_axis = 2.0 * math.pi * np.arange(nf // 2) / (nf * dq) / 10.0
        near = (t_axis >= 0.85 * t_nm) & (t_axis <= 1.15 * t_nm)
        band = t_axis >= MIN_PERIODS / 2 * 2.0 * math.pi / (m * dq) / 10.0
        if not near.any() or float(mag[near].max()) < _HALF_RATIO * float(np.median(mag[band])):
            raise ValueError(
                f"no fringes found in this range: a period of {t_nm:.3g} nm is not present "
                "through the whole range (only in a part of it, as the shape of one peak or "
                "the spacing of two does). Nothing was reported."
            )
