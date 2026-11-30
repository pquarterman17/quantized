"""Axis titles and plot title of a ``.opju`` CDF page (F-141, plan item 51).

A page made from Origin's ``CDF`` template (``plot_cdf``) imports as a pre-step
line (F-129). Its text objects were not read: the objects of a file written by
Origin 2026b keep their text in a frame the routed text scan
(``opju_figure_text``) does not know, so the figure carried no ``x_title`` /
``y_title`` and the plot showed the column labels ("Empirical CDF" on both
axes) where Origin draws ``X`` and ``Percent``, with no title.

**The frame.** After an object's name header (``XB`` bottom axis title, ``YL``
left axis title, ``_PTITLE`` plot title) the text is ``86 01 80 85 <tlen>
<text> 00`` (axis titles) or ``86 01 06 82 03 80 <2 bytes> <tlen> <text> 00``
(the plot title), ``tlen`` counting the text and its NUL exactly. Both are read
strictly (exact length, NUL, printable ASCII), within a short window after the
header and before the next one; anything else is no title.

**The plot title** is a template: ``CDF Plot of %(1X,@LC)``, ``@LC`` being the
column's Comments. It is resolved from the comment of the first curve's X
column (specimen: the CDF sheet's columns carry the source column's name "B" as
their comment, and Origin's picture reads "CDF Plot of B"); a title that still
holds a ``%(`` placeholder after that is dropped, never shown raw.

Only a one-layer page whose template reads ``CDF`` is touched: no other page
kind has this proven. Pure library: bytes and figures in, figures out.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.opju_figure_curves import opju_pages
from quantized.io.origin_project.opju_figure_text import _object_headers
from quantized.io.origin_project.opju_layer_kind import page_layer_kind

__all__ = ["apply_cdf_titles"]

_CDF_PAGE = ((re.compile(rb"(?i)cdf(?![a-z])"), "cdf"),)
_BUCKET = {"XB": "x_title", "YL": "y_title", "_PTITLE": "plot_title"}
_WINDOW = 400  # bytes after a header searched for its text
# axis title frame, plot title frame (module docstring); group 1 = tlen
_FRAMES = re.compile(rb"\x86\x01(?:\x80\x85|\x06\x82\x03\x80..)([\x02-\x7f])", re.DOTALL)
_PLACEHOLDER = re.compile(r"%\(1X,@LC\)")


def _text_after(b: bytes, start: int, stop: int) -> str:
    """The strict framed text between ``start`` and ``stop``, ``""`` if none."""
    for m in _FRAMES.finditer(b, start, min(stop, start + _WINDOW)):
        tlen = m.group(1)[0]
        raw = b[m.end() : m.end() + tlen - 1]
        if len(raw) == tlen - 1 and b[m.end() + tlen - 1 : m.end() + tlen] == b"\x00":
            if raw and all(0x20 <= c < 0x7F for c in raw):
                return raw.decode("ascii").strip()
    return ""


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
    (module docstring); every other figure is returned as it was."""
    names: dict[str, int] = {}
    for f in figs:
        names[str(f.get("name") or "")] = names.get(str(f.get("name") or ""), 0) + 1
    pages = opju_pages(b)
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        if not name or names[name] != 1 or not fig.get("curves"):
            out.append(fig)
            continue
        span = next(
            (
                (off, pages[i + 1][0] if i + 1 < len(pages) else len(b))
                for i, (off, page) in enumerate(pages)
                if page == name
            ),
            None,
        )
        if span is None or page_layer_kind(b, span[0], name, _CDF_PAGE) is None:
            out.append(fig)
            continue
        headers = [(p, n) for p, n in _object_headers(b, *span)]
        found: dict[str, str] = {}
        for i, (pos, hname) in enumerate(headers):
            bucket = _BUCKET.get(hname)
            if bucket is None or bucket in found:
                continue
            stop = headers[i + 1][0] if i + 1 < len(headers) else span[1]
            text = _text_after(b, pos, stop)
            if text:
                found[bucket] = text
        patch: dict[str, str] = {}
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
