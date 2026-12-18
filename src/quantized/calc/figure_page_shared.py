"""Page-level options of a grid page: shared axes and one shared legend.

``share_inner_axes`` (the page's "Shared axes", off by default) is for a page whose panels are
linked: where Link X is on, a panel with another panel below it in its column keeps no tick numbers
and no X title; where Link Y is on, a panel with another panel to its left keeps no Y numbers and no
Y title. The outer panels keep theirs. ``page_legend`` removes each panel's own legend and draws ONE
legend below the page (matplotlib's "outside" slot, which the constrained layout reserves room for),
so it covers no data.

Pure layer: mutates the passed figure.
"""

from __future__ import annotations

from typing import Any

__all__ = ["SHARED_GAP", "add_page_legend", "share_inner_axes"]

SHARED_GAP = 0.04  # grid spacing (fraction of a cell) between panels that no longer carry numbers


def _is_twin_right(ax: Any) -> bool:
    return bool(ax.yaxis.get_label_position() == "right")


def share_inner_axes(fig: Any, rows: int, cols: int, link_x: bool, link_y: bool) -> None:
    """Hide the repeated tick numbers and titles of the inner panels of a linked grid."""
    cells = []
    for ax in fig.axes:
        spec = ax.get_subplotspec()
        if spec is not None:
            cells.append((ax, spec))
    for ax, spec in cells:
        if link_x:
            below = any(
                o is not ax
                and o_spec.colspan.start < spec.colspan.stop
                and spec.colspan.start < o_spec.colspan.stop
                and o_spec.rowspan.start >= spec.rowspan.stop
                for o, o_spec in cells
            )
            if below:
                ax.tick_params(axis="x", which="both", labelbottom=False)
                ax.set_xlabel("")
        if link_y and not _is_twin_right(ax):
            left = any(
                o is not ax
                and o_spec.rowspan.start < spec.rowspan.stop
                and spec.rowspan.start < o_spec.rowspan.stop
                and o_spec.colspan.stop <= spec.colspan.start
                for o, o_spec in cells
            )
            if left:
                ax.tick_params(axis="y", which="both", labelleft=False)
                ax.set_ylabel("")


def add_page_legend(fig: Any) -> bool:
    """Replace every panel's legend with one page legend of the panels' labelled series (first
    label wins). Returns whether a legend was drawn."""
    handles: list[Any] = []
    labels: list[str] = []
    for ax in fig.axes:
        h, lab = ax.get_legend_handles_labels()
        for handle, text in zip(h, lab, strict=True):
            if text and not text.startswith("_") and text not in labels:
                handles.append(handle)
                labels.append(text)
    if not handles:
        return False
    for ax in fig.axes:
        legend = ax.get_legend()
        if legend is not None:
            legend.remove()
    fig.legend(handles, labels, loc="outside lower center", ncol=min(len(labels), 4), frameon=False)
    return True
