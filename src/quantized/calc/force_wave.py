"""Baseline with a sine wave: tilt plus interference fringes. Pure.

A straight line is a poor model of a baseline that carries interference
fringes (laser light scattered off the sample and the back of the lever): the
window it can be grown over stops at the first crest, and a line carried out of
a short window into the contact zone is off by the wave height there, so the
contact point and the adhesion are wrong by the same amount.

The model here is ``y = a + b x + s sin(w x) + c cos(w x)``, ``x = p - p_ref``.
It is tried only after the line, and only taken when

* the sine model fits its window to the noise, and the line either does not
  (its rms residual is well above the point noise) or was grown over less than
  70 percent of that window (it stopped at the first crest);
* the window holds at least ``MIN_PERIODS`` periods, so a one-sided rise (the
  foot of a contact) cannot pass for a wave;
* the wave is clearly there (amplitude over ``MIN_AMP_SIGMAS`` of its error).

Otherwise the straight-line result stays, and ``reason`` says why the wave
model was not used. The point noise is read from second differences, which a
slowly varying wave and a tilt hardly touch, unlike first differences.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import minimize_scalar
from scipy.signal import find_peaks, lombscargle

__all__ = ["WaveFit", "fit_line_sine", "hf_sigma2"]

MIN_PERIODS = 1.5
MIN_AMP_SIGMAS = 5.0
MIN_POINTS = 40
_CHI_OK = 1.3  # rms residual / point noise that still counts as "fits to the noise"
_CHI_LINE_BAD = 1.6
_GROWTH_BACK = 0.7  # a line window this fraction of the sine window is long enough
_PER_SAMPLE = 8.0  # shortest period, in sample steps


@dataclass(frozen=True)
class WaveFit:
    ok: bool
    i1: int = 0
    coef: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 0.0)  # a, b, s, c
    omega: float = 0.0
    omega_se: float = 0.0
    p_ref: float = 0.0
    sigma: float = float("nan")
    cov: tuple[tuple[float, ...], ...] = ()
    reason: str = ""

    @property
    def amplitude(self) -> float:
        return float(np.hypot(self.coef[2], self.coef[3]))

    @property
    def period(self) -> float:
        return float(2.0 * np.pi / self.omega) if self.omega > 0 else float("nan")


def hf_sigma2(y: NDArray[np.float64]) -> float:
    """Point noise rms from second differences (robust; tilt and slow waves drop out)."""
    if len(y) < 6:
        return float("nan")
    d = y[2:] - 2.0 * y[1:-1] + y[:-2]
    dev = np.abs(d - np.median(d))
    sig = 1.4826 * float(np.median(dev)) / np.sqrt(6.0)
    core = d[dev <= np.percentile(dev, 98)]
    rms = float(np.std(core) / np.sqrt(6.0)) if len(core) > 3 else 0.0
    return float(rms if sig < rms / 3.0 else sig)


def _design(x: NDArray[np.float64], w: float) -> NDArray[np.float64]:
    return np.column_stack([np.ones_like(x), x, np.sin(w * x), np.cos(w * x)])


def _rss(x: NDArray[np.float64], y: NDArray[np.float64], w: float) -> float:
    a = _design(x, w)
    c, *_ = np.linalg.lstsq(a, y, rcond=None)
    r = y - a @ c
    return float(r @ r)


def _best_omega(x: NDArray[np.float64], y: NDArray[np.float64], step: float) -> float | None:
    """Angular frequency of the sine that, with a line, fits ``y`` best."""
    span = float(np.ptp(x))
    if span <= 0 or step <= 0:
        return None
    w_lo = 2.0 * np.pi * MIN_PERIODS / span
    w_hi = 2.0 * np.pi / (_PER_SAMPLE * step)
    if w_hi <= w_lo * 1.2:
        return None
    grid = np.linspace(w_lo, w_hi, 500)
    slope, icpt = np.polyfit(x, y, 1)
    pg = lombscargle(x, y - (icpt + slope * x), grid)
    dw = grid[1] - grid[0]
    peaks, _ = find_peaks(pg)
    if len(peaks) == 0:
        peaks = np.array([int(np.argmax(pg))])
    best: tuple[float, float] | None = None
    for k in peaks[np.argsort(pg[peaks])[::-1][:5]]:
        lo, hi = max(w_lo, grid[k] - dw), min(w_hi, grid[k] + dw)
        r = minimize_scalar(lambda w: _rss(x, y, w), bounds=(lo, hi), method="bounded")
        if best is None or r.fun < best[0]:
            best = (float(r.fun), float(r.x))
    return None if best is None else best[1]


def _fit(
    p: NDArray[np.float64], y: NDArray[np.float64], step: float, sigma: float
) -> tuple[WaveFit, float, float] | None:
    """Sine + line on one window: (fit, chi of the sine model, chi of a plain line)."""
    ref = float(np.mean(p))
    x = p - ref
    w = _best_omega(x, y, step)
    if w is None:
        return None
    a = _design(x, w)
    c, *_ = np.linalg.lstsq(a, y, rcond=None)
    rss = float(np.sum((y - a @ c) ** 2))
    n = len(y)
    chi = float(np.sqrt(rss / max(n - 5, 1)) / sigma)
    lin = np.polyfit(x, y, 1)
    chi_line = float(np.sqrt(np.sum((y - np.polyval(lin, x)) ** 2) / max(n - 2, 1)) / sigma)
    cov = np.linalg.inv(a.T @ a) * sigma**2
    # frequency error from the curvature of rss(w): d2 rss/dw2 = 2 sigma^2 / var(w)
    h = 0.02 * w / MIN_PERIODS
    curv = (_rss(x, y, w + h) - 2.0 * rss + _rss(x, y, w - h)) / h**2
    w_se = float(np.sqrt(2.0 * sigma**2 / curv)) if curv > 0 else 0.1 * w
    fit = WaveFit(
        True, n, (float(c[0]), float(c[1]), float(c[2]), float(c[3])), w, w_se, ref, sigma,
        tuple(tuple(float(v) for v in row) for row in cov),
    )  # fmt: skip
    return fit, chi, chi_line


def _trim(p: NDArray[np.float64], y: NDArray[np.float64], fit: WaveFit, start: int) -> int:
    """First index at or after ``start`` where the data leave the model for good."""
    x = p - fit.p_ref
    model = _design(x, fit.omega) @ np.asarray(fit.coef)
    r = y - model
    w = int(max(3, min(9, len(y) // 50)))
    c = np.cumsum(np.insert(r, 0, 0.0))
    rm = (c[w:] - c[:-w]) / w
    thr = 5.0 * fit.sigma / np.sqrt(w)
    bad = np.abs(rm) > thr
    run = 0
    for j in range(max(0, start - w), len(rm)):
        run = run + 1 if bad[j] else 0
        if run >= max(3, w):
            return int(max(MIN_POINTS, j - max(3, w) + 1))
    return len(y)


def fit_line_sine(p: NDArray[np.float64], y: NDArray[np.float64], hi_line: int) -> WaveFit:
    """Tilt plus sine over the non-contact part of a far-first branch.

    ``hi_line`` is the end of the window the straight line was grown to. Returns
    ``ok=False`` with ``reason`` when the line should stay."""
    n = len(y)
    if n < 2 * MIN_POINTS or len(p) != n:
        return WaveFit(False, reason="too few points for a wave model")
    step = float(np.median(np.abs(np.diff(p))))
    for frac in np.linspace(1.0, 0.3, 15):
        e = int(frac * n)
        if e < MIN_POINTS:
            break
        sigma = hf_sigma2(y[:e])
        if not np.isfinite(sigma) or sigma <= 0:
            continue
        got = _fit(p[:e], y[:e], step, sigma)
        if got is None:
            continue
        fit, chi, chi_line = got
        if chi > _CHI_OK:
            continue
        i1 = _trim(p, y, fit, int(0.5 * e))
        again = _fit(p[:i1], y[:i1], step, sigma)
        if again is None:
            continue
        fit, chi, chi_line = again
        if chi > _CHI_OK or fit.period * MIN_PERIODS > float(np.ptp(p[:i1])):
            continue
        sd = float(np.sqrt(0.5 * (fit.cov[2][2] + fit.cov[3][3])))
        if fit.amplitude < MIN_AMP_SIGMAS * sd:
            return WaveFit(False, reason="the wave is not clearly above the noise")
        # a line that fits as long a stretch as the sine model does needs no wave
        if chi_line < _CHI_LINE_BAD and hi_line >= _GROWTH_BACK * i1:
            return WaveFit(False, reason="a straight line already fits the window")
        return fit
    return WaveFit(False, reason="no tilt-plus-sine model follows the far part of the curve")
