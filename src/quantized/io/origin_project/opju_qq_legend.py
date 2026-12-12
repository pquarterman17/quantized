"""The legend names of a normal Q-Q page as the Stat Q-Q's ``legend`` option (F-932).

Origin's Q-Q page shows a legend of its four plots (scatter, reference line, lower and upper
percentile lines). Its text is the default template ``\\l(n) %(n)`` per plot, and ``%(n)`` shows
the plot's Y column COMMENT (``Expected Value``, ``Reference Line``, ``Lower Percentiles``,
``Upper Percentiles`` on the derived sheet; the column long names read ``Expected Normal Value``,
``Y``, ``95% Confidence Band``, so the comment, not the long name, is what the legend names:
Origin 2026b saved previews of ``qq_pareto_looks/qq_looks``, F-903). The importer states the
templates as ``legend_labels`` ``["%(1)", .. "%(4)"]``; a page whose legend text was edited reads
other labels (the ``legend_text`` specimen reads none) and maps nothing.

Mapped only when the layer's labels are exactly the four default templates and each of the four
Y columns has a non-blank comment: the names, in plot order. Pure library.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

__all__ = ["qq_legend"]

_DEFAULT = ["%(1)", "%(2)", "%(3)", "%(4)"]
_MAX = 80


def qq_legend(
    layer: Mapping[str, Any], meta: Mapping[str, Any], columns: Sequence[str]
) -> list[str] | None:
    """The four legend names (column comments of ``columns``, the plots' Y columns), or None."""
    if list(layer.get("legend_labels") or []) != _DEFAULT or len(columns) != 4:
        return None
    comments = meta.get("column_comments")
    if not isinstance(comments, Mapping):
        return None
    names = [str(comments.get(c) or "").strip() for c in columns]
    if any(not n or len(n) > _MAX for n in names):
        return None
    return names
