"""Export side of ``SeriesStyle.hist``: a histogram series (frontend ``lib/histSeries.ts``).

The series bins its OWN Y column on the explicit edges of its spec (``calc.hist_bins``, the one
binning rule both sides share) and draws edge-to-edge bars from zero, translucent in the series
colour with a solid edge, overlaid in file order. The X column of the request is not used.

Resolved once per plot (:func:`resolve_hist`, called from ``figure_bars.stacked_series``): a
histogram can only share a plot with other histograms, and overlaid histograms must share one bin
range (their edges are the plot's one X). A series that cannot be drawn is REFUSED: it draws
nothing and the reason goes to the figure's warnings, so the export never shows a histogram the
screen refused or the other way round.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.figure_bar_look import apply_look, read_look
from quantized.calc.figure_labels import shared_axis_title
from quantized.calc.figure_warnings import note_figure_warning
from quantized.calc.hist_bins import HistRefusal, HistSpec, hist_counts, hist_note, hist_spec

__all__ = [
    "HIST_ALPHA", "HIST_Y_TITLES", "draw_hist", "hist_axis_titles", "hist_reasons", "resolve_hist",
]

HIST_ALPHA = 0.7  # the screen fills a histogram bar at 70 % of the stroke colour

HIST_Y_TITLES = {"count": "Count", "probability": "Probability", "density": "Density"}  # by norm
Style = Mapping[str, Any] | None
Bins = tuple[NDArray[np.float64], NDArray[np.float64]]


def _shape(spec: HistSpec) -> tuple[float, float, float, str]:
    return spec.begin, spec.end, spec.width, spec.last_bin


def hist_reasons(
    values: Sequence[NDArray[np.float64] | None],
    raws: Sequence[Mapping[str, Any] | None],
) -> list[str | None]:
    """For each series, ``None`` (a histogram it can draw, or not a histogram) or the reason it
    is refused. ``raws[i]`` is its wire ``hist`` (``None`` for a series that is not a histogram).
    The shared plot-level rule, in one place for the screen's twin to mirror."""
    specs: list[HistSpec | HistRefusal | None] = []
    for raw in raws:
        if raw is None:
            specs.append(None)
            continue
        try:
            specs.append(hist_spec(raw))
        except HistRefusal as why:
            specs.append(why)
    good = [s for s in specs if isinstance(s, HistSpec)]
    mixed = any(r is None for r in raws)
    out: list[str | None] = []
    for s, v in zip(specs, values, strict=True):
        if s is None:
            out.append(None)
        elif isinstance(s, HistRefusal):
            out.append(str(s))
        elif mixed:
            out.append("a histogram can only share a plot with other histograms")
        elif len({_shape(g) for g in good}) > 1:
            out.append("overlaid histograms must share one bin range, width and last-bin rule")
        else:
            try:
                hist_counts(np.asarray(v, dtype=float), s)
                out.append(None)
            except HistRefusal as why:
                out.append(str(why))
    return out


def resolve_hist(
    series: Sequence[tuple[str, Any]], styles: Sequence[Style] | None
) -> Sequence[Style] | None:
    """``styles`` with each histogram spec given its result: ``hist_bins`` (edges, heights) when
    it can be drawn, else ``hist_refused`` (the note, also sent to the figure's warnings). Untouched
    when no series is a histogram."""
    if not styles or not any(s and s.get("hist") is not None for s in styles):
        return styles
    n = min(len(series), len(styles))
    raws = [(styles[i] or {}).get("hist") for i in range(n)]
    values = [None if raws[i] is None else np.asarray(series[i][1], dtype=float) for i in range(n)]
    why = hist_reasons(values, raws)
    out: list[Style] = list(styles)
    for i in range(n):
        spec = styles[i]
        if spec is None or raws[i] is None:
            continue
        if why[i] is not None:
            note = hist_note(series[i][0], str(why[i]))
            note_figure_warning(note)
            out[i] = {**spec, "hist_refused": note}
            continue
        out[i] = {**spec, "hist_bins": hist_counts(values[i], hist_spec(raws[i]))}  # type: ignore[arg-type]
    return out


def hist_axis_titles(
    x_label: str | None,
    y_label: str | None,
    styles: Sequence[Style] | None,
    series: Sequence[Any],
    overlays: Sequence[bool] | None = None,
) -> tuple[str | None, str | None]:
    """The axis titles of a plot whose every drawn curve is a histogram series, where the caller
    typed none: Y names the bar height ("Count", "Probability", "Density"; "Count / Density" for a
    mix), X the histogrammed column(s) as the shared auto title does ("v (unit)", "v, w"). A title
    the caller gave (``None`` means none; an Origin histogram carries its own) is returned
    unchanged, and so is every plot with a curve that is not a histogram. Twin:
    ``lib/histSeries.histTitles``."""
    if not styles or (x_label is not None and y_label is not None):
        return x_label, y_label
    flags = list(overlays or [])
    idx = [i for i, s in enumerate(series) if s.axis == 0 and not (i < len(flags) and flags[i])]
    raws = [(styles[i] or {}).get("hist") if i < len(styles) else None for i in idx]
    if not idx or any(r is None for r in raws):
        return x_label, y_label
    norms = [str(r.get("norm", "count")) for r in raws if r is not None]
    heights = list(dict.fromkeys(HIST_Y_TITLES.get(n, "Count") for n in norms))
    x = x_label if x_label is not None else shared_axis_title([series[i] for i in idx])
    return x, y_label if y_label is not None else " / ".join(heights)


def draw_hist(
    ax: Any, label: str, kw: Mapping[str, Any], spec: Mapping[str, Any]
) -> tuple[Any, Any]:
    """``(artist, colour)`` of one resolved histogram series: edge-to-edge bars from zero; a
    refused series draws nothing (an empty line, kept out of the legend)."""
    bins: Bins | None = spec.get("hist_bins")
    if bins is None:
        (line,) = ax.plot([], [], label="_nolegend_")
        return line, line.get_color()
    edges, heights = bins
    ax.set_xlim(float(edges[0]), float(edges[-1]))  # the bins' own range, as the canvas has it
    bars = ax.bar(
        edges[:-1], heights, width=np.diff(edges), align="edge", label=label,
        color=kw.get("color"), alpha=HIST_ALPHA,
    )
    if not bars.patches:
        return bars, kw.get("color")
    face = bars.patches[0].get_facecolor()
    edge = (*face[:3], 1.0)
    for patch in bars.patches:
        patch.set_edgecolor(edge)
        patch.set_linewidth(float(kw.get("linewidth", 1.0)))
    look = read_look(spec)  # fill, opacity, pattern, border (figure_bar_look), as the canvas
    if look:  # the legend entry is the first patch, so it follows
        line_pt = float(kw.get("linewidth", 1.0))
        apply_look(bars.patches, kw.get("color"), look, alpha=HIST_ALPHA, line_pt=line_pt)
        face = bars.patches[0].get_facecolor()
    return bars, face
