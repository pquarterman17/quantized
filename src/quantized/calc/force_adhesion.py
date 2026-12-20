"""Pull-off (adhesion) force and energy of a force-curve retract. Pure.

The retract is in *time* order: it starts at the maximum load and ends far from
the sample. ``f`` is the baseline-corrected force (or deflection) with positive
= repulsive, so adhesion is the depth of its deepest dip.

Fail closed, in this order, each leaving the cell empty with the reason:
a dip must be deeper than ``DETECT_SIGMAS`` times the noise (plus the slow
wave of the baseline), must have more than one point below ``-3 sigma`` and
must not be flattened at the bottom (a detector at its limit would only give a
lower bound). The error is the point noise combined with the baseline's own
uncertainty and its slow waves.

Adhesion energy is the area between the retract and the baseline in force
against separation, from the point the force turns attractive to the end of the
last dip. When the pull-off is a jump (the lever snapping free) the jump is a
straight line of slope k in that plane, so its area, F^2 / 2k, is added rather
than the trapezoid across two sampled points, which would depend on where the
samples fell.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from scipy.signal import find_peaks

__all__ = ["Adhesion", "find_adhesion"]

DETECT_SIGMAS = 5.0


@dataclass(frozen=True)
class Adhesion:
    ok: bool
    depth: float  # deepest dip below the baseline (positive), in f units
    error: float
    index: int  # row of the deepest point (retract time order)
    events: int  # separate dips deeper than the detection limit
    limit: float  # the smallest dip that would be believed
    energy: float | None  # f units x separation units
    energy_error: float | None
    jump: bool
    reason: str | None = None
    energy_reason: str | None = None


def _mean3(f: NDArray[np.float64]) -> NDArray[np.float64]:
    m = np.convolve(f, np.ones(3) / 3.0, mode="same")
    m[0], m[-1] = f[0], f[-1]
    return np.asarray(m)


def find_adhesion(
    f: NDArray[np.float64],
    sep: NDArray[np.float64] | None,
    sigma: float,
    base_se: float,
    wave: float,
    zone_end: int,
    k_over: float | None,
    saturated: bool = False,
    sigma_d: float = 0.0,
    alt_depth: float | None = None,
) -> Adhesion:
    """Adhesion of one retract.

    ``zone_end`` is the row where the far baseline window begins (the dips are
    looked for before it); ``k_over`` is the lever's spring constant in the
    units that make ``f`` per ``sep`` (force per nm), or None when unknown;
    ``sigma_d`` is the noise of the deflection in the units of ``sep``;
    ``alt_depth`` is the depth against the other sweep's baseline, when there is one."""
    n = len(f)
    zone = f[: max(3, min(n, zone_end))]
    sig_eff = float(np.sqrt(sigma**2 + base_se**2))
    limit = DETECT_SIGMAS * sig_eff + 3.0 * wave
    i_min = int(np.argmin(zone))
    depth = float(-zone[i_min])
    no = Adhesion(False, depth, sig_eff, i_min, 0, limit, None, None, False)
    if saturated:
        return _reason(
            no,
            "the detector is flat at the bottom of the pull-off: the adhesion is larger "
            "than it can show",
        )
    if not depth > limit:
        return _reason(
            no,
            f"no pull-off above the noise (the deepest dip, {depth:.3g}, is not deeper "
            f"than {limit:.3g})",
        )
    if int(np.count_nonzero(zone < -3.0 * sigma)) < 2:
        return _reason(no, "a single point dips below the baseline: a noise spike, not a pull-off")
    sm = _mean3(zone)
    prom = max(
        DETECT_SIGMAS * sig_eff / 1.7, 0.1 * depth, 1e-300
    )  # a rupture is a real fraction of the deepest
    peaks, _ = find_peaks(-sm, prominence=prom)
    events = int(sum(1 for q in peaks if -sm[q] > limit / 1.7))
    events = max(events, 1)
    # A rupture (the next sample is back near the baseline) happens somewhere between two
    # samples: the true bottom lies below the sampled one by a uniform part of the last step
    # down. Take half of it and
    # carry the rest as an error; a rounded minimum has no such step to speak of.
    step = max(float(zone[i_min - 1] - zone[i_min]), 0.0) if i_min > 0 else 0.0
    ruptured = i_min + 1 < len(f) and float(f[i_min + 1] - f[i_min]) >= 0.5 * depth
    if ruptured:
        depth += 0.5 * step
        samp = step / np.sqrt(12.0)
    else:
        samp = 0.5 * step
    # the other sweep's baseline gives another depth when the two far ends disagree: half the gap
    other = 0.5 * abs(depth - alt_depth) if alt_depth is not None else 0.0
    err = float(np.sqrt(sig_eff**2 + wave**2 + samp**2 + other**2))
    energy = None
    e_err = None
    why = None
    jump = False
    if sep is None:
        why = "no separation (the axis is not in nm or the contact point is missing)"
    else:
        energy, e_err, jump, why = _energy(
            f, sep, sm, sigma, base_se, zone_end, k_over, sigma_d, wave, depth
        )
    return Adhesion(True, depth, err, i_min, events, limit, energy, e_err, jump, None, why)


