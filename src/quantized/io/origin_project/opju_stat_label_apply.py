"""A box / violin / strip page's tick labels and sub-groups, resolved against its book (F-387+).

``opju_stat_labels`` reads the settings (the bottom labels' row, their prefix, the plots' sub-group
row and gap). This module turns them into what the page SAYS, with the worksheet's label rows, and
puts three fields on the figure; each is present only when everything it needs is proven:

* ``stat_tick_labels`` -- one text per plotted column (the category axis' tick label): the prefix
  and the row of the column's labels the page names (``comments`` or ``long_name``). Equal
  neighbours are Origin's merged cells; a renderer may merge them, never invent text.
* ``stat_groups`` -- one group index per plotted column, when the page groups its plots by the
  Comments row (``SubgroupColLabel`` 3): runs of equal non-empty comments. The box colours repeat by
  position inside the group and the page's own legend names those positions.
* ``stat_boxes_at_k`` -- ``True`` when box k sits at x = k on this page (Origin's note positions
  are in those units): the page groups by Comments, ``SubgroupGap`` is 0 and the layer's x range is
  ``0.5`` to ``N + 0.5`` (F-386: read back for all 16 pages of ``Significance_boxplot.opju``,
  and for every page of the corpus the decoder accepts, F-389). Without it no note is drawn on
  the box axis.

Pure library: bytes, figures and books in, figures out.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_labels import (
    axis_label_fields,
    page_prefix,
    plot_group_fields,
)

__all__ = ["apply_stat_labels"]

_KINDS = frozenset({"box", "violin", "strip"})


def _book(books: Sequence[Any], name: str) -> dict[str, Any] | None:
    for bk in books:
        meta = getattr(bk, "metadata", None) or {}
        if str(meta.get("origin_book") or "") == name:
            return dict(meta)
    return None


def _row_text(meta: dict[str, Any], letter: str, row: str) -> str:
    """The text of ``letter``'s label row (``""`` when it is empty or unknown)."""
    if row == "comments":
        return str((meta.get("column_comments") or {}).get(letter) or "")
    names = [str(n) for n in meta.get("origin_column_names") or []]
    labels = [str(n) for n in meta.get("origin_column_labels") or []]
    if letter not in names or len(labels) != len(names):
        return ""
    long_name = labels[names.index(letter)]
    # the book keeps the short name where a column has no long name: that is "no long name"
    return "" if long_name == letter else long_name


def _runs(texts: Sequence[str]) -> list[int]:
    """Group index per entry: a new group where the text changes."""
    out: list[int] = []
    for i, t in enumerate(texts):
        out.append(out[-1] + (t != texts[i - 1]) if i else 0)
    return out


def _fields(fig: dict[str, Any], region: bytes, meta: dict[str, Any]) -> dict[str, Any]:
    curves = fig["curves"]
    letters = [str(c.get("y") or "") for c in curves]
    patch: dict[str, Any] = {}
    axis = axis_label_fields(region)
    prefix = page_prefix(region)
    if axis is not None and prefix is not None:
        rows = [_row_text(meta, ltr, str(axis["row"])) for ltr in letters]
        if all(rows):
            patch["stat_tick_labels"] = [prefix + r for r in rows]
    group = plot_group_fields(region, len(curves))
    if group is not None and group["col_label"] == 3:
        comments = [_row_text(meta, ltr, "comments") for ltr in letters]
        if all(comments):
            patch["stat_groups"] = _runs(comments)
            n = len(curves)
            lo, hi = fig.get("x_from"), fig.get("x_to")
            if group["gap"] == 0 and lo == 0.5 and hi == n + 0.5:
                patch["stat_boxes_at_k"] = True
    return patch


def apply_stat_labels(
    figs: list[dict[str, Any]], b: bytes, books: Sequence[Any]
) -> list[dict[str, Any]]:
    """``figs`` with the fields of the module docstring on every box / violin / strip page whose
    settings read; every other figure is returned as it was."""
    count: dict[str, int] = {}
    for f in figs:
        count[str(f.get("name") or "")] = count.get(str(f.get("name") or ""), 0) + 1
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        curves = fig.get("curves") or []
        kinds = {c.get("plotType") for c in curves}
        if not name or count[name] != 1 or len(kinds) != 1 or not kinds <= _KINDS:
            out.append(fig)
            continue
        books_of = {str(c.get("book") or "") for c in curves}
        span = page_span(b, name)
        meta = _book(books, next(iter(books_of))) if len(books_of) == 1 else None
        if span is None or meta is None:
            out.append(fig)
            continue
        out.append({**fig, **_fields(fig, b[span[0] : span[1]], meta)})
    return out
