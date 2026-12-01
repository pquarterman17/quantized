"""Explicit bin width (and start) for the marginal plot's histogram strips.

The Stat marginal plot bins by a NAMED RULE (``fd``, ``sturges``, ...) unless asked
otherwise. This is the opt-in alternative every histogram tool has: bins of one fixed
``width`` on the grid ``start + k * width``. Pure numpy; the counts are
``np.histogram(values, bins=edges)`` of the edges :func:`width_edges` returns, so a
strip is exactly what numpy would count on those edges.

Conventions, each stated once here:

- **Start.** ``start`` is the left edge of the first bin. Absent, it is the smallest
  finite value of THAT axis. A start above the smallest value leaves the values below it
  out of the strip (numpy's behaviour, Origin's too) and the strip says how many
  (``marginal_series``' ``below_start``, shown as a note on screen); a start above the
  largest value is refused.
- **End.** Bins run until an edge reaches the largest finite value: ``n = ceil((max -
  start) / width)`` (at least 1, one more when float rounding left the last edge just
  under the maximum). The last bin is closed on the right, as in numpy.
- **Cap.** More than ``MAX_WIDTH_BINS`` bins is refused by number: a width far below the
  spread would otherwise allocate without bound.
- **Per axis.** The two strips have their own units, so each axis takes its own spec;
  the screen and the export both go through :func:`strip_edges`.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["MAX_WIDTH_BINS", "BinSpec", "bin_spec", "strip_edges", "width_edges"]

MAX_WIDTH_BINS = 10_000
_HUGE_RATIO = 1e15  # past this a count is no longer an integer a message can state exactly

BinSpec = tuple[float, float | None]  # (width, start); start None = the smallest value


def bin_spec(raw: Mapping[str, Any] | BinSpec | None) -> BinSpec | None:
    """A spec from its wire form ``{"width": w, "start": s}`` (or a ready tuple); ``None``
    stays ``None``. Validates both numbers, so every caller refuses the same input."""
    if raw is None:
        return None
    width, start = (raw["width"], raw.get("start")) if isinstance(raw, Mapping) else raw
    if isinstance(width, bool) or not isinstance(width, int | float):
        raise ValueError("a bin width must be a number")
    if not math.isfinite(width) or width <= 0:
        raise ValueError("a bin width must be a positive finite number")
    if start is not None and (
        isinstance(start, bool) or not isinstance(start, int | float) or not math.isfinite(start)
    ):
        raise ValueError("a bin start must be a finite number")
    return float(width), (None if start is None else float(start))


def width_edges(
    values: NDArray[np.float64], width: float, start: float | None = None
) -> NDArray[np.float64]:
    """The bin edges of fixed ``width`` over the finite ``values`` (module docstring)."""
    v = values[np.isfinite(values)]
    if v.size < 1:
        raise ValueError("a bin width needs at least 1 finite value")
    lo = float(v.min()) if start is None else float(start)
    hi = float(v.max())
    if lo > hi:
        raise ValueError("the bin start is above every value")
    ratio = (hi - lo) / width
    if not math.isfinite(ratio) or ratio > _HUGE_RATIO:  # too many to count: say so
        raise ValueError(
            f"a bin width of {width:g} makes more than {_HUGE_RATIO:g} bins; "
            f"at most {MAX_WIDTH_BINS}"
        )
    n = max(1, math.ceil(round(ratio, 9)))
    if lo + n * width < hi:
        n += 1
    if n > MAX_WIDTH_BINS:
        raise ValueError(f"a bin width of {width:g} makes {n} bins; at most {MAX_WIDTH_BINS}")
    return lo + width * np.arange(n + 1, dtype=float)


def strip_edges(values: NDArray[np.float64], spec: BinSpec | None) -> NDArray[np.float64] | None:
    """The explicit edges of one axis's strip, or ``None`` (no spec: the named rule)."""
    return None if spec is None else width_edges(values, spec[0], spec[1])