def _energy(
    f: NDArray[np.float64],
    sep: NDArray[np.float64],
    sm: NDArray[np.float64],
    sigma: float,
    base_se: float,
    zone_end: int,
    k_over: float | None,
    sigma_d: float,
    wave: float,
    depth: float,
) -> tuple[float | None, float | None, bool, str | None]:
    below = np.flatnonzero(sm < 0)
    if len(below) == 0:
        return None, None, False, "the force never turns attractive"
    i_zc = int(below[0])
    sig2 = 2.0 * np.sqrt(sigma**2 + base_se**2)
    thr = max(
        sig2, 0.05 * depth
    )  # a dip under 5 percent of the deepest adds nothing worth the noise it brings
    deep = np.flatnonzero(sm[: max(3, min(len(sm), zone_end))] < -thr)
    if len(deep) == 0:
        return None, None, False, "no dip deeper than twice the noise"
    i_end = int(deep[-1])
    # the smoothed series spreads a one-sample rupture over its neighbours: step back to
    # the raw sample
    while i_end > i_zc and f[i_end] >= -thr:
        i_end -= 1
    if i_end < i_zc:
        return None, None, False, "the attractive part is not resolved"
    ff = f[i_zc : i_end + 1]
    dd = sep[i_zc : i_end + 1]
    area = float(-np.sum(0.5 * (ff[1:] + ff[:-1]) * np.diff(dd))) if len(ff) > 1 else 0.0
    jump = False
    jump_err = 0.0
    if i_end + 1 < len(f):
        step = float(f[i_end + 1] - f[i_end])
        if step >= 0.5 * -f[i_end] and -f[i_end] > 0:
            if k_over is None or not k_over > 0:
                return (
                    None,
                    None,
                    True,
                    "the pull-off is a jump and the spring constant is unknown, "
                    "so its area cannot be placed",
                )
            rate = max(float(f[i_end - 1] - f[i_end]), 0.0) if i_end > 0 else 0.0
            f_off = -f[i_end] + 0.5 * rate  # where the lever really let go (see find_adhesion)
            area += 0.5 * f_off**2 / k_over
            jump = True
            jump_err = (
                f_off / k_over * float(np.sqrt(sigma**2 + base_se**2 + wave**2 + rate**2 / 12.0))
            )
    span = float(np.sqrt(np.sum(np.diff(dd) ** 2))) if len(dd) > 1 else 0.0
    total = float(abs(dd[-1] - dd[0])) if len(dd) > 1 else 0.0
    # the noise of d sits in both the force and the separation: it leaves a term
    # (force at the end) x (noise of D)
    e_err = float(
        np.sqrt(
            (sigma * span) ** 2
            + (base_se * total) ** 2
            + (wave * total) ** 2
            + (abs(f[i_end]) * sigma_d) ** 2
            + jump_err**2
        )
    )
    return area, e_err, jump, None


def _reason(a: Adhesion, why: str) -> Adhesion:
    return Adhesion(False, a.depth, a.error, a.index, a.events, a.limit, None, None, False, why)
