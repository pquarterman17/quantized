r"""Where the reflectivity of a stack stops being smooth: the Q of its critical edges.

Pure calc layer. ``R(Q)`` of a layer stack is an analytic function of Q except where the
wave number ``kz_j = sqrt(Q^2/4 - 4 pi (rho_j - rho_0))`` (``rho_0``: the incident medium, in
which Q is measured) of a layer that enters ODD vanishes: the substrate (always), and an inner
layer only through the roughness of its interfaces (its thickness enters through
``cos(kz d)`` and ``sin(kz d)/kz``, even in ``kz``). There ``R`` falls like the square root
of the distance from the edge, ``Q_j = 2 sqrt(4 pi (rho_j - rho_0))``; for a magnetic layer
once per spin, ``rho_j +- m_j``. The incident medium has no edge of its own. Q = 0 is one more
(the curve is even in Q and has a kink there when the substrate does not reflect totally).

These Q are continuous functions of the model values, so a grid anchored at them
(``calc.refl_quad``) moves smoothly with a fitted value: the averaged curve has no jumps for a
finite-difference slope to trip on, which a grid placed by looking at the curve cannot give.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import ArrayLike, NDArray

__all__ = ["MAX_EDGES", "branch_points"]

#: A stack with more distinct edges than this (a graded layer written out in slices) is
#: left to the curve-driven refinement.
MAX_EDGES = 200
_FOUR_PI = 4.0 * np.pi


def branch_points(rows: ArrayLike, msld: ArrayLike | None = None
                  ) -> tuple[NDArray[np.float64], NDArray[np.float64]] | None:
    """Q of every edge ``rows`` ((M, 4): thickness, SLD, imaginary SLD, roughness of the
    interface above) can show, sorted, with 0; None when there are too many to anchor."""
    lay = np.asarray(rows, dtype=float)
    n = lay.shape[0]
    rough = lay[:, 3]
    m = np.zeros(n) if msld is None else np.abs(np.broadcast_to(np.asarray(msld, float), (n,)))
    sig_in = np.concatenate([[0.0], rough[1:]])  # interface above each row
    sig_below = np.concatenate([rough[1:], [0.0]])  # interface below each row
    ends = (np.arange(n) == 0) | (np.arange(n) == n - 1)
    weak = (sig_in > 0) | (sig_below > 0)
    main_pts: list[float] = [0.0]
    weak_pts: list[float] = []
    for j in np.flatnonzero(ends | weak):
        for s in (m[j], -m[j]) if m[j] > 0 else (0.0,):
            rho = lay[j, 1] + s - lay[0, 1]  # relative to the incident medium
            if rho > 0:
                (main_pts if ends[j] else weak_pts).append(2.0 * float(np.sqrt(_FOUR_PI * rho)))
    both = (np.unique(main_pts), np.unique(weak_pts))
    return both if both[0].size + both[1].size <= MAX_EDGES else None
