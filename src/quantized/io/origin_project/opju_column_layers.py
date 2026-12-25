"""Several column plots of ONE upright layer over a numeric X, alone or beside lines: XY bars.

Origin draws a column plot (203) as bars whatever else its layer holds: a line + symbol plot on
the same X, a second column plot, a group of them. The importer drew ONE column plot of a layer as
bars and gave up on two or more (``opju_stat_plots._single_column_only`` took their kind away, so
they drew as lines through the bar tops: ``SOP_meas`` Graph51, a group of three columns, three
line + symbol plots and one more column). The XY stage has every piece the picture needs: a column
plot is a ``bars`` series at its X, a plot group stands side by side (``barSide``, the first plot
on the left) and plots that are each their own stand at one position, the later over the earlier
(``opju_text_bars`` draws the same over text categories; Origin's own pictures of ``LSA_fig6``
Graph6 / 8 and of the pages named in ledger F-1803).

**The rule** (every part required, else the layer is left as it was):

* the layer is upright (``axes_exchanged`` read and clear) and no other stage took it (a grouped /
  stacked chart of the Stat Stage, the text-category layers);
* it holds two or more ``"column"`` plots and every other plot is a plain line / symbol plot;
* EVERY plot of the layer, the lines too, is drawn against one column of one book, and that column
  is not a Text column: the bar's width is a share of the smallest step of the plot's X grid, which
  is the bars' own X only then (a line on a denser X beside them would thin the bars);
* the column plots are at most ONE plot group (a head and the members that follow it, two or more
  plots) and any number of plots of their own: two groups have no place in one slot.

A STACKED layer (``layer_stacked``, ``Stack/Offset`` 1) is drawn stacked (``barStack``) when the
group is every plot of it and ``stack_percent`` is read and clear, else left as it was.

The group's plots carry ``barSide`` and the figure ``xy_column_bars``. Origin's bar width is read
where the record states it (``barCluster``, F-795); the figure says ``bar_marks_not_decoded`` for
the rest, as every bar layer does.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.opju_category_bars import text_cells

__all__ = ["XY_COLUMNS", "numeric_columns_xy"]

XY_COLUMNS = "xy_column_bars"  # figure: its column plots are XY bar series over a numeric X
BARS_BENEATH = "bars_beneath_lines"  # figure: the bar group is listed before every line plot
_OTHER_STAGE = ("bar_layout", "xy_text_bars", "bar_categories")


def _one_group_at_most(roles: Sequence[object]) -> list[int] | None:
    """Positions (among the column plots) of the one plot group, ``[]`` when every plot is its
    own; ``None`` when a role is unread, a member has no head, a head has no member or there are
    two groups."""
    group: list[int] = []
    closed = False
    for i, role in enumerate(roles):
        if role == "head":
            if group:
                return None
            group = [i]
        elif role == "member":
            if not group or closed or group[-1] != i - 1:
                return None
            group.append(i)
        elif role == "standalone":
            closed = closed or bool(group)
        else:
            return None
    return None if len(group) == 1 else group


def numeric_columns_xy(fig: dict[str, Any], books: Sequence[Any]) -> dict[str, Any]:
    """``fig`` with its column plots kept as XY bars (module docstring: the group's plots flagged
    ``barSide``, the figure ``xy_column_bars``), or ``fig`` itself when the layer does not prove."""
    curves = [dict(c) for c in fig.get("curves") or []]
    if fig.get("axes_exchanged") is not False or any(fig.get(k) for k in _OTHER_STAGE):
        return fig
    at = [i for i, c in enumerate(curves) if c.get("plotType") == "column"]
    if len(at) < 2 or any(c.get("plotType") not in (None, "column") for c in curves):
        return fig
    xs = {(str(c.get("book") or ""), str(c.get("x") or "")) for c in curves}
    if len(xs) != 1:
        return fig
    book, x = next(iter(xs))
    if not book or not x or text_cells(books, book, x) is not None:
        return fig
    group = _one_group_at_most([curves[i].get("plotGroup") for i in at])
    if group is None:
        return fig
    if fig.get("layer_stacked"):
        # a STACKED layer is never drawn side by side: proven only as one group of columns that is
        # every plot of the layer, at its values (no 100 % flag); else left as it was
        if fig.get("stack_percent") is not False or not len(group) == len(at) == len(curves):
            return fig
        for c in curves:
            c["barStack"] = True
    else:
        for k in group:
            curves[at[k]]["barSide"] = True
    # Origin paints a layer's plots in list order: where the group stands before every line, the
    # lines lie over it. A layer split over its two Y scales keeps that in this mark alone.
    lines = [i for i, c in enumerate(curves) if i not in at]
    beneath = bool(group and lines) and at[group[-1]] < lines[0]
    return {
        **fig,
        "curves": curves,
        XY_COLUMNS: True,
        "bar_marks_not_decoded": True,
        **({BARS_BENEATH: True} if beneath else {}),
    }
