"""What a log value axis means for the statistics plots (violin, histogram, CDF, Q-Q).

One rule, stated once and read by the screen (``frontend/src/lib/statLogMask.ts``) and the export:

- A value at or below zero has no place on a log axis. It is LEFT OUT before anything is
  estimated, and the plot's footnote counts them (``dropped_note``); nothing is dropped silently.
- A violin's density is estimated on ln(value) and drawn back at the values (so the shape is the
  one a log axis shows); a histogram's bin rule runs on ln(value), so its bins are equal in width
  on the axis (log-spaced); a Q-Q plot is the log-normal one (the line and the band are fitted to
  ln(value) and drawn at the values, a straight line on the log axis). A CDF is rank based: only
  the left-out values change it.

Pure layer: numpy only.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

__all__ = [
    "LOG_SCALES",
    "MAX_RULE_BINS",
    "check_rule_bins",
    "dropped_note",
    "log_edges",
    "log_options",
    "log_value_axis",
    "positive",
    "positive_groups",
    "qq_to_values",
    "rule_edges",
]

LOG_SCALES = ("log", "ln", "log2")

# The most bins a rule may ask for (the ceiling an explicit count has).
MAX_RULE_BINS = 100_000


def check_rule_bins(values: NDArray[np.float64], bins: str | int) -> None:
    """Refuse, before anything is allocated, a Freedman-Diaconis rule that asks for more than
    :data:`MAX_RULE_BINS` bins. Its width comes from the interquartile range alone, so one value
    far from the rest (a glitch, an over-range sentinel) asks for billions of bins. numpy's other
    rules are bounded by the number of values or the spread."""
    if bins != "fd" or values.size < 2:
        return
    lo, q1, q3, hi = (float(q) for q in np.percentile(values, [0, 25, 75, 100]))
    width = 2.0 * (q3 - q1) * float(values.size) ** (-1.0 / 3.0)
    if width <= 0.0:  # numpy draws one bin
        return
    need = (hi - lo) / width
    if need > MAX_RULE_BINS:
        raise ValueError(
            f"the fd bin rule needs {need:.3g} bins here (at most {MAX_RULE_BINS}): a value far "
            "from the rest stretches the range; pick another bin rule or leave that value out"
        )

# The plot kinds that take a log value axis here, and the screen axis that is the value axis.
_VALUE_AXIS = {"violin": "y", "histogram": "x", "cdf": "x", "qq": "y", "probability": "y"}
_WHAT = {
    "violin": "density estimate", "histogram": "bins", "cdf": "curve", "qq": "quantiles",
    "probability": "quantiles",
}


def log_value_axis(
    kind: str, axes: Mapping[str, Any] | None, orientation: str | None = None
) -> bool:
    """True when ``kind``'s value axis is on a log scale in the request's ``stat_axes``
    (``axes``: ``{"x": SIDE, "y": SIDE}``). A Q-Q plot's value axis is the sample's: Y, or X
    with ``orientation="data"``."""
    which = _VALUE_AXIS.get(kind)
    if which is None or not isinstance(axes, Mapping):
        return False
    if kind in ("qq", "probability") and orientation == "data":
        which = "x"
    side = axes.get(which)
    return isinstance(side, Mapping) and side.get("scale") in LOG_SCALES


def log_options(
    kind: str,
    axes: Mapping[str, Any] | None,
    dist2: dict[str, Any] | None,
    cdf: dict[str, Any] | None,
) -> tuple[bool, dict[str, Any] | None, dict[str, Any] | None]:
    """``(log, dist2, cdf)`` of a statistics request: whether ``kind``'s value axis is on a log
    scale, and the plot options with ``log`` set where the kind reads it there (a Q-Q plot and a
    histogram in ``dist2``, a CDF in ``cdf``; a violin takes the flag itself)."""
    log = log_value_axis(kind, axes, (dist2 or {}).get("orientation"))
    if log and kind in ("qq", "probability", "histogram"):
        dist2 = {**(dist2 or {}), "log": True}
    elif log and kind == "cdf":
        cdf = {**(cdf or {}), "log": True}
    return log, dist2, cdf


def positive(values: ArrayLike) -> NDArray[np.float64]:
    """The finite values above zero, as floats."""
    v = np.asarray(values, dtype=float).ravel()
    return np.asarray(v[np.isfinite(v) & (v > 0)], dtype=float)


def positive_groups(
    groups: Sequence[NDArray[np.float64]], indices: Sequence[Sequence[int]]
) -> tuple[list[NDArray[np.float64]], list[list[int]]]:
    """Each group without its values at or below zero, its row indices kept aligned."""
    kept: list[NDArray[np.float64]] = []
    rows: list[list[int]] = []
    for g, idx in zip(groups, indices, strict=True):
        keep = np.asarray(g, dtype=float) > 0
        kept.append(np.asarray(g, dtype=float)[keep])
        rows.append([int(i) for i, k in zip(idx, keep, strict=True) if k])
    return kept, rows


def dropped_note(kind: str, n: int) -> str | None:
    """The footnote sentence for ``n`` values a log axis leaves out of ``kind``'s plot (``None``
    for none). The screen's twin is ``statScaleNote.scaleNote``; the strings are pinned by
    ``tests/fixtures/wire/stat_log_values.json``."""
    if n <= 0:
        return None
    verb = "is" if n == 1 else "are"
    noun = "value" if n == 1 else "values"
    return (
        f"Log axis: {n} {noun} {verb} at or below zero and not drawn "
        f"(left out of the {_WHAT.get(kind, 'plot')})."
    )


def log_edges(pooled: NDArray[np.float64], bins: str | int) -> NDArray[np.float64]:
    """Bin edges of positive values on a log axis: the named rule (or count) on ln(value), edges
    back at the values. One distinct value gets the unit-wide bin of the rule, in ln space."""
    ln = np.log(pooled)
    one = [float(ln[0]) - 0.5, float(ln[0]) + 0.5] if np.unique(ln).size == 1 else None
    check_rule_bins(ln, bins)
    edges = np.asarray(np.exp(np.histogram_bin_edges(ln, bins=one if one else bins)), dtype=float)
    edges = _on_values(edges, pooled)
    if np.any(np.diff(edges) <= 0):  # bins narrower than the values' own resolution
        raise ValueError(
            "Too many bins for data range on a log axis: the values are too close together "
            "to tell the bin edges apart; ask for fewer bins"
        )
    return edges


def _on_values(edges: NDArray[np.float64], values: NDArray[np.float64]) -> NDArray[np.float64]:
    """``edges`` with each one that is a value to within rounding set to that value.
    ``exp(ln(v))`` is not always ``v``: an end edge could land just inside the data and leave the
    smallest or largest value out of every bin, and a value on an interior edge could change
    bins. "Rounding" is a few ulps of the logarithm, never a fixed fraction of the value: very
    tight data have bins narrower than 1e-12 of it."""
    v = np.unique(values)
    i = np.clip(np.searchsorted(v, edges), 1, max(v.size - 1, 1))
    lo, hi = v[i - 1], v[np.minimum(i, v.size - 1)]
    near = np.where(np.abs(edges - lo) <= np.abs(hi - edges), lo, hi)
    scale = 1.0 + float(np.abs(np.log(v[[0, -1]])).max())
    tol = 4 * float(np.finfo(float).eps) * scale * np.abs(near)
    return np.asarray(np.where(np.abs(edges - near) <= tol, near, edges), float)


def rule_edges(
    pooled: NDArray[np.float64], bins: str | int, one: list[float] | None, log: bool
) -> NDArray[np.float64]:
    """The bin edges of the named rule over ``pooled``: ``one`` is the unit-wide bin of a single
    distinct value (linear); on a log axis the rule runs on ln(value) (:func:`log_edges`)."""
    if log:
        return log_edges(pooled, bins)
    check_rule_bins(pooled, bins)
    return np.asarray(np.histogram_bin_edges(pooled, bins=one if one else bins), dtype=float)


def qq_to_values(res: dict[str, Any]) -> dict[str, Any]:
    """A ``qq_plot`` result computed on ln(value), expressed at the values: the sample quantiles
    are exponentiated and so are a band that is valued in the sample's units; the line stays
    ``ln y = slope * t + intercept`` (``log: true`` tells ``qq_geometry`` so)."""
    res["sample_quantiles"] = [float(np.exp(s)) for s in res["sample_quantiles"]]
    band = res.get("band")
    if band and band.get("axis") != "sample":
        band["lower"] = [float(np.exp(e)) for e in band["lower"]]
        band["upper"] = [float(np.exp(e)) for e in band["upper"]]
    res["log"] = True
    return res
