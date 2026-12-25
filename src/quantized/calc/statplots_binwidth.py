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
- **Domain.** A strip shares its axis with the scatter, so the axis reaches the first and last
  bin edge (:func:`widen_to_edges`): the last bin is drawn whole, on screen and in the export.
- **Per axis.** The two strips have their own units, so each axis takes its own spec;
  the screen and the export both go through :func:`strip_edges`.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = [
    "MAX_WIDTH_BINS",
    "BinSpec",
    "bin_spec",
    "below_start_note",
    "below_start_facets_note",
    "below_start_text",
    "strip_edges",
    "width_edges",
    "widen_to_edges",
]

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
    ratio = round(ratio, 9)
    n = max(1, math.ceil(ratio))
    exact = n == ratio  # the width divides the span: the last edge IS the largest value
    if not exact and lo + n * width < hi:
        n += 1
    if n > MAX_WIDTH_BINS:
        raise ValueError(f"a bin width of {width:g} makes {n} bins; at most {MAX_WIDTH_BINS}")
    edges = lo + width * np.arange(n + 1, dtype=float)
    if exact:
        edges[-1] = hi
    return edges


def strip_edges(values: NDArray[np.float64], spec: BinSpec | None) -> NDArray[np.float64] | None:
    """The explicit edges of one axis's strip, or ``None`` (no spec: the named rule)."""
    return None if spec is None else width_edges(values, spec[0], spec[1])


def widen_to_edges(
    domain: tuple[float, float] | list[float], edges: list[float] | None
) -> list[float]:
    """``domain`` stretched to hold every bin edge (unchanged when they already fit, as the named
    rules' edges always do), so the first and last bin are drawn whole."""
    lo, hi = float(domain[0]), float(domain[1])
    if edges:
        lo, hi = min(lo, float(edges[0])), max(hi, float(edges[-1]))
    return [lo, hi]


def below_start_text(axis: str, n: int) -> str:
    """The one sentence about ``n`` values below ``axis``'s bin start (twin:
    ``lib/statMarginalBelow.belowStartText``, pinned by ``wire/stat_marginal_below.json``)."""
    one = n == 1
    noun, verb = ("point", "is") if one else ("points", "are")
    return f"{n} {noun} below the {axis} bin start {verb} not shown"


def below_start_note(marginals: Mapping[str, Any]) -> str | None:
    """The note of a marginal result's ``marginals`` (x then y), or ``None`` when every point is
    binned. The screen's status line and the export's footnote both say exactly this."""
    parts = [
        below_start_text(a, int(marginals[a]["below_start"]))
        for a in ("x", "y")
        if int(marginals[a].get("below_start") or 0) > 0
    ]
    return "; ".join(parts) or None


def below_start_facets_note(facets: Sequence[tuple[str, Mapping[str, Any]]]) -> str | None:
    """ONE figure note for a faceted marginal grid, ``facets`` being each panel's
    ``(label, marginals)`` in facet order (``marginals`` as :func:`below_start_note` reads it).
    "Points below the bin start are not shown: A 3, B 2" lists only the facets with a count above
    zero, and ``None`` says every panel binned all its points. A panel short on both strips names
    each ("A 3 x, 2 y"); with one strip the count stands alone, as in the wording above."""
    parts: list[str] = []
    for label, marginals in facets:
        nx, ny = (int(marginals[a].get("below_start") or 0) for a in ("x", "y"))
        if nx > 0 and ny > 0:
            parts.append(f"{label} {nx} x, {ny} y")
        elif nx > 0 or ny > 0:
            parts.append(f"{label} {max(nx, ny)}")
    return f"Points below the bin start are not shown: {', '.join(parts)}" if parts else None
