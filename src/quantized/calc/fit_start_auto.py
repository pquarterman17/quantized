"""A start vector whose ``None`` entries are guessed from the data being fitted.

Pure calc layer. A recorded pipeline step keeps the starts the user typed and
leaves the rest automatic (``None``), so a replay on another dataset guesses
from ITS data rather than reusing the first dataset's guess (pass 20, U3). The
app's replay does the same on the frontend (``lib/fitAutoStart.ts``).
"""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np
from numpy.typing import NDArray

from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_models import FIT_MODELS

__all__ = ["start_with_auto"]


def start_with_auto(
    model: str,
    p0: Sequence[float | None] | None,
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    lower: Sequence[float] | None,
    upper: Sequence[float] | None,
) -> list[float]:
    """``p0`` as given; a ``None`` entry from the automatic guess on ``(x, y)``,
    clipped into its bounds (the model's catalogue start where the guess is not
    finite); the whole guess when ``p0`` is ``None``."""
    if p0 is None:
        return [float(v) for v in auto_guess(model, x, y)]
    if all(v is not None for v in p0):
        return [float(v) for v in p0 if v is not None]
    guess = auto_guess(model, x, y)
    catalogue = FIT_MODELS[model]["p0"]
    out: list[float] = []
    for i, v in enumerate(p0):
        if v is not None:
            out.append(float(v))
            continue
        g = float(guess[i]) if i < len(guess) and math.isfinite(guess[i]) else float(catalogue[i])
        lo = -math.inf if lower is None else float(lower[i])
        hi = math.inf if upper is None else float(upper[i])
        out.append(min(max(g, lo), hi))
    return out
