"""The reciprocal axis' position function and tick text on export (twin of the screen's).

The screen (``lib/uplotOpts.ts``) puts the axis' LOW value at the left edge (bottom) and spaces
positions evenly in 1/x, as Origin's Reciprocal scale does (its "From" is at the left; picture:
``origin_specimens_w52/scales/y05.png``). matplotlib orders a function scale by the transformed
value, so ``f(v) = 1/v`` (decreasing) drew the HIGH value at the left, a mirror image of the
screen. ``-1/v`` is increasing and affine to ``1/v``: the same spacing, the screen's direction.
The labels follow the screen's unpadded auto rule (``autoUnpadded``): as many decimals as the
smallest gap between the drawn ticks needs, none padded (``1``, ``1.25``, ``1.67``).
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from matplotlib.ticker import Formatter
from numpy.typing import NDArray

from quantized.calc.number_pattern import decimals_for_increment

__all__ = ["ReciprocalTickLabels", "reciprocal_forward", "reciprocal_inverse"]


def reciprocal_forward(v: NDArray[np.float64] | float) -> NDArray[np.float64]:
    """``-1/v`` for ``v > 0``, else ``NaN`` (the domain the screen draws)."""
    arr = np.asarray(v, dtype=float)
    out = np.full_like(arr, np.nan)
    pos = arr > 0
    out[pos] = -1.0 / arr[pos]
    return out


def reciprocal_inverse(z: NDArray[np.float64] | float) -> NDArray[np.float64]:
    """The value at position ``z`` (``z < 0``), else ``NaN``."""
    arr = np.asarray(z, dtype=float)
    out = np.full_like(arr, np.nan)
    neg = arr < 0
    out[neg] = -1.0 / arr[neg]
    return out


class ReciprocalTickLabels(Formatter):
    """Unpadded number text with the decimals the drawn ticks' smallest gap needs."""

    def __init__(self) -> None:
        self._decimals = 0
        #: The axis' divide-by factor: the ticks arrive as positions, the text shows value / divisor.
        self.divisor = 1.0

    def set_locs(self, locs: Any) -> None:
        view = getattr(self.axis, "get_view_interval", None)
        lo, hi = sorted(float(v) for v in view()) if callable(view) else (-math.inf, math.inf)
        tol = 1e-9 * (hi - lo) if math.isfinite(hi - lo) else 0.0
        inside = (float(v) for v in locs if lo - tol <= float(v) <= hi + tol)
        shown = sorted(v / self.divisor for v in inside)  # the decimals of the text as shown
        gaps = [b - a for a, b in zip(shown, shown[1:], strict=False) if b - a > 0]
        self._decimals = decimals_for_increment(min(gaps)) if gaps else 0

    def __call__(self, x: float, pos: int | None = None) -> str:
        text = f"{x:.{self._decimals}f}"
        if "." in text:
            text = text.rstrip("0").rstrip(".")
        return "0" if text in ("-0", "") else text
