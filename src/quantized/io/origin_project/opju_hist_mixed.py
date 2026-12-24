"""A histogram layer that also carries Origin's cumulative-percent step line (``fig_CCCVerror``).

Origin's bin table (``Book@N``: bin centre X, counts, cumulative sum, cumulative percent) can be
plotted INTO the histogram layer itself, as a ``step_pre`` line over the bars. quantized's XY stage
bins a histogram series on explicit edges (n + 1 rows of X) and cannot share a plot with a series on
another X, and the line's meaning (a percentage, 0 to 100) needs a right-hand axis whose range the
file gives no decode for (the layer's own Y range is the counts', 0 to 22). Drawing the line on the
count axis put four of its six points off the plot, which is no picture of anything.

So the layer draws its histogram bars from the proven bins and the line is left out with a stated
reason (F-305), but ONLY when the line is PROVEN to be that cumulative percent:

* the line's sheet is ``H@N`` of the book ``H`` its histogram curves bin;
* the line's X equals the bin centres of the layer's proven bins;
* the line's Y equals ``100 * cumsum(counts) / n`` of ALL the layer's histogram columns pooled (the
  bin table counts every plotted column together), recomputed here from the raw columns with the
  counts ``calc.hist_bins`` gives the bars.

Any other mixed layer keeps the page's reason and draws as before (the line alone).

**A page of ONE layer** (``SOP_meas`` Graph43 / Graph44: stacked histograms and a step line,
F-1804) had no such rule: every histogram was left out as ``x_not_a_column`` and the page drew the
line alone, a step from 0 to 100 with no bars. The Stat Stage draws a histogram page and cannot
hold an XY curve, so of such a layer :func:`one_layer_mixed` keeps the HISTOGRAMS, when the page's
own bin record proves with a COUNT height (``opju_layer_hist_bins``; the page then gets those bins
from ``opju_hist_page_bins``, so the bars are Origin's), and leaves every
other curve out with a stated reason: the cumulative percent where it is proven to be that, else
``curve_over_histogram_not_drawn`` (Graph43's line is the bin table of another binning: Origin
draws it over the bars, the app says it is left out).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.calc.hist_bins import HistRefusal, hist_counts, hist_edges, hist_spec
from quantized.io.origin_project.opju_bar_kinds import book_column
from quantized.io.origin_project.opju_curve_sheets import without_captions
from quantized.io.origin_project.opju_layer_hist_bins import layer_hist_bins

__all__ = [
    "CURVE_OVER_HISTOGRAM_NOT_DRAWN",
    "HISTOGRAM_CUMULATIVE_LINE_NOT_DRAWN",
    "one_layer_mixed",
    "split_mixed_layer",
]

HISTOGRAM_CUMULATIVE_LINE_NOT_DRAWN = "histogram_cumulative_line_not_drawn"
CURVE_OVER_HISTOGRAM_NOT_DRAWN = "curve_over_histogram_not_drawn"


def _is_cumulative_percent(
    line: Mapping[str, Any],
    hists: Sequence[Mapping[str, Any]],
    bins: Mapping[str, Any],
    books: Sequence[Any],
) -> bool:
    """``True`` when ``line`` is the cumulative percent of ``hists`` pooled, over ``bins``."""
    sheet = str(line.get("book") or "")
    if sheet.rpartition("@")[0] != str(hists[0].get("book") or "") or not line.get("x"):
        return False
    x = book_column(books, sheet, str(line["x"]))
    y = book_column(books, sheet, str(line.get("y") or ""))
    if x is None or y is None or x.shape != y.shape:
        return False
    try:
        spec = hist_spec({**bins, "norm": "count"})
        edges = hist_edges(spec)
    except HistRefusal:
        return False
    if x.shape != (edges.size - 1,) or not np.allclose(x, (edges[:-1] + edges[1:]) / 2):
        return False
    pooled = [book_column(books, str(h.get("book") or ""), str(h.get("y") or "")) for h in hists]
    if any(c is None for c in pooled):
        return False
    try:
        _, counts = hist_counts(np.concatenate([c for c in pooled if c is not None]), spec)
    except HistRefusal:
        return False
    return bool(counts.sum() > 0 and np.allclose(y, 100.0 * np.cumsum(counts) / counts.sum()))


def split_mixed_layer(
    fig: Mapping[str, Any],
    curves: Sequence[Mapping[str, Any]],
    hist_at: Sequence[int],
    bins: Mapping[str, Any],
    books: Sequence[Any],
) -> dict[str, Any] | None:
    """``fig`` with only its histogram curves (bound to ``bins``) kept, each other curve noted as
    left out (``HISTOGRAM_CUMULATIVE_LINE_NOT_DRAWN``), or ``None`` when some other curve is not
    proven to be the cumulative percent of the layer's histograms (the layer is then left as is)."""
    other = [i for i in range(len(curves)) if i not in set(hist_at)]
    hists = [curves[i] for i in hist_at]
    if not other or not all(_is_cumulative_percent(curves[i], hists, bins, books) for i in other):
        return None
    notes = list(fig.get("curve_sheet_omitted") or [])
    notes += [
        {
            "book": str(curves[i].get("book", "")).rpartition("@")[0]
            or str(curves[i].get("book", "")),
            "x": str(curves[i].get("x", "")),
            "y": str(curves[i].get("y", "")),
            "recorded": str(curves[i].get("book", "")),
            "reason": HISTOGRAM_CUMULATIVE_LINE_NOT_DRAWN,
        }
        for i in other
    ]
    drawn = [{**curves[i], "plotType": "histogram", "histBins": dict(bins)} for i in hist_at]
    return {
        **fig,
        "curves": drawn,
        "legend_labels": without_captions(fig.get("legend_labels") or [], set(other)),
        "curve_sheet_omitted": notes,
    }


def one_layer_mixed(
    b: bytes,
    fig: Mapping[str, Any],
    curves: Sequence[Mapping[str, Any]],
    hist_at: Sequence[int],
    books: Sequence[Any],
) -> dict[str, Any] | None:
    """The layer of a ONE-layer page that mixes histograms with XY curves, as its histogram curves
    alone (unchanged, row-less) and every other curve noted as left out; ``None`` when the page's
    bins do not prove (module docstring)."""
    name = str(fig.get("name") or "")
    cache: dict[str, Any] = {"layers": {name: [(int(fig.get("layer") or 0), len(hist_at))]}}
    hists = [curves[i] for i in hist_at]
    bins, _why = layer_hist_bins(b, name, [fig], fig, hists, books, cache)
    if bins is None or bins.get("norm") != "count":
        return None  # ``opju_hist_page_bins`` gives a page its bins only for a count height (F-805)
    other = [i for i in range(len(curves)) if i not in set(hist_at)]
    notes = list(fig.get("curve_sheet_omitted") or [])
    for i in other:
        sheet = str(curves[i].get("book", ""))
        proven = _is_cumulative_percent(curves[i], hists, bins, books)
        notes.append(
            {
                "book": sheet.rpartition("@")[0] or sheet,
                "x": str(curves[i].get("x", "")),
                "y": str(curves[i].get("y", "")),
                "recorded": sheet,
                "reason": HISTOGRAM_CUMULATIVE_LINE_NOT_DRAWN
                if proven
                else CURVE_OVER_HISTOGRAM_NOT_DRAWN,
            }
        )
    return {
        **fig,
        "curves": [dict(c) for c in hists],
        "legend_labels": without_captions(fig.get("legend_labels") or [], set(other)),
        "curve_sheet_omitted": notes,
    }
