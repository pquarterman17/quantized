"""Hand a page its one row window only when the app draws it as ONE figure (F-480).

``PlotView.rowRange`` is one window for a whole plot, so it can stand for Origin's per-plot data
ranges only on a page the app opens as a single figure: a page of several layers opens as panels,
which take no window from an import. The layer extractor (``opju_curve_window``) frees ranged
curves for every layer and marks them; this pass, which runs once every layer's passes are done and
before ``assess_origin_figures`` drops empty layers, keeps the window on pages that stay one figure
and puts the marked curves back out as ``plot_row_range`` everywhere else.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from quantized.io.origin_project.fidelity import figure_survives
from quantized.io.origin_project.opju_curve_sheets import without_captions, without_positions
from quantized.io.origin_project.opju_curve_window import RANGED, WINDOWED

__all__ = ["resolve_windows"]


def resolve_windows(
    figs: list[dict[str, Any]], source_names: Iterable[str]
) -> list[dict[str, Any]]:
    """``figs`` with every ``row_range`` kept only on a page of exactly one surviving figure."""
    names = list(source_names)
    per_page: dict[str, int] = {}
    for fig in figs:
        if figure_survives(fig, names):
            key = str(fig.get("name", ""))
            per_page[key] = per_page.get(key, 0) + 1
    out: list[dict[str, Any]] = []
    for fig in figs:
        curves = [dict(c) for c in fig.get("curves") or []]
        marked = {i for i, c in enumerate(curves) if c.get(WINDOWED)}
        if not marked and "row_range" not in fig:
            out.append(fig)
            continue
        alone = per_page.get(str(fig.get("name", ""))) == 1 and str(fig.get("name", "")) != ""
        new = {k: v for k, v in fig.items() if alone or k != "row_range"}
        for c in curves:
            c.pop(WINDOWED, None)
        if alone:
            new["curves"] = curves
            out.append(new)
            continue
        notes = list(fig.get("curve_sheet_omitted") or [])
        for i in sorted(marked):
            c = curves[i]
            notes.append(
                {
                    "book": str(c["book"]).partition("@")[0],
                    "x": str(c.get("x", "")),
                    "y": str(c.get("y", "")),
                    "recorded": str(c["book"]),
                    "reason": RANGED,
                }
            )
        new["curves"] = without_positions(curves, marked)
        if marked:
            new["legend_labels"] = without_captions(fig.get("legend_labels") or [], marked)
            new["curve_sheet_omitted"] = notes
        out.append(new)
    return out
