"""The magnifier inset on a statistics plot: which plots take one, and the request shape.

The flat plot's inset (``calc.figure_inset``, ``PlotView.inset``) re-plots a region of series. A
statistics plot has one too, built from the SAME saved model (``InsetView``: ``x``, ``y``,
``at``, ``lines``): the plot's painter is drawn again over a sub-domain of its own axes and
pinned over the plot at ``at``; the source region is outlined and joined to it as on the flat
plot. Four plot types take it: box, violin, histogram and bar. The rest refuse, with the reason.

:func:`inset_refusal` is THE predicate. The screen's note and its export request
(``frontend/src/lib/statInset.ts``) and this module's 422 all call it with the same facts, so a
screen that draws no inset never exports one. ``tests/fixtures/wire/stat_inset.json`` pins the
words and the domain / window coordinates both sides read.

The coordinate system is the matplotlib axes' own, so the export reads the numbers as drawn:
a box or violin plot puts category ``k`` (0-based) at ``x = k + 1`` (``domain.x = [0.5, n + 0.5]``),
a bar plot at ``x = k`` (``[-0.5, n - 0.5]``), a histogram's X is the data's. ``domain`` is the
plot's full ``x`` / ``y`` range as the screen draws it (the export sets its axes to it, so the
two frames agree), ``x`` / ``y`` the magnified window.

Pure: no matplotlib, no numpy (the export routes import this at startup).
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

__all__ = ["STAT_INSET_KINDS", "inset_refusal", "validate_stat_inset"]

STAT_INSET_KINDS = ("box", "violin", "histogram", "bar")


def inset_refusal(
    kind: str, *, faceted: bool = False, nested: bool = False, broken: bool = False
) -> str | None:
    """WHY a statistics plot draws no inset (None: it does). Checked in this order."""
    if kind not in STAT_INSET_KINDS:
        return (
            "An inset is available on box, violin, histogram and bar plots; "
            "this plot type draws none."
        )
    if faceted:
        return (
            "An inset is not drawn on a facet grid: each panel draws alone, "
            "with no shared frame to magnify."
        )
    if nested:
        return (
            "An inset is not drawn on a nested (two-factor) category axis: "
            "its two-tier labels do not fit a magnifier."
        )
    if broken:
        return (
            "An inset is not drawn on a broken value axis: "
            "a cut axis has no single linear window to magnify."
        )
    return None


def _num(n: Any) -> bool:
    return isinstance(n, (int, float)) and not isinstance(n, bool) and math.isfinite(n)


def _pair(v: Any) -> bool:
    return (
        isinstance(v, (list, tuple))
        and len(v) == 2
        and all(_num(n) for n in v)
        and v[0] < v[1]
    )


def validate_stat_inset(spec: Any) -> str | None:
    """The 422 detail for a malformed stat inset request, else None. A stat inset always names its
    window (``x``, ``y``) and the plot's ``domain``: the export never seeds a window of its own."""
    if not isinstance(spec, Mapping):
        return "inset must be an object"
    at = spec.get("at")
    if not (
        isinstance(at, (list, tuple))
        and len(at) == 4
        and all(_num(n) for n in at)
        and at[2] > 0
        and at[3] > 0
    ):
        return "inset.at must be [left, top, width, height] with a positive size"
    for key in ("x", "y"):
        if not _pair(spec.get(key)):
            return f"inset.{key} must be a [lo, hi] pair with lo < hi"
    dom = spec.get("domain")
    if not (isinstance(dom, Mapping) and _pair(dom.get("x")) and _pair(dom.get("y"))):
        return "inset.domain must name the plot's x and y ranges as [lo, hi] pairs"
    return None
