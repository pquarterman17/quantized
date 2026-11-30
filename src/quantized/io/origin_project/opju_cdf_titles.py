"""Axis titles, plot title and legend of a ``.opju`` CDF page (F-141, F-149, plan item 51).

A page made from Origin's ``CDF`` template (``plot_cdf``) imports as a pre-step
line (F-129). Its text objects were not read, so the figure carried no ``x_title`` /
``y_title`` and the plot showed the column labels ("Empirical CDF" on both
axes) where Origin draws ``X`` and ``Percent``, with no title. The frames are read
by ``opju_page_titles``.

**The plot title** is a template: ``CDF Plot of %(1X,@LC)``, ``@LC`` being the
column's Comments. It is resolved from the comment of the first curve's X
column (specimen: the CDF sheet's columns carry the source column's name "B" as
their comment, and Origin's picture reads "CDF Plot of B"); a title that still
holds a ``%(`` placeholder after that is dropped, never shown raw.

**No legend (F-149).** The CDF specimen's page holds a ``Legend`` object (the auto
text ``\\l(1) %(1)``), yet Origin's picture draws none. Such a page's figure carries
``show_legend`` ``False`` and the apply hides quantized's legend, which would
otherwise print "Empirical CDF" on the plot. The legend object's bytes differ from
a drawn legend's only past its text, in a field that 225 other legends of the corpus
share, so no per-object flag is read: the TEMPLATE is the signal, with one specimen
behind it.

Only a one-layer page whose template reads ``CDF`` is touched: no other page
kind has this proven. Pure library: bytes and figures in, figures out.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.opju_layer_kind import page_layer_kind
from quantized.io.origin_project.opju_page_titles import page_span, page_title_texts

__all__ = ["apply_cdf_titles"]

_CDF_PAGE = ((re.compile(rb"(?i)cdf(?![a-z])"), "cdf"),)
_PLACEHOLDER = re.compile(r"%\(1X,@LC\)")


def _x_comment(figure: dict[str, Any], books: Sequence[Any]) -> str:
    """The Comments of the first curve's X column, ``""`` when unknown."""
    curves = figure.get("curves") or []
    if not curves:
        return ""
    book, x = str(curves[0].get("book", "")), str(curves[0].get("x", ""))
    for bk in books:
        meta = getattr(bk, "metadata", {}) or {}
        if str(meta.get("origin_book") or "") == book:
            return str((meta.get("column_comments") or {}).get(x, ""))
    return ""


def apply_cdf_titles(
    figs: list[dict[str, Any]], b: bytes, books: Sequence[Any]
) -> list[dict[str, Any]]:
    """``figs`` with a CDF page's decoded ``x_title`` / ``y_title`` / ``plot_title``
    and ``show_legend`` (module docstring); every other figure is returned as it was."""
    names: dict[str, int] = {}
    for f in figs:
        names[str(f.get("name") or "")] = names.get(str(f.get("name") or ""), 0) + 1
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        if not name or names[name] != 1 or not fig.get("curves"):
            out.append(fig)
            continue
        span = page_span(b, name)
        if span is None or page_layer_kind(b, span[0], name, _CDF_PAGE) is None:
            out.append(fig)
            continue
        found = page_title_texts(b, span)
        patch: dict[str, Any] = {"show_legend": False}
        for key in ("x_title", "y_title"):
            if found.get(key) and not fig.get(key):
                patch[key] = found[key]
        title = found.get("plot_title", "")
        if _PLACEHOLDER.search(title):
            comment = _x_comment(fig, books)
            title = _PLACEHOLDER.sub(comment, title) if comment else ""
        if title and "%(" not in title:
            patch["plot_title"] = title
        out.append({**fig, **patch})
    return out
