"""One binning rule for a histogram SERIES on the XY stage (screen and export).

A histogram series bins its own Y column on edges given EXPLICITLY, as Origin's histogram layer
stores them: ``begin``, ``end`` and ``width`` (three doubles in the plot record, ledger F-151).
Nothing here guesses what Origin does where its file is silent, so each open question is an
explicit parameter of the spec instead of a hard-coded choice:

- ``closed``: which side of a bin owns a value that sits exactly on an interior edge.
  ``"left"`` is ``[e_k, e_k+1)`` and the LAST bin also takes its right edge (numpy's rule);
  ``"right"`` is ``(e_k, e_k+1]`` and the FIRST bin also takes its left edge.
- ``lastBin``: what to do when ``(end - begin) / width`` is not whole.
  ``"full"`` draws the last bin at a full width, past ``end``; ``"clip"`` ends it at ``end``;
  ``"whole"`` keeps only the whole bins, so ``end`` is pulled back to the last whole edge.
- ``norm``: ``"count"`` (the default), ``"probability"`` (Origin's relative frequency: count / n)
  or ``"density"`` (count / (n * bin width)), n being the finite values of THAT column. Every
  value must be binned, so n is also the number drawn. Origin's ``Histogram/DataHeight`` is 0,
  1, 2 for these three, and Origin has NO percent option, so none is offered.

Fail closed: a value outside the first and last edge, a column with no finite value, or a
spec that is not a positive finite width over a non-empty range REFUSES the series
(:class:`HistRefusal`; it draws nothing and says why via :func:`hist_note`). Nothing is clipped
into an end bin. The frontend twin is ``lib/histSeries.ts``; both are pinned by
``tests/fixtures/wire/hist_series.json``.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np
from numpy.typing import NDArray

from quantized.calc.statplots_binwidth import MAX_WIDTH_BINS

__all__ = [
    "CLOSED",
    "LAST_BIN",
    "NORMS",
    "HistRefusal",
    "HistSpec",
    "hist_counts",
    "hist_edges",
    "hist_note",
    "hist_spec",
]

CLOSED = ("left", "right")
LAST_BIN = ("full", "clip", "whole")
NORMS = ("count", "probability", "density")


class HistRefusal(ValueError):
    """The series draws nothing; ``str(self)`` is the reason (no label, no full stop)."""


@dataclass(frozen=True)
class HistSpec:
    begin: float
    end: float
    width: float
    closed: str
    last_bin: str
    norm: str


def _number(raw: Mapping[str, Any], key: str) -> float:
    v = raw.get(key)
    if isinstance(v, bool) or not isinstance(v, int | float) or not math.isfinite(v):
        raise HistRefusal(f"the bin {key} must be a finite number")
    return float(v)


def hist_spec(raw: Mapping[str, Any]) -> HistSpec:
    """The validated spec of a wire ``{begin, end, width, closed, lastBin, norm}`` (a ``last_bin``
    key is read too). ``closed`` and ``lastBin`` have NO default: they are what Origin's file has to
    say, so a spec that omits one is refused; ``norm`` defaults to ``"count"``."""
    if not isinstance(raw, Mapping):
        raise HistRefusal("the histogram bins are not an object")
    begin, end, width = _number(raw, "begin"), _number(raw, "end"), _number(raw, "width")
    if width <= 0:
        raise HistRefusal("the bin width must be a positive finite number")
    if end <= begin:
        raise HistRefusal("the bin end must be above the bin begin")
    closed = raw.get("closed")
    last = raw.get("lastBin", raw.get("last_bin"))
    norm = raw.get("norm", "count")
    if closed not in CLOSED:
        raise HistRefusal("the bin closure must be left or right")
    if last not in LAST_BIN:
        raise HistRefusal("the last-bin rule must be full, clip or whole")
    if norm not in NORMS:
        raise HistRefusal("the normalisation must be count, probability or density")
    return HistSpec(begin, end, width, str(closed), str(last), str(norm))


def hist_edges(spec: HistSpec) -> NDArray[np.float64]:
    """The bin edges ``begin + width * k``; the last one follows ``spec.last_bin``."""
    ratio = round((spec.end - spec.begin) / spec.width, 9)
    if not math.isfinite(ratio):
        raise HistRefusal("the bin width is too small for the range")
    up, down = math.ceil(ratio), math.floor(ratio)
    n = down if spec.last_bin == "whole" else up
    if n < 1:
        raise HistRefusal("the bin width is above the range, so no whole bin fits")
    if n > MAX_WIDTH_BINS:
        raise HistRefusal(f"a bin width of {spec.width:g} makes {n} bins; at most {MAX_WIDTH_BINS}")
    edges = spec.begin + spec.width * np.arange(n + 1, dtype=float)
    # A width that divides the range ends ON ``end``: ``0 + 0.3 * 3`` is 0.8999999999999999,
    # which left a value of exactly 0.9 outside its own bins.
    if up == down or spec.last_bin == "clip":
        edges[-1] = spec.end
    return edges


def hist_counts(
    values: NDArray[np.float64], spec: HistSpec
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """``(edges, heights)`` of the finite ``values`` of one column, heights normalised per
    ``spec.norm``. Refuses (:class:`HistRefusal`) rather than clip or drop a value."""
    edges = hist_edges(spec)
    v = np.asarray(values, dtype=float)
    v = v[np.isfinite(v)]
    if v.size == 0:
        raise HistRefusal("no finite values")
    out = int(np.count_nonzero((v < edges[0]) | (v > edges[-1])))
    if out:
        raise HistRefusal(
            f"{out} value{'' if out == 1 else 's'} outside the bins "
            f"({edges[0]:g} to {edges[-1]:g})"
        )
    n = len(edges) - 1
    # left-closed: the bin after the last edge <= v; right-closed: after the last edge < v
    side: Literal["left", "right"] = "right" if spec.closed == "left" else "left"
    pos = np.searchsorted(edges, v, side=side)
    idx = np.clip(pos - 1, 0, n - 1)
    counts = np.bincount(idx, minlength=n).astype(float)
    if spec.norm == "probability":
        counts = counts / v.size
    elif spec.norm == "density":
        counts = counts / (v.size * np.diff(edges))
    return edges, counts


def hist_note(label: str, reason: str) -> str:
    """The one sentence for a refused series (twin: ``lib/histSeries.histNote``)."""
    return f"Histogram of {label}: {reason}; not drawn"
