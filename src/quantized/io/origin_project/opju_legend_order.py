"""The order of a legend's rows is the order of its ``\\l(n)`` entries (F-872).

Origin draws a legend's rows in the order the legend TEXT lists them, whatever the plots' own
order: a hand-edited legend that puts ``\\l(3)`` first lists plot 3 first. ``legend_labels`` is
indexed by plot (entry ``n`` captions plot ``n``), so the order the text gives was lost and every
page listed its rows in plot order. ``legend_order`` keeps it.

**What is read.** The plain ``\\l(n)`` entries of the layer's one legend, in text order, as 0-based
plot numbers. It is stated only when every entry is plain (a dotted ``\\l(layer.plot)`` entry names
a plot of another layer: its place in the list is not decided here), no plot is named twice, and
the order is not already the plot order (an absent key is the plot order).

Pure library: text in, numbers out.
"""

from __future__ import annotations

from bisect import bisect_left
from collections.abc import Collection, Sequence

from quantized.io.origin_project.figure_text import _iter_legend_entries

__all__ = ["kept_legend_order", "legend_order", "legend_order_field"]


def legend_order(lines: Sequence[str]) -> tuple[int, ...]:
    """0-based plots in the order the legend text lists them, or ``()`` for the plot order."""
    plots: list[int] = []
    for layer, plot, _raw in _iter_legend_entries(lines):
        if layer is not None or plot < 1 or plot in plots:
            return ()
        plots.append(plot)
    return () if plots == sorted(plots) else tuple(p - 1 for p in plots)


def kept_legend_order(order: Sequence[int], omitted: Collection[int]) -> list[int]:
    """``order`` once the curves at 0-based ``omitted`` positions are gone: their rows leave the
    list and every number is renumbered to the kept curves (as ``without_captions`` renumbers the
    captions). ``[]`` (the plot order) when what is left is already in plot order."""
    gone = sorted(omitted)
    kept = [p - bisect_left(gone, p) for p in order if p not in omitted]
    return [] if kept == sorted(kept) else kept


def legend_order_field(order: Sequence[int], omitted: Collection[int]) -> dict[str, list[int]]:
    """``{"legend_order": [...]}`` for a figure, or nothing where the legend lists plot order."""
    kept = kept_legend_order(order, omitted) if order else []
    return {"legend_order": kept} if kept else {}
