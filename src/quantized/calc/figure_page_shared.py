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

from matplotlib.colors import to_hex

from quantized.calc.figure_legend_name import legend_name, name_kept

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


def legend_look(handle: Any) -> Any:
    """What a legend key looks like (colour, dash, marker, width), or a unique token when unreadable
    (never equal to another key's, so it is never called a repeat)."""
    line = handle.lines[0] if hasattr(handle, "lines") and handle.lines else handle  # errorbar
    try:
        if hasattr(line, "get_linestyle") and hasattr(line, "get_marker"):
            return (
                to_hex(line.get_color()), str(line.get_linestyle()), str(line.get_marker()),
                round(float(line.get_linewidth()), 2),
            )
        return (to_hex(line.get_facecolor()), to_hex(line.get_edgecolor()), "patch")
    except (TypeError, ValueError, AttributeError, IndexError):
        return ("unreadable", id(handle))


def _letter(fig: Any, ax: Any) -> str:
    """The panel's drawn letter without its brackets ("(b)" -> "b"), or "" when it has none."""
    return str(fig.__dict__.get("_qz_panel_letters", {}).get(ax, "")).strip().strip("()[].: ")


def add_page_legend(fig: Any) -> bool:
    """Replace every panel's legend with one page legend. Returns whether one was drawn.

    A row stands for one NAME with one LOOK: the same name and look from several panels is one row;
    anything else is its own row. Two rows that share a look (two different curves in one colour) or
    a name are told apart by the letters of the panels they come from ("signal (a)"). When
    a letter cannot tell them apart (a panel without one, or both in the same panel) the panels keep
    their own legends: an ambiguous shared key is worse than none. Curves are never recoloured.
    """
    rows: list[dict[str, Any]] = []
    for ax in fig.axes:
        h, lab = ax.get_legend_handles_labels()
        for handle, label in zip(h, lab, strict=True):
            text = legend_name(handle) if name_kept(handle) else label
            if not text or label.startswith("_"):
                continue
            look = legend_look(handle)
            row = next((r for r in rows if r["label"] == text and r["look"] == look), None)
            if row is None:
                rows.append({"label": text, "look": look, "handle": handle, "axes": [ax]})
            elif ax not in row["axes"]:
                row["axes"].append(ax)
    if not rows:
        return False
    texts: list[str] = []
    for r in rows:
        clash = [
            o for o in rows if o is not r and (o["look"] == r["look"] or o["label"] == r["label"])
        ]
        if not clash:
            texts.append(r["label"])
            continue
        letters = [_letter(fig, ax) for ax in r["axes"]]
        if not all(letters) or any(
            set(letters) & {_letter(fig, ax) for ax in o["axes"]} for o in clash
        ):
            return False  # per-panel legends stay
        texts.append(f"{r['label']} ({', '.join(letters)})")
    for ax in fig.axes:
        legend = ax.get_legend()
        if legend is not None:
            legend.remove()
    fig.legend(
        [r["handle"] for r in rows], texts, loc="outside lower center",
        ncol=min(len(rows), 4), frameon=False,
    )
    return True
