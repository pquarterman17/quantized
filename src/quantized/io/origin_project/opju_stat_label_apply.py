"""A box / violin / strip page's tick labels and sub-groups, resolved against its book (F-387+).

``opju_stat_labels`` reads the settings (the bottom labels' row, their prefix, the plots' sub-group
row and gap). This module turns them into what the page SAYS, with the worksheet's label rows, and
puts the RULES on the figure (never a copied list of texts: Origin stores the rule and reads the
text from the columns it draws, so a reordered or swapped column keeps the right name). Each field
is present only when everything it needs is proven, and only when every plotted column has that row:

* ``stat_label_row`` -- ``"comments"`` or ``"long_name"``: the row of a column's labels the category
  axis reads its tick text from (``Axes/X/Labels/BottomLabels/ColumnLabelType``).
* ``stat_label_prefix`` -- the bottom labels' prefix, absent when empty.
* ``stat_group_row`` -- ``"comments"`` when the page groups its plots by the Comments row
  (``SubgroupColLabel`` 3): the columns of one run of equal comments are one group, and the box
  colours repeat by a column's place in its run.
* ``stat_group_pitch`` -- ``0.8`` when the page's bracket ends prove that the boxes of a group stand
  0.8 of a slot apart about the group's middle (``opju_stat_brackets.group_pitch_proof``, F-428);
  absent otherwise (the stage then keeps even slots).
* ``stat_header_band`` -- ``True`` when the page shows the TOP labels with the Comments row (the
  band above the frame, F-1480): the stage draws Origin's default band fill and the comments of
  the drawn columns, equal neighbours merged; only when every plotted column has a comment.
* ``stat_brackets`` -- the page's visible ``Bracket`` objects, data units (``x1, y1, x2, y2`` the
  two arm ends, ``bar`` the level of the bar, F-427); only with ``stat_boxes_at_k``.
* ``stat_boxes_at_k`` -- ``True`` when the page groups by Comments, ``SubgroupGap`` is 0 and the
  layer's x range is ``0.5`` to ``N + 0.5`` (F-386: read back for all 16 pages of
  ``Significance_boxplot.opju``, and for every page of the corpus the decoder accepts, F-389). It
  proves the AXIS the page's notes are in, not a box centre (F-428). Without it no note is drawn on
  the box axis.

Pure library: bytes, figures and books in, figures out.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_brackets import group_pitch_proof, read_brackets
from quantized.io.origin_project.opju_stat_labels import (
    axis_label_fields,
    page_prefix,
    plot_group_fields,
    top_label_row,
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
    if letter and letter == str(meta.get("x_column_name") or ""):  # the X column as a box, F-1308
        long_x = str(meta.get("x_column_long") or "")
        return "" if long_x == letter else long_x
    names = [str(n) for n in meta.get("origin_column_names") or []]
    labels = [str(n) for n in meta.get("origin_column_labels") or []]
    if letter not in names or len(labels) != len(names):
        return ""
    long_name = labels[names.index(letter)]
    # the book keeps the short name where a column has no long name: that is "no long name"
    return "" if long_name == letter else long_name


def _fields(fig: dict[str, Any], region: bytes, meta: dict[str, Any]) -> dict[str, Any]:
    curves = fig["curves"]
    letters = [str(c.get("y") or "") for c in curves]
    patch: dict[str, Any] = {}
    axis = axis_label_fields(region)
    prefix = page_prefix(region)
    if axis is not None and prefix is not None:
        rows = [_row_text(meta, ltr, str(axis["row"])) for ltr in letters]
        if all(rows):
            patch["stat_label_row"] = axis["row"]
            if prefix:
                patch["stat_label_prefix"] = prefix
    if top_label_row(region) == "comments":
        if all(_row_text(meta, ltr, "comments") for ltr in letters):
            patch["stat_header_band"] = True
    group = plot_group_fields(region, len(curves))
    if group is not None and group["col_label"] == 3:
        comments = [_row_text(meta, ltr, "comments") for ltr in letters]
        if all(comments):
            patch["stat_group_row"] = "comments"
            n = len(curves)
            lo, hi = fig.get("x_from"), fig.get("x_to")
            if group["gap"] == 0 and lo == 0.5 and hi == n + 0.5:
                patch["stat_boxes_at_k"] = True
                shown = [x for x in read_brackets(region, 0, len(region)) if not x["hidden"]]
                pitch = group_pitch_proof(shown, comments)
                if pitch is not None:
                    patch["stat_group_pitch"] = pitch
                if shown:  # the brackets Origin shows (a hidden one is not drawn)
                    keys = ("x1", "y1", "x2", "y2", "bar")
                    patch["stat_brackets"] = [{k: x[k] for k in keys} for x in shown]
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
