"""Is a reflectivity-FFT peak list one film, a superlattice, or undecided?

The MATLAB heuristic (kept as ``superlattice_mode="matlab"``) calls any three
peaks on integer harmonics of the smallest peak a superlattice. A single film
satisfies that on its own: its fringes are not pure cosines, so the FFT shows
overtones at 2t, 3t, ... of the one thickness t, and a 15 nm film was reported
as a 3-repeat bilayer 45 nm thick.

What separates them (checked against Parratt simulations in
``tests/test_refl_fft_verdict.py``):

* A single film has one fundamental, the strongest peak, and overtones above it
  that FADE with order: A(t) > A(2t) > A(3t). Nothing significant lies below it.
* A superlattice of N repeats of period L has Bragg satellites, and between
  adjacent satellites N-2 total-thickness fringes. In the FFT that is a peak at
  L, a comb of weaker peaks at kL, and a peak at the total thickness T = N*L that
  RISES back above the comb. A fading overtone series never does.

So a superlattice is claimed only on that positive evidence (a peak T that is an
integer N >= 3 times a peak L, stands above every peak between them, and the
comb itself is present: peaks near k*T/N, ``refl_fft_comb``; two peaks with a
near-integer ratio alone are what a stack of unlike layers produces by chance,
measured on the PNR6 D data, 66.9 nm = 4.25 x 15.7 nm);
a film only when the peaks are one fundamental plus fading overtones; anything
else is left undecided and no claim is made. Two repeats cannot be told from a
single film of the doubled thickness and are never claimed.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_fft_comb import has_comb

__all__ = ["judge_peaks"]

_FloatArray = NDArray[np.float64]

SIGNIFICANT = 0.25  # a peak counts when it is at least this fraction of the strongest
INT_TOL = 0.08  # T/L within 8% of an integer N (the MATLAB harmonic tolerance)
RISE = 1.0  # T must be at least as strong as every peak between L and T
MIN_REPEATS = 3
TOTAL_STRENGTH = 0.3  # the total-thickness peak is at least this fraction of the strongest peak
OVERTONE_FADE = 0.9  # each overtone is at most this fraction of the one below it
NOISE_FACTOR = 5.0  # a peak must stand this many times above the spectrum's median level
PERIOD_STRENGTH = 0.5  # the period peak is at least this fraction of the total-thickness peak


def _undecided(reason: str, n_peaks: int) -> dict[str, Any]:
    return {
        "verdict": "undetermined",
        "reason": reason,
        "labels": [""] * n_peaks,
        "film_index": None,
        "total_index": None,
        "period_index": None,
        "n_repeats": float("nan"),
    }


def judge_peaks(
    thick: _FloatArray, amp: _FloatArray, resolution_nm: float, noise_amp: float = 0.0
) -> dict[str, Any]:
    """Classify peaks (thickness nm, FFT amplitude) as ``single_film``,
    ``superlattice`` or ``undetermined``. ``resolution_nm`` is 2*pi/Q_range: no
    peak below twice it takes part (its main lobe overlaps the DC skirt)."""
    n = int(thick.size)
    if n == 0:
        return _undecided("no thickness peak was found", 0)
    a_max = float(np.max(amp))
    floor = 2.0 * resolution_nm
    usable = (thick >= floor) & (amp >= SIGNIFICANT * a_max)
    idx = np.nonzero(usable)[0]
    if idx.size == 0:
        return _undecided("no peak is both significant and above twice the Q-range resolution", n)

    # Every (period peak, total peak) pair that fits the superlattice pattern.
    totals: set[int] = set()  # indices of peaks that fit as a total thickness
    for i in idx:
        for j in idx:
            if thick[j] <= thick[i]:
                continue
            ratio = float(thick[j] / thick[i])
            n_rep = int(math.floor(ratio + 0.5))
            if n_rep < MIN_REPEATS or abs(ratio - n_rep) / n_rep >= INT_TOL:
                continue
            if amp[j] < NOISE_FACTOR * noise_amp or amp[i] < NOISE_FACTOR * noise_amp:
                continue  # indistinguishable from the spectrum's own noise level
            if amp[j] < TOTAL_STRENGTH * a_max:
                continue  # a real stack's total-thickness fringes are among the strongest
            if amp[i] < PERIOD_STRENGTH * amp[j]:
                continue  # a faint "period" under a strong total is noise, not a Bragg comb
            between = (thick > 1.4 * thick[i]) & (thick < 0.85 * thick[j])
            top = float(np.max(amp[between])) if np.any(between) else 0.0
            if top == 0.0 or amp[j] < RISE * top:
                continue
            if not has_comb(thick, amp, float(thick[j]), n_rep, resolution_nm,
                            NOISE_FACTOR * noise_amp):
                continue  # two peaks 3+ repeats apart are not a comb: chance matches
            totals.add(int(j))
    if totals:
        t_idx = min(totals, key=lambda k: float(thick[k]))
        labels = [""] * n
        labels[t_idx] = "Total thickness"
        return {
            "verdict": "superlattice",
            "reason": (
                f"the peak at {thick[t_idx]:.3g} nm stands above the comb of weaker peaks "
                "between it and a lower-order peak at 1/N of it (N >= 3): total-thickness "
                "fringes between satellites. "
                "The period and repeat count are not read from the FFT (a sublayer peak, the "
                "period and its multiples cannot be told apart); fit a layer model for them"
            ),
            "labels": labels,
            "film_index": None,
            "total_index": t_idx,
            "period_index": None,
            "n_repeats": float("nan"),
        }

    fund = int(np.argmax(amp))
    if thick[fund] < floor:
        return _undecided("the strongest peak is below twice the Q-range resolution", n)
    # One film: the strongest peak is the fundamental, nothing significant lies
    # below it, and every significant peak above it is an overtone k*t (within the
    # harmonic tolerance) whose amplitude falls with k.
    below = (thick < thick[fund]) & (amp >= SIGNIFICANT * a_max) & (thick >= floor)
    above = [int(k) for k in np.nonzero((thick > thick[fund]) & (amp >= SIGNIFICANT * a_max))[0]]
    orders = [int(math.floor(thick[k] / thick[fund] + 0.5)) for k in above]
    on_harmonic = all(
        o >= 2 and abs(thick[k] / thick[fund] - o) / o < INT_TOL
        for k, o in zip(above, orders, strict=True)
    )
    ranked = sorted(zip(orders, above, strict=True))
    contiguous = [o for o, _ in ranked] == list(range(2, 2 + len(ranked)))
    chain = [fund] + [k for _, k in ranked]
    fading = contiguous and all(
        amp[chain[m + 1]] <= OVERTONE_FADE * amp[chain[m]] for m in range(len(chain) - 1)
    )
    if not np.any(below) and on_harmonic and fading:
        labels = [""] * n
        labels[fund] = "Film"
        for k in range(n):
            if k == fund:
                continue
            order = int(math.floor(thick[k] / thick[fund] + 0.5))
            if order >= 2 and abs(thick[k] / thick[fund] - order) / order < INT_TOL:
                labels[k] = f"Overtone {order}"
        return {
            "verdict": "single_film",
            "reason": (
                "consistent with one film: a fundamental and overtones that fade with order, and "
                "no total-thickness fringes standing above a comb"
            ),
            "labels": labels,
            "film_index": fund,
            "total_index": None,
            "period_index": None,
            "n_repeats": float("nan"),
        }
    return _undecided(
        "the peaks neither fade like one film's overtones nor show total-thickness "
        "fringes standing above the comb of a superlattice; the thickness peaks are "
        "listed, no claim is made",
        n,
    )
