"""Export side of the Stat Stage's multi-column histogram (frontend
``Stage/statHistMulti.ts`` + ``statRenderHist.ts``): several columns binned on
shared edges (``calc.statplots.histogram_multi``), each drawn as translucent
bars in its own palette colour (alpha 0.45, opaque edge, like the canvas)
with a legend of the column names (when there is more than one). ``stack`` stacks the series
(``statplots_stack.stack_geometry``) instead of overlaying them, ``percent`` (with ``stack``)
normalises each bin to 100 %; ``side`` puts the k bars of a bin next to each other, each 1/k of
the bin wide minus a gap (``statplots_stack.side_geometry``)."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
from matplotlib.colors import to_rgba

from quantized.calc.axis_breaks import apply_y_breaks
from quantized.calc.figure_hist_opts import draw_extras, uses_options
from quantized.calc.figure_legend_name import plain_legend
from quantized.calc.statplots import histogram as _histogram
from quantized.calc.statplots import histogram_multi
from quantized.calc.statplots_breaks import breaks_apply
from quantized.calc.statplots_hist_breaks import hist_tops, hist_value_domain
from quantized.calc.statplots_hist_opts import histogram_options
from quantized.calc.statplots_stack import side_geometry, stack_geometry

__all__ = ["draw_histogram_multi", "draw_histogram_one", "is_multi"]


def is_multi(data: Any) -> bool:
    """True when ``data`` is a list of columns rather than one sample."""
    return len(data) > 0 and all(np.ndim(g) >= 1 for g in data)


def draw_histogram_multi(
    ax: Any,
    data: Sequence[Any],
    labels: Sequence[str] | None,
    bins: str | int,
    colors: Sequence[str | None] | None,
    *,
    stack: bool = False,
    percent: bool = False,
    side: bool = False,
    opts: dict[str, Any] | None = None,
    fit: str | None = None,
    line_width: float = 1.5,
) -> None:
    """``opts`` (a request's ``dist3``) may carry ``stack`` / ``percent`` / ``side`` instead of
    the flags, ``legend`` (False: no series legend, the plot's own legend setting) and
    ``breaks``: elided stretches of the count axis (more than one series), sized from the plot's
    own final domain (``calc.statplots_hist_breaks``)."""
    stack = stack or bool((opts or {}).get("stack"))
    percent = percent or bool((opts or {}).get("percent"))
    side = side or bool((opts or {}).get("side"))
    if percent and not stack:
        raise ValueError("a 100 % histogram is a stacked one")
    if side and stack:
        raise ValueError("a histogram is stacked or side by side, not both")
    cols = [np.asarray(g, dtype=float).ravel() for g in data]
    o = opts or {}
    if uses_options(o):  # fixed bins, a height, a cumulative line, a fitted curve (one module)
        h = histogram_options(
            cols, bins=bins, fixed=o.get("fixed"), height=o.get("height"),
            cumulative=bool(o.get("cumulative")), fit=fit, log=bool(o.get("log")),
        )
    else:
        h = histogram_multi(cols, bins=bins, log=bool(o.get("log")))
    edges = np.asarray(h["edges"])
    bars = stack_geometry(h, percent)["bars"] if stack else None
    # Clustered; one series alone is the plain histogram.
    placed = side_geometry(h)["bars"] if side and len(h["series"]) > 1 else None
    for i, s in enumerate(h["series"]):
        c = colors[i] if colors and i < len(colors) else None
        kw: dict[str, Any] = (
            {"facecolor": to_rgba(c, 0.45), "edgecolor": c} if c else {"alpha": 0.45}
        )
        heights = [b[3] - b[2] for b in bars[i]] if percent and bars else s["counts"]
        # Side by side: each bar its own x range inside the bin (the geometry the canvas draws).
        xs = [x[0] for x in placed[i]] if placed else edges[:-1]
        widths = [x[1] - x[0] for x in placed[i]] if placed else np.diff(edges)
        cont = ax.bar(
            xs, heights, width=widths, align="edge", linewidth=0.5,
            bottom=[b[2] for b in bars[i]] if bars else None,
            label=labels[i] if labels and i < len(labels) else f"column {i + 1}", **kw,
        )
        for p in cont.patches:
            p.set_gid(f"hist-bar-{i}")
    if uses_options(o):
        draw_extras(ax, h, labels, colors, o, line_width)
    elif len(h["series"]) > 1 and o.get("legend", True):
        plain_legend(ax)
    breaks = (opts or {}).get("breaks")
    if breaks:
        if not breaks_apply("histogram", {"series": len(h["series"]), "fit": False}):
            raise ValueError("a break needs a numeric Y axis")
        domain = hist_value_domain(hist_tops(h, stack, percent), percent)
        ax.set_ylim(*domain)
        apply_y_breaks(ax, breaks, extent=domain)


def draw_histogram_one(
    ax: Any, sample: Any, bins: str | int, fit: str | None, color: str | None, line_width: float,
    opts: dict[str, Any] | None = None,
) -> None:
    """The plain one-column histogram: the named bin rule, a density when a fit is drawn
    (``opts["log"]``: log-spaced bins over the values above zero)."""
    log = bool((opts or {}).get("log"))
    h = _histogram(sample, bins=bins, density=fit is not None, fit=fit, log=log)
    sample = np.asarray(sample, dtype=float)
    if log:
        sample = sample[np.isfinite(sample) & (sample > 0)]
    edges = np.asarray(h["edges"])
    # The canvas: each bin filled at alpha 0.45, edged opaque, in that colour.
    colors: dict[str, Any] = (
        {"color": to_rgba(color, 0.45), "edgecolor": color} if color
        else {"color": "0.6", "edgecolor": "white"}
    )
    ax.hist(sample, bins=edges, density=fit is not None, linewidth=0.5, **colors)
    if fit is not None and "fit" in h:
        ax.plot(h["fit"]["x"], h["fit"]["pdf"], color="0.1", linewidth=line_width)
