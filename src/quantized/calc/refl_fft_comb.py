"""Is the comb of a superlattice present among the FFT peaks?

N repeats of period L give peaks at L, 2L, 3L, ... below the total thickness
T = N*L. A pair of peaks with a near-integer ratio is not enough evidence: a
stack of unlike layers has peaks at every sum of consecutive layers, and with
a coarse Q range (position uncertainty about the Q-range resolution) some pair
always lands within a few percent of an integer. The measured PNR6 D data (8
unlike layers, 66.9 nm total) matched as 4 x 15.7 nm. A real comb also puts
peaks at k*T/N for k = 2 .. N-1; this counts them.

The period is taken as T/N rather than the period peak itself, whose position
is the least certain of the pair (simulated 6 nm period: peak at 7.0 nm, comb at
12.8, 19.0, 25.0, 30.9 nm, i.e. 6.0 nm spacing).
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

__all__ = ["has_comb"]

TOL_FRACTION = 0.15  # of the period; never below one Q-range resolution
MIN_ORDERS = 2  # orders k = 2 .. N-1 that must carry a peak (N-2 when N = 3)


def has_comb(
    thick: NDArray[np.float64], amp: NDArray[np.float64], total: float, n_rep: int,
    resolution_nm: float, min_amp: float,
) -> bool:
    """True when, for N = ``n_rep`` or a neighbour (the period peak's own position is
    uncertain by about a resolution, so the pair fixes N only to within one), at
    least ``min(2, N-2)`` of the orders k = 2 .. N-1 have a peak of amplitude
    ``min_amp`` or more within the tolerance of k*total/N, and the period is at
    least twice the resolution (below that every position matches).

    Measured 2026-12-20 on simulated stacks (random unlike-layer stacks, and true
    superlattices of 3-15 repeats; fine Q grid 0.01-0.30 x 600 points): the pair
    rule alone called 26 % of the unlike stacks a superlattice; with this comb at
    5x the spectrum's median level 6 % (3.6 % if N were exact, which loses the
    simulated 6 nm x 10 repeat case), while 22 of 34 true superlattices stay
    recognised (27 of 34 without it). Refusing a true superlattice leaves it
    undetermined, which is honest; a false claim is not. The few that still pass
    are stacks with near-equal layers, which are bilayer-like."""
    for n in (n_rep - 1, n_rep, n_rep + 1):
        if n < 3:
            continue
        period = total / n
        if period < 2.0 * resolution_nm:
            continue
        tol = max(resolution_nm, TOL_FRACTION * period)
        found = sum(
            1 for k in range(2, n)
            if np.any((np.abs(thick - k * period) <= tol) & (amp >= min_amp)
                      & (thick < 0.9 * total))
        )
        if found >= min(MIN_ORDERS, n - 2):
            return True
    return False
