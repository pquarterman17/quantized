"""The Stat histogram's opt-in options: fixed bins, bar height, a cumulative line, fitted curves.

ONE module makes the edges, heights and curve for the screen (``routes/statplots``) and the export
(``figure_hist_multi``), so the two cannot disagree. A request that carries none of the options
never comes here (the routes keep the named-rule path byte for byte).

- **Fixed bins** (:class:`FixedBins`): a ``width`` or a number of bins (``count``), a ``begin``, an
  ``end`` (blank: the pooled smallest and largest finite value of ALL the columns, so overlaid and
  faceted series share their edges) and the ``closed`` side. With a width the edges are
  ``begin + width * k`` and the last bin is drawn at a full width (``ceil((end - begin) / width)``
  bins, Origin's rule, as ``calc.hist_bins``). ``left`` bins are ``[a, b)`` with the last one also
  taking its right edge (numpy); ``right`` bins are ``(a, b]`` with the first one also taking its
  left edge. A value outside the first and last edge is LEFT OUT of every bin and counted
  (:func:`outside_note`); a width that makes more than :data:`MAX_BINS` bins, an end at or below the
  begin, or a width together with a count are refused with the reason.
- **Height**: ``count``; ``percent`` (100 * count / n); ``probability`` (count / n, sum 1);
  ``density`` (count / (n * width), area 1). ``n`` is the number of values binned in THAT series.
  Absent: today's rule (a count, a density while a fit is drawn).
- **Cumulative**: per series, ``[0, 100 * cumsum(count) / n]`` at the first edge and every bin's
  right edge.
- **Fit**: ``scipy.stats`` maximum likelihood on the values binned (the note says the left-out
  values are left out of the fit too) (``statplots_fitdist``), on a
  grid across the edges, scaled to the chosen height (``pdf * n * width`` for counts, ``* 100 *
  width`` for percent, ``* width`` for probability, ``* 1`` for density). On a log axis the width
  is that of a log bin at x, so it grows with x. One column only.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.statplots_fitdist import fit_distribution, fit_note
from quantized.calc.statplots_log import rule_cut_note, rule_edges

__all__ = [
    "CAPTIONS",
    "HEIGHTS",
    "MAX_BINS",
    "FixedBins",
    "bin_counts",
    "extra_note",
    "fixed_bins",
    "has_options",
    "histogram_options",
    "outside_note",
]

MAX_BINS = 2000
HEIGHTS = ("count", "percent", "probability", "density")
CAPTIONS = {
    "count": "Count", "percent": "Percent", "probability": "Probability", "density": "Density",
}
_GRID = 256
_MAX_RULE_BINS = 100_000


@dataclass(frozen=True)
class FixedBins:
    width: float | None
    count: int | None
    begin: float | None
    end: float | None
    closed: str


def _num(raw: Mapping[str, Any], key: str) -> float | None:
    v = raw.get(key)
    if v is None:
        return None
    if isinstance(v, bool) or not isinstance(v, int | float) or not math.isfinite(v):
        raise ValueError(f"the bin {key} must be a finite number")
    return float(v)


def fixed_bins(raw: Mapping[str, Any] | FixedBins | None) -> FixedBins | None:
    """The validated spec of a wire ``{width | count, begin?, end?, closed?}`` (``None`` stays)."""
    if raw is None or isinstance(raw, FixedBins):
        return raw
    width, begin, end = _num(raw, "width"), _num(raw, "begin"), _num(raw, "end")
    count = raw.get("count")
    if count is not None and (isinstance(count, bool) or not isinstance(count, int)):
        raise ValueError("the number of bins must be a whole number")
    if (width is None) == (count is None):
        raise ValueError("give a bin width or a number of bins, not both and not neither")
    if width is not None and width <= 0:
        raise ValueError("the bin width must be greater than 0")
    if count is not None and not 1 <= count <= MAX_BINS:
        raise ValueError(f"the number of bins must be from 1 to {MAX_BINS}")
    if begin is not None and end is not None and end <= begin:
        raise ValueError("the end must be above the begin")
    closed = raw.get("closed", "left")
    if closed not in ("left", "right"):
        raise ValueError("the closed side must be left or right")
    return FixedBins(width, count, begin, end, str(closed))


def has_options(fixed: object, height: object, cumulative: object) -> bool:
    """True when a request asks for anything this module does (else the named-rule path runs)."""
    return fixed is not None or height is not None or bool(cumulative)


def _range(spec: FixedBins, pooled: NDArray[np.float64]) -> tuple[float, float]:
    lo = float(pooled.min()) if spec.begin is None else spec.begin
    hi = float(pooled.max()) if spec.end is None else spec.end
    if spec.begin is None and spec.end is None and hi == lo:
        return lo - 0.5, hi + 0.5  # one distinct value: the unit-wide bin the rule draws too
    if hi <= lo:
        raise ValueError("the end must be above the begin")
    return lo, hi


def _fixed_edges(spec: FixedBins, pooled: NDArray[np.float64]) -> NDArray[np.float64]:
    lo, hi = _range(spec, pooled)
    if spec.count is not None:
        return np.linspace(lo, hi, spec.count + 1)
    assert spec.width is not None
    ratio = (hi - lo) / spec.width
    if not math.isfinite(ratio) or ratio > 1e15:
        raise ValueError(f"a bin width of {spec.width:g} makes too many bins; at most {MAX_BINS}")
    ratio = round(ratio, 9)
    n = max(1, math.ceil(ratio))
    if n == ratio and n <= MAX_BINS:  # the width divides the range: the last edge IS the end
        edges = lo + spec.width * np.arange(n + 1, dtype=float)
        edges[-1] = hi
        return edges
    if lo + n * spec.width < hi:
        n += 1
    if n > MAX_BINS:
        raise ValueError(f"a bin width of {spec.width:g} makes {n} bins; at most {MAX_BINS}")
    return lo + spec.width * np.arange(n + 1, dtype=float)


def bin_counts(
    v: NDArray[np.float64], edges: NDArray[np.float64], closed: str = "left"
) -> tuple[NDArray[np.float64], int]:
    """``(counts, outside)`` of the finite values ``v`` on ``edges``; values outside the first and
    last edge are left out and counted (module docstring: the closed sides)."""
    nb = edges.size - 1
    inside = (v >= edges[0]) & (v <= edges[-1])
    w = v[inside]
    if closed == "left":
        idx = np.minimum(np.searchsorted(edges, w, side="right") - 1, nb - 1)
    else:
        idx = np.maximum(np.searchsorted(edges, w, side="left") - 1, 0)
    return np.bincount(idx, minlength=nb).astype(float), int(v.size - w.size)


def _heights(counts: NDArray[np.float64], width: NDArray[np.float64], kind: str) -> list[float]:
    n = float(counts.sum())
    if n <= 0:
        return [0.0] * counts.size
    if kind == "count":
        return [float(c) for c in counts]
    if kind == "percent":
        return [float(c) for c in 100.0 * counts / n]
    if kind == "probability":
        return [float(c) for c in counts / n]
    return [float(c) for c in counts / (n * width)]


def outside_note(outside: int, edges: Sequence[float], fitted: bool = False) -> str | None:
    """The sentence under the plot for the values left out of the first-to-last edge range
    (``fitted``: a curve is drawn, and it is fitted to the values inside only)."""
    if outside <= 0:
        return None
    noun, verb = ("value", "is") if outside == 1 else ("values", "are")
    tail = " and left out of the fit" if fitted else ""
    return f"{outside} {noun} outside {edges[0]:g} to {edges[-1]:g} {verb} not shown{tail}"


def histogram_options(
    columns: Sequence[Any],
    *,
    bins: str | int = "fd",
    fixed: Mapping[str, Any] | FixedBins | None = None,
    height: str | None = None,
    cumulative: bool = False,
    fit: str | None = None,
    log: bool = False,
) -> dict[str, Any]:
    """The histogram of ``columns`` (one list each, shared edges) under the options above.

    ``log`` (a log X axis, ``calc.statplots_log``): values at or below zero are left out and the
    rule's edges are log-spaced; fixed bins are refused (their width is linear).
    ``{"edges", "series": [{"counts" (the heights), "raw", "n", "cumulative"?}], "n_bins", "n",
    "bins", "height", "caption", "outside", "note", "fit"?}``; ``fit`` only for ONE column."""
    if height is not None and height not in HEIGHTS:
        raise ValueError(f"the height must be one of {', '.join(HEIGHTS)}")
    if isinstance(bins, int) and bins > _MAX_RULE_BINS:
        raise ValueError(f"bins {bins} is too large; at most {_MAX_RULE_BINS}")
    spec = fixed_bins(fixed)
    if log and spec is not None:
        raise ValueError(
            "fixed bins are linear: on a log axis the bins are log-spaced, so clear the fixed bins"
        )
    cols = [np.asarray(c, dtype=float).ravel() for c in columns]
    cols = [c[np.isfinite(c) & (c > 0)] if log else c[np.isfinite(c)] for c in cols]
    pooled = np.concatenate(cols) if cols else np.empty(0)
    if pooled.size < 1:
        raise ValueError("histogram needs at least 1 finite value")
    if fit is not None and len(cols) != 1:
        raise ValueError("a distribution fit is drawn for one column only")
    if fit is not None and pooled.size < 2:
        raise ValueError("a distribution fit needs at least 2 finite values")
    if spec is not None:
        edges = _fixed_edges(spec, pooled)
    else:
        first = float(pooled[0])
        one = [first - 0.5, first + 0.5] if np.unique(pooled).size == 1 else None
        edges = rule_edges(pooled, bins, one, log)
    closed = spec.closed if spec else "left"
    kind = height or ("density" if fit is not None else "count")
    width = np.diff(edges)
    series: list[dict[str, Any]] = []
    outside = 0
    binned: list[NDArray[np.float64]] = []
    for c in cols:
        counts, left_out = bin_counts(c, edges, closed)
        outside += left_out
        binned.append(c[(c >= edges[0]) & (c <= edges[-1])])
        entry: dict[str, Any] = {
            "counts": _heights(counts, width, kind), "raw": [float(x) for x in counts],
            "n": int(counts.sum()),
        }
        if cumulative:
            n = float(counts.sum())
            cum = np.concatenate([[0.0], np.cumsum(counts)]) * (100.0 / n if n > 0 else 0.0)
            entry["cumulative"] = [float(x) for x in cum]
        series.append(entry)
    out: dict[str, Any] = {
        "edges": [float(e) for e in edges], "series": series, "n_bins": int(edges.size - 1),
        "n": sum(s["n"] for s in series), "bins": bins, "height": kind, "caption": CAPTIONS[kind],
        "outside": outside,
        "note": " ".join(filter(None, (
            None if spec else rule_cut_note(pooled, bins, log),
            outside_note(outside, [float(edges[0]), float(edges[-1])], fit is not None),
        ))) or None,
    }
    if fit is not None:
        v = binned[0]
        if v.size < 2:
            raise ValueError("a distribution fit needs at least 2 finite values inside the bins")
        rv, params = fit_distribution(v, fit)
        span = (edges[0], edges[-1]) if spec else (pooled.min(), pooled.max())
        lo, hi = float(span[0]), float(span[1])
        grid = np.geomspace(lo, hi, _GRID) if log and hi > lo else np.linspace(lo, hi, _GRID)
        pdf = np.asarray(rv.pdf(grid, *params), dtype=float)
        # The expected bar at x: pdf(x) * n * (the width of a bin there). Linear bins share one
        # width; log bins have equal RATIOS, so a bin centred (geometrically) on x is
        # x * (sqrt(r) - 1 / sqrt(r)) wide.
        w: float | NDArray[np.float64] = float(width[0])
        if log:
            root = math.sqrt(float(edges[1] / edges[0]))
            w = np.asarray(grid * (root - 1.0 / root), dtype=float)
        scale = {"count": v.size * w, "percent": 100.0 * w, "probability": w, "density": 1.0}[kind]
        out["fit"] = {
            "dist": fit, "params": list(params), "x": [float(x) for x in grid],
            "pdf": [float(p) for p in np.asarray(pdf * scale, dtype=float)],
            "note": fit_note(fit, params),
        }
    return out


def extra_note(result: Mapping[str, Any], sep: str = "; ") -> str | None:
    """The note a ``histogram_options`` result carries under the plot: the left-out values, then
    the fit's parameters (``None`` for neither), joined by ``sep`` (the figure's footnote stacks
    them one per line)."""
    parts = [result.get("note"), (result.get("fit") or {}).get("note")]
    return sep.join(p for p in parts if p) or None
