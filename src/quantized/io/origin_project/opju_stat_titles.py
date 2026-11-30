"""Axis titles of a ``.opju`` marginal-histogram page (F-149, plan item 51).

The marginal page (``opju_marginal``) is imported as ONE figure, but its scatter
layer's axis titles were not read: the figure carried none, so the Stat Stage drew
"x" under the plot where Origin draws "A". Layer 1's ``XB`` and ``YL`` objects hold
the Origin templates ``%(?X)`` and ``%(?Y)`` (specimen ``marginal``, read by
``opju_page_titles``), which Origin expands to the plotted columns' labels.

**Resolved only when plain.** A template is expanded to a column's SHORT name when
that column has no long name different from it, no unit and no comment, which is
all the specimen proves (columns ``A`` and ``B``, nothing else set). A column that
carries a long name, a unit or a comment is left unresolved: Origin's expansion
adds those, and no specimen shows how. An unresolved or literal text is not
carried either: only the two proven templates are expanded.

Pure library: bytes, figures and books in, figures out.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.opju_page_titles import page_span, page_title_texts

__all__ = ["apply_stat_titles"]

_TEMPLATES = {"x_title": "%(?X)", "y_title": "%(?Y)"}


def _book_meta(books: Sequence[Any], name: str) -> tuple[dict[str, Any], tuple[str, ...]] | None:
    for bk in books:
        meta = getattr(bk, "metadata", None) or {}
        if str(meta.get("origin_book") or "") == name:
            return meta, tuple(getattr(bk, "units", ()) or ())
    return None


def _plain_x(meta: dict[str, Any], x: str) -> str:
    """The X column's short name when it is plain (module docstring), else ``""``."""
    if str(meta.get("x_column_name") or "") != x:
        return ""
    long_name = str(meta.get("x_column_long") or "")
    comment = (meta.get("column_comments") or {}).get(x)
    if long_name not in ("", x) or meta.get("x_column_unit") or comment:
        return ""
    return x


def _plain_y(meta: dict[str, Any], units: tuple[str, ...], y: str) -> str:
    """The Y column's short name when it is plain (module docstring), else ``""``."""
    names = [str(n) for n in meta.get("origin_column_names") or []]
    labels = [str(n) for n in meta.get("origin_column_labels") or []]
    if y not in names or len(labels) != len(names):
        return ""
    i = names.index(y)
    unit = units[i] if i < len(units) else ""
    if labels[i] not in ("", y) or unit or (meta.get("column_comments") or {}).get(y):
        return ""
    return y


def apply_stat_titles(
    figs: list[dict[str, Any]], b: bytes, books: Sequence[Any]
) -> list[dict[str, Any]]:
    """``figs`` with a marginal figure's ``x_title`` / ``y_title`` (module docstring);
    every other figure is returned as it was."""
    names: dict[str, int] = {}
    for f in figs:
        names[str(f.get("name") or "")] = names.get(str(f.get("name") or ""), 0) + 1
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        curves = fig.get("curves") or []
        one = len(curves) == 1 and curves[0].get("plotType") == "marginal"
        if not name or names[name] != 1 or not one:
            out.append(fig)
            continue
        span = page_span(b, name)
        got = _book_meta(books, str(curves[0].get("book") or ""))
        if span is None or got is None:
            out.append(fig)
            continue
        meta, units = got
        found = page_title_texts(b, span)
        plain = {
            "x_title": _plain_x(meta, str(curves[0].get("x") or "")),
            "y_title": _plain_y(meta, units, str(curves[0].get("y") or "")),
        }
        patch = {
            k: plain[k]
            for k, template in _TEMPLATES.items()
            if plain[k] and found.get(k) == template and not fig.get(k)
        }
        out.append({**fig, **patch})
    return out
