"""An imported dots-plus-a-line-per-row page's look on the paired export (F-1236).

The twin of ``Stage/statPairedImport.ts``: each column's marker (shape, colour), the connecting
line, a legend key in a thin frame and no X tick labels. Sizes arrive as SHARES OF THE PLOT'S
WIDTH (``rel``, ``lib/statPairedLook.ts``) and are turned into points once the layout is final
(:func:`scale_pair_look`: the axes' width in points), so the figure keeps the page's proportions at
any export size, as the screen does at any window size.

Pure drawing on a matplotlib ``Axes``; the request model is ``PairedLook`` in
``routes/export_statplots_dist3``.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.figure_labels import safe_mathtext_label
from quantized.heavy_import import heavy_imports

__all__ = ["MARKERS", "scale_pair_look", "style_pair_look"]

#: The app's marker name -> matplotlib marker (the screen paints the same outlines).
MARKERS = {"circle": "o", "square": "s", "triangle": "^", "downtriangle": "v", "diamond": "D"}
_FALLBACK_PT = 6.0  # a marker or line before the layout is final; replaced by ``scale_pair_look``


def style_pair_look(ax: Any, look: Mapping[str, Any], lines: Any, *, legend: bool) -> list[Any]:
    """Apply ``look`` to a drawn paired plot: re-colour its ``lines`` collection and re-draw each
    column's markers in its own shape and colour. Returns the artists ``scale_pair_look`` sizes
    (the line collection, then one scatter per column)."""
    marks: Sequence[Mapping[str, Any]] = look["marks"]
    line = look.get("line")
    if lines is not None and line:
        lines.set_color([line["color"]])
        lines.set_alpha(1.0)
    cols = [c for c in list(ax.collections) if str(c.get_gid() or "").startswith("paired-col-")]
    cols += [c for c in ax.collections if c.get_gid() in ("paired-before", "paired-after")]
    cols.sort(
        key=lambda c: (
            0
            if c.get_gid() == "paired-before"
            else 1
            if c.get_gid() == "paired-after"
            else int(c.get_gid().rsplit("-", 1)[1])
        )
    )
    out = [lines] if lines is not None else []
    for k, coll in enumerate(cols):
        m = marks[min(k, len(marks) - 1)]
        pts = coll.get_offsets()
        coll.remove()
        art = ax.scatter(
            pts[:, 0],
            pts[:, 1],
            s=_FALLBACK_PT**2,
            marker=MARKERS[m["shape"]],
            color=m["color"],
            linewidths=0,
            zorder=3,
            gid=f"paired-col-{k}",
        )
        out.append(art)
    if look.get("no_x_labels"):
        ax.tick_params(axis="x", labelbottom=False, bottom=False)  # Origin draws no X axis there
    ax.figure._qz_pair_look = {"legend": legend, "look": dict(look)}  # read by scale_pair_look
    return out


def scale_pair_look(fig: Any, ax: Any) -> None:
    """Size the markers and the line from the axes' width in points (the layout is final), then
    add the key. A figure that holds no pair look is left alone."""
    held = getattr(fig, "_qz_pair_look", None)
    if not held:
        return
    look = held["look"]
    width_pt = float(fig.get_size_inches()[0]) * 72.0 * float(ax.get_position().width)
    line = look.get("line")
    lw = max(0.5, float(line["rel"]) * width_pt) if line else None
    for art in ax.collections:
        gid = str(art.get_gid() or "")
        if gid.startswith("paired-col-"):
            m = look["marks"][min(int(gid.rsplit("-", 1)[1]), len(look["marks"]) - 1)]
            art.set_sizes([(max(2.0, float(m["rel"]) * width_pt)) ** 2])
        elif gid == "paired-lines" and lw is not None:
            art.set_linewidths([lw])
    labels = look.get("key")
    if labels and held["legend"]:
        with heavy_imports("matplotlib.lines"):
            from matplotlib.lines import Line2D
        handles = [
            Line2D(
                [],
                [],
                color=(line or {}).get("color", "black"),
                lw=lw or 1.0,
                marker=MARKERS[m["shape"]],
                markerfacecolor=m["color"],
                markeredgecolor=m["color"],
                markersize=min(max(2.0, float(m["rel"]) * width_pt), 9.0),
                label=safe_mathtext_label(str(s)),
            )
            for s, m in zip(labels, look["marks"], strict=False)
        ]
        leg = ax.legend(
            handles=handles,
            loc="best",
            frameon=True,
            fancybox=False,
            framealpha=1.0,
            edgecolor="black",
        )
        leg.get_frame().set_linewidth(0.8)
