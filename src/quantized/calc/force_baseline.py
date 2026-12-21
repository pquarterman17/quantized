"""Straight-line baseline of a force-curve branch, and its noise. Pure.

Works on a branch in *far-first* order: ``p`` is the proximity coordinate
(nm, larger = nearer the sample), ``y`` the deflection (volts or nm) from the
far end toward the sample. For a retract that is the time order reversed.

The baseline is a line on the part of the curve where the tip is not touching
and not yet attracted. The part is found automatically (a window grown from the
far end until the deflection leaves the line for good) or set by hand as a
range of p. Three numbers come with it: the point-to-point noise ``sigma``
(from first differences, so slow drift and waves do not inflate it), the
residual rms about the line, and the rms of the *slow* component of the
residual, ``wave``, which is what interference fringes and drift look like.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from quantized.calc import force_wave

__all__ = ["Baseline", "fit_baseline", "hf_sigma"]

#: Fewest points a baseline window may hold.
MIN_POINTS = 10
_START_FRACTION = 0.15
_DEPART_SIGMAS = 5.0


@dataclass(frozen=True)
class Baseline:
    """The line ``y = intercept + slope * (p - p_ref)`` and what it was fitted on.

    ``i0``/``i1`` are indices (far-first order, stop exclusive) of the window;
    ``cov`` is the 2x2 covariance of (intercept, slope) from the point noise.
    """

    ok: bool
    mode: str  # auto | window | off
    slope: float
    intercept: float
    p_ref: float
    i0: int
    i1: int
    sigma: float
    rms: float
    wave: float
    cov: tuple[float, float, float]  # var(intercept), cov, var(slope)
    reason: str | None = None
    # tilt plus sine (force_wave): omega > 0 adds sin_c sin(omega dp) + cos_c cos(omega dp)
    omega: float = 0.0
    sin_c: float = 0.0
    cos_c: float = 0.0
    omega_se: float = 0.0
    cov4: tuple[tuple[float, ...], ...] = ()  # 4x4 covariance of (a, b, sin, cos)
    kept: str | None = None  # why the straight line stayed when a wave model was tried

    def at(self, p: NDArray[np.float64] | float) -> NDArray[np.float64]:
        dp = np.asarray(p, dtype=float) - self.p_ref
        y = self.intercept + self.slope * dp
        if self.omega > 0:
            y = y + self.sin_c * np.sin(self.omega * dp) + self.cos_c * np.cos(self.omega * dp)
        return np.asarray(y)

    def se_at(self, p: float) -> float:
        dp = p - self.p_ref
        if self.omega > 0 and self.cov4:
            g = np.array([1.0, dp, np.sin(self.omega * dp), np.cos(self.omega * dp)])
            v = float(g @ np.asarray(self.cov4) @ g)
            dw = dp * (self.sin_c * np.cos(self.omega * dp) - self.cos_c * np.sin(self.omega * dp))
            return float(np.sqrt(max(v + (dw * self.omega_se) ** 2, 0.0)))
        v = self.cov[0] + 2 * dp * self.cov[1] + dp * dp * self.cov[2]
        return float(np.sqrt(max(v, 0.0)))

    @property
    def wave_amplitude(self) -> float:
        return float(np.hypot(self.sin_c, self.cos_c)) if self.omega > 0 else 0.0

    @property
    def wave_period(self) -> float:
        return float(2.0 * np.pi / self.omega) if self.omega > 0 else float("nan")


def hf_sigma(resid: NDArray[np.float64]) -> float:
    """Point-to-point noise rms of ``resid`` (robust, from first differences).

    The median absolute deviation of the differences is the usual robust scale,
    but on quantised data (an ADC step is much larger than the analogue noise)
    most differences are zero and it collapses toward nothing, which would make
    every later threshold meaninglessly tight. When it falls under a third of
    the rms of the central 98 percent of the differences, that rms is used."""
    if len(resid) < 4:
        return float("nan")
    d = np.diff(resid)
    dev = np.abs(d - np.median(d))
    mad = float(np.median(dev))
    sig = 1.4826 * mad / np.sqrt(2.0)
    core = d[dev <= np.percentile(dev, 98)]
    rms = float(np.std(core) / np.sqrt(2.0)) if len(core) > 3 else 0.0
    if sig < rms / 3.0:
        sig = rms
    return float(sig)


def _running_mean(r: NDArray[np.float64], w: int) -> NDArray[np.float64]:
    c = np.cumsum(np.insert(r, 0, 0.0))
    return np.asarray((c[w:] - c[:-w]) / w)


def _line(p: NDArray[np.float64], y: NDArray[np.float64]) -> tuple[float, float, float]:
    ref = float(np.mean(p))
    slope, icpt = np.polyfit(p - ref, y, 1)
    return float(slope), float(icpt), ref


def _grow(p: NDArray[np.float64], y: NDArray[np.float64], start: int, floor: float) -> int:
    """Grow a window from the far end until the deflection leaves its line for good.

    The departure level is the larger of five point-noise sigmas of a running
    mean, three times the slow wiggle already inside the window, and ``floor``."""
    n = len(y)
    w = int(max(3, min(9, n // 50)))
    hi = start
    for _ in range(4):
        slope, icpt, ref = _line(p[:hi], y[:hi])
        resid = y - (icpt + slope * (p - ref))
        sig = hf_sigma(resid[:hi])
        if not np.isfinite(sig) or sig <= 0:
            return hi
        rm = _running_mean(resid, w)
        inside = rm[: max(1, hi - w + 1)]
        thr = max(
            _DEPART_SIGMAS * sig / np.sqrt(w), 3.0 * float(np.sqrt(np.mean(inside**2))), floor
        )
        bad = np.abs(rm) > thr
        need = max(3, w)
        new_hi = n
        run = 0
        for j in range(hi - w + 1 if hi > w else 0, len(rm)):
            run = run + 1 if bad[j] else 0
            if run >= need:
                new_hi = j - need + 1
                break
        new_hi = int(max(MIN_POINTS, min(n, new_hi)))
        if new_hi == hi:
            break
        hi = new_hi
    return hi


def _slow_rms(p: NDArray[np.float64], y: NDArray[np.float64]) -> tuple[float, float]:
    """(point noise, rms of the slow wiggle) of ``y`` about its straight line."""
    slope, icpt, ref = _line(p, y)
    resid = y - (icpt + slope * (p - ref))
    sig = hf_sigma(resid)
    w = int(max(3, min(9, len(resid) // 5)))
    rm = _running_mean(resid, w)
    wave2 = float(np.mean(rm**2)) - (sig**2) / w
    return sig, float(np.sqrt(wave2)) if wave2 > 0 else 0.0


def oscillates(p: NDArray[np.float64], y: NDArray[np.float64]) -> bool:
    """True when ``y`` wanders about its straight line with at least two clear
    sign changes of the smoothed residual: a wave, not the one-sided tail a
    contact rise leaves at the end of a window."""
    slope, icpt, ref = _line(p, y)
    resid = y - (icpt + slope * (p - ref))
    sig = hf_sigma(resid)
    w = int(max(3, len(resid) // 20))
    if not np.isfinite(sig) or len(resid) < 3 * w:
        return False
    rm = _running_mean(resid, w)
    dead = 3.0 * sig / np.sqrt(w)
    state, changes = 0, 0
    for v in rm:
        cur = 1 if v > dead else -1 if v < -dead else 0
        if cur and cur != state:
            changes += 1 if state else 0
            state = cur
    return changes >= 2


def _auto_window(p: NDArray[np.float64], y: NDArray[np.float64]) -> int:
    """End index (exclusive) of the non-contact window grown from the far end.

    First with the tight level. A wave on the baseline (interference fringes)
    stops that growth at the first crest, leaving a short window that says
    nothing about the waves. So a trial growth with a floor of 20 percent of the
    curve's largest excursion is made; if its first 70 percent oscillates, the
    wave height is read from that part and the window regrown with a floor of
    twice that height (a window that only leans into the contact does not
    oscillate, so a clean curve keeps its tight window)."""
    n = len(y)
    w = int(max(3, min(9, n // 50)))
    start = int(min(n, max(MIN_POINTS, round(_START_FRACTION * n))))
    hi_tight = _grow(p, y, start, 0.0)
    excursion = float(np.max(np.abs(y - np.median(y[:start]))))
    trial = _grow(p, y, start, 0.2 * excursion)
    if trial <= 1.3 * hi_tight:
        return hi_tight
    core = int(0.7 * trial)
    if core < MIN_POINTS or not oscillates(p[:core], y[:core]):
        return hi_tight
    slope, icpt, ref = _line(p[:core], y[:core])
    resid = y[:core] - (icpt + slope * (p[:core] - ref))
    height = float(np.max(np.abs(_running_mean(resid, w))))
    hi = _grow(p, y, core, 2.0 * height)
    hi = hi - max(3, w)
    return hi if hi > hi_tight and hi >= MIN_POINTS else hi_tight


def fit_baseline(
    p: NDArray[np.float64],
    y: NDArray[np.float64],
    mode: str = "auto",
    window: tuple[float, float] | None = None,
    wave_model: bool = True,
) -> Baseline:
    """Fit the baseline of one far-first branch.

    ``mode`` is ``auto``, ``window`` (``window`` = (p_low, p_high) in nm) or
    ``off`` (a flat zero line, nothing fitted)."""
    n = len(y)
    kept: str | None = None
    empty = Baseline(
        False, mode, 0.0, 0.0, 0.0, 0, 0, float("nan"), float("nan"), 0.0, (0.0, 0.0, 0.0)
    )
    if mode == "off":
        return Baseline(
            True,
            "off",
            0.0,
            0.0,
            float(np.mean(p)),
            0,
            0,
            hf_sigma(y),
            float("nan"),
            0.0,
            (0.0, 0.0, 0.0),
        )
    if n < MIN_POINTS:
        return _with_reason(empty, "too few points for a baseline")
    if mode == "window":
        if window is None:
            return _with_reason(empty, "no baseline range given")
        lo, hi_p = min(window), max(window)
        idx = np.flatnonzero((p >= lo) & (p <= hi_p))
        if len(idx) < MIN_POINTS:
            return _with_reason(empty, f"the chosen baseline range holds only {len(idx)} points")
        i0, i1 = int(idx[0]), int(idx[-1]) + 1
        sel = idx
    else:
        i0, i1 = 0, _auto_window(p, y)
        sel = np.arange(i0, i1)
        if len(sel) < MIN_POINTS:
            return _with_reason(empty, "no flat far part found for a baseline")
        if wave_model:
            wf = force_wave.fit_line_sine(p, y, i1)
            if wf.ok:
                return _from_wave(p, y, wf)
            kept = wf.reason
    pw, yw = p[sel], y[sel]
    slope, icpt, ref = _line(pw, yw)
    resid = yw - (icpt + slope * (pw - ref))
    sig = hf_sigma(resid)
    rms = float(np.sqrt(np.mean(resid**2)))
    w = int(max(3, min(9, len(resid) // 5)))
    rm = _running_mean(resid, w)
    wave2 = float(np.mean(rm**2)) - (sig**2) / w
    wave = float(np.sqrt(wave2)) if wave2 > 0 else 0.0
    x = pw - ref
    sxx = float(np.sum(x * x))
    var_i = sig**2 / len(pw)
    var_s = sig**2 / sxx if sxx > 0 else 0.0
    return Baseline(
        True, mode, slope, icpt, ref, i0, i1, sig, rms, wave, (var_i, 0.0, var_s), kept=kept
    )


def _from_wave(p: NDArray[np.float64], y: NDArray[np.float64], wf: force_wave.WaveFit) -> Baseline:
    """A tilt-plus-sine baseline from a accepted wave fit."""
    a, b, s_c, c_c = wf.coef
    x = p[: wf.i1] - wf.p_ref
    resid = y[: wf.i1] - (a + b * x + s_c * np.sin(wf.omega * x) + c_c * np.cos(wf.omega * x))
    rms = float(np.sqrt(np.mean(resid**2)))
    return Baseline(
        True, "auto", b, a, wf.p_ref, 0, wf.i1, wf.sigma, rms, 0.0,
        (wf.cov[0][0], wf.cov[0][1], wf.cov[1][1]),
        None, wf.omega, s_c, c_c, wf.omega_se, wf.cov,
    )  # fmt: skip


def _with_reason(b: Baseline, reason: str) -> Baseline:
    return Baseline(
        False, b.mode, 0.0, 0.0, 0.0, 0, 0, float("nan"), float("nan"), 0.0, (0.0, 0.0, 0.0), reason
    )
