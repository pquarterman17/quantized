r"""Standard errors for a reflectivity fit that do not leak from an undetermined parameter.

Pure calc layer. ``fit_reflectivity`` hands over the Jacobian of the
bound-normalised free vector ``x = (p - min)/(max - min)``, so every column is
measured in units of the parameter's own allowed range.

Why a plain pseudo-inverse is not enough
----------------------------------------
Near a roughness of zero ``dR/d(roughness)`` is proportional to the roughness
(the Nevot-Croce factor is ``exp(-q^2 s^2)``), so the Jacobian column shrinks
with the value while staying above the singular-value cut. The linearised
error of that parameter then explodes (Nickelate: 2.6e4 A on a 0-30 A range)
and, through the correlation, drags the errors of the thicknesses and SLDs
that share its fringes with it (L1 thickness 6.9 A against 1.4 A with the
roughness held, and about -1/+2.5 A from the chi2 profile).

Rule (active-set, applied until nothing changes)
------------------------------------------------
* A parameter whose error, in the normalised space, exceeds ``_TOO_WIDE`` of
  its own allowed range is not determined by the data: the linearisation that
  produced the error is void, and the interval cannot lie inside the range
  the user allowed. The worst such parameter is held, the covariance is taken
  again without its column, and the test repeats (the next one may only have
  looked too wide because of the first).

A parameter on a bound keeps its column when its linearisation is sound (a
background at zero is linear in R, so its leak into the others is real) but
gets no error of its own. Measured 2026-12-20 on synthetic Nickelate fits with
known truth (80 noise copies, ``tools``-style study kept in the lane notes):
holding at-bound parameters as well under-reported the thickness errors by
13-29 % against the real scatter, this rule is within -18 % to +70 %, and the
old covariance over-reported them 1.5-3x (and 20x with a roughness near 0).

Held parameters get no error; the errors of the others are conditional on the
held ones staying where they are, which is what the profile of chi2 shows when
that parameter is fixed. A parameter whose error is legitimately large but
inside its range keeps it, so a real correlation is never removed.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from quantized.calc._bounded_lsq import pinv_covariance

__all__ = ["ReflErrors", "reflectivity_errors"]

# Normalised error (error / allowed range) above which a parameter is undetermined.
_TOO_WIDE = 1.0
_AT_BOUND = 1e-6


@dataclass
class ReflErrors:
    """``cov_x`` is the covariance in normalised units, scaled by the reduced
    objective, NaN on the rows/columns of held parameters. Flags are indexed by
    free-parameter position."""

    cov_x: NDArray[np.float64]
    at_bound: NDArray[np.bool_]
    too_wide: NDArray[np.bool_]
    degenerate: NDArray[np.bool_]
    order: list[int] = field(default_factory=list)  # too-wide holds, in the order taken

    @property
    def held(self) -> NDArray[np.bool_]:
        return np.asarray(self.at_bound | self.too_wide | self.degenerate, dtype=bool)


def reflectivity_errors(
    jac: NDArray[np.float64], x: NDArray[np.float64], reduced: float, *, degenerate_ratio: float,
) -> ReflErrors:
    n = jac.shape[1]
    at_bound = np.asarray((x < _AT_BOUND) | (x > 1 - _AT_BOUND), dtype=bool)
    too_wide = np.zeros(n, dtype=bool)
    degenerate = np.zeros(n, dtype=bool)
    order: list[int] = []
    cov = np.full((n, n), np.nan)
    while True:
        active = np.nonzero(~too_wide)[0]
        cov = np.full((n, n), np.nan)
        if not active.size:
            break
        sub, weak = pinv_covariance(jac[:, active], degenerate_ratio=degenerate_ratio,
                                    equilibrate=False)
        degenerate[:] = False
        degenerate[active[weak]] = True
        scaled = sub * reduced
        cov[np.ix_(active, active)] = scaled
        sd = np.sqrt(np.clip(np.diag(scaled), 0.0, None))
        sd[weak] = 0.0  # reported as degenerate, not as too wide
        worst = int(np.argmax(sd))
        if sd[worst] <= _TOO_WIDE:
            break
        too_wide[active[worst]] = True
        order.append(int(active[worst]))
    held = at_bound | too_wide | degenerate
    cov[held, :] = np.nan
    cov[:, held] = np.nan
    return ReflErrors(cov, at_bound, too_wide, degenerate, order)
