"""The Y-axis break of a split (several-series) histogram.

A histogram's Y axis counts, so an elided stretch of counts is a break like any numeric Y axis,
for several series and for a lone histogram with no fit (a lone histogram with a distribution fit
keeps its refusal: its Y axis is a density, and the fit curve would cross the seam). The bars rise
from zero through the seam; a bar whose top lies inside the elided stretch ends in the break's gap,
and the plot says so (``calc.axis_break_cut``).

* :func:`hist_tops` -- the top of every bar (its count, or the stack's running total), the values
  the cut note reads; a stack's bottoms are the series below's tops, already counted.
* :func:`hist_value_domain` -- the plot's own final Y domain, from the data alone (the canvas:
  ``zeroBasedDomain`` / ``[0, 105]`` for a 100 % stack), so the screen and the export size the gap
  from the same span without a ``y_domain`` on the wire. Mirror of ``statRenderHist.ts``.
* :func:`hist_cut_note` -- the footnote for a request, recomputed from its data with the bin rule
  the figure used.

Pure: numpy (via ``calc.statplots``), never matplotlib.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np

from quantized.calc.axis_break_cut import cut_note
from quantized.calc.figure_hist_opts import uses_options
from quantized.calc.statplots import histogram_multi
from quantized.calc.statplots_hist_opts import extra_note, histogram_options
from quantized.calc.statplots_log import positive, rule_cut_note
from quantized.calc.statplots_stack import stack_geometry

__all__ = ["hist_cut_note", "hist_tops", "hist_value_domain"]

PAD = 0.08  # the canvas' zero-based domain pad (``zeroBasedDomain``)


def hist_tops(h: dict[str, Any], stack: bool, percent: bool) -> list[float]:
    """The top of every bar of a ``histogram_multi`` result, series by series."""
    if stack:
        return [float(b[3]) for row in stack_geometry(h, percent)["bars"] for b in row]
    return [float(c) for s in h["series"] for c in s["counts"]]


def hist_value_domain(tops: Sequence[float], percent: bool) -> tuple[float, float]:
    """``(0, 105)`` for a 100 % stack, else ``(0, tallest * 1.08)`` (``(0, 1)`` with no height)."""
    if percent:
        return (0.0, 105.0)
    hi = max([0.0, *(float(t) for t in tops if np.isfinite(t))])
    return (0.0, hi * (1.0 + PAD)) if hi > 0 else (0.0, 1.0)


def hist_cut_note(
    data: Sequence[Any], bins: str | int, opts: dict[str, Any] | None, fit: str | None = None
) -> str | None:
    """The footnote of a histogram request (``data``: one list per column; a lone sample is
    ``[sample]``): the cut note of its ``opts`` breaks, then the left-out values and the fit's
    parameters of its opt-in bins and fit (``calc.statplots_hist_opts``, the screen's note), and
    a bin rule cut to the drawn limit."""
    o = opts or {}
    if len(data) < 1:
        return None
    if uses_options(o):
        r = histogram_options(
            [np.asarray(g, dtype=float).ravel() for g in data], bins=bins, fixed=o.get("fixed"),
            height=o.get("height"), cumulative=bool(o.get("cumulative")),
            fit=fit if len(data) == 1 else None, log=bool(o.get("log")),
        )
        opt_note = extra_note(r, "\n")  # one footnote line each
        if not o.get("breaks"):
            return opt_note
        return "\n".join(n for n in (_cut(data, bins, o), opt_note) if n) or None
    return "\n".join(n for n in (_cut(data, bins, o), _rule(data, bins, o)) if n) or None


def _rule(data: Sequence[Any], bins: str | int, o: dict[str, Any]) -> str | None:
    """The note of a bin rule that was cut, from the pooled values the edges came from."""
    log = bool(o.get("log"))
    pooled = np.concatenate([np.asarray(g, dtype=float).ravel() for g in data])
    pooled = positive(pooled) if log else pooled[np.isfinite(pooled)]
    return rule_cut_note(pooled, bins, log)


def _cut(data: Sequence[Any], bins: str | int, o: dict[str, Any]) -> str | None:
    if not o.get("breaks"):
        return None
    h = histogram_multi(
        [np.asarray(g, dtype=float).ravel() for g in data], bins=bins, log=bool(o.get("log"))
    )
    stack = bool(o.get("stack"))
    return cut_note(hist_tops(h, stack, stack and bool(o.get("percent"))), o["breaks"])
