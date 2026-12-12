"""Normal Q-Q pages of a ``.opju`` (F-148 / F-170): the Stat Stage Q-Q with Origin's options.

Origin's ``plot_prob option:=1`` (specimen ``qq``, Origin 2026b COM, 2026-11-29) builds ONE layer
of four curves from a derived sheet ``Book@N`` (``PlotData1``):

* ``Expected Normal Value`` scatter: X the SORTED sample (``A``), Y ``mean + sd * z`` with ``z``
  the Blom normal quantile of the plotting position ``(i - 3/8) / (n + 1/4)`` (exact to 1e-15);
* ``Reference Line``: ``Y = X`` (two points). So Origin's axes are the sample on X and the
  expected value, in the sample's own units, on Y: the line is the identity, the mean-and-SD line;
* ``Lower`` and ``Upper Percentiles`` (legend names; the column long names read
  ``95% Confidence Band``): ``t -/+ z_c * s * sqrt(1/n + ((t - mean) / s)**2 / (2 n - 3))`` over
  a grid ``t`` the sheet stores (``Percentiles``, 51 values from -0.96 to 1, a placeholder range:
  the saved preview draws the line and bands at the far left of a data-range plot). ``z_c`` is
  the normal ``(1 + level) / 2`` quantile and ``s`` the (n - 1) standard deviation: the file's
  51 rows reproduce to 1e-9.

The sheet's text cells name the source: ``Input Data`` = ``[Book]Sheet!Col(X)`` and
``Distribution`` = ``Normal``.

**The rule** (every part must hold, else the page is left as it was). One layer, four curves of
one derived sheet in the order above; the text cells name a normal Q-Q of a column; exactly ONE
sheet of the source book holds that column, and the sorted copy in the derived sheet equals its
sorted finite values exactly; the expected values, the identity line and both band columns
reproduce from that column's own numbers (above) at the band level the columns' long names give.

Then the page is ONE figure whose curve is ``plotType`` ``"qq"`` on the SOURCE column (the sample
the Stat Stage computes on), with ``qq`` = the Stat Stage options that draw Origin's page:
``orientation`` ``data`` (sample on X), ``line`` ``moment``, ``band`` ``wald`` at the file's
level. Plot title (F-200): ``Normal Q-Q Plot of %(1X)`` expands to the source column's name
only when the derived sheet's X long name proves it (``_plot_title``). The statistics box maps to
``qq.stats`` when it is shown and reproduced (F-900 to F-903, ``opju_qq_stats``). Not carried:
the Y axis is the standard normal quantile where Origin's is
``mean + sd * z`` (another Y scale). The legend names map when the legend is Origin's default
(F-932, ``opju_qq_legend``). The scatter, line and band colours and
the line and band dashes map when they differ from Origin's defaults (F-905,
``opju_qq_looks``). The band is drawn as
Origin's own curve, a VERTICAL interval about ``y = x`` at each sample value
(``calc.statplots_qq``, ``axis="sample"``), not as the horizontal interval at a fixed quantile.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

import numpy as np
from scipy import stats as sps

from quantized.io.origin_project.opju_bar_kinds import book_column
from quantized.io.origin_project.opju_page_titles import page_span, page_title_texts
from quantized.io.origin_project.opju_qq_legend import qq_legend
from quantized.io.origin_project.opju_qq_looks import qq_looks
from quantized.io.origin_project.opju_qq_stats import qq_stats_rows

__all__ = ["apply_qq"]

_SOURCE = re.compile(r"^\[([^\]]+)\][^!]*!Col\(([A-Za-z]+)\)$")
_LEVEL = re.compile(r"^(\d+(?:\.\d+)?)% Confidence Band")
_STYLES = ["scatter", "line", "line", "line"]
_TITLE_TOKEN = "%(1X)"  # the plot title's template for plot 1's X column long name (F-200)


def _meta(books: Sequence[Any], name: str) -> tuple[Any, dict[str, Any]] | None:
    for bk in books:
        meta = getattr(bk, "metadata", {}) or {}
        if str(meta.get("origin_book") or "") == name:
            return bk, meta
    return None


def _text_cells(meta: dict[str, Any]) -> dict[str, str]:
    """The derived sheet's ``label -> value`` text cells (``Input Data``, ``Distribution``)."""
    cols = [v for v in (meta.get("origin_text_columns") or {}).values() if isinstance(v, list)]
    out: dict[str, str] = {}
    for labels in cols:
        for values in cols:
            if values is labels:
                continue
            for lab, val in zip(labels, values, strict=False):
                if isinstance(lab, str) and isinstance(val, str) and val:
                    if lab in ("Input Data", "Distribution"):
                        out[lab] = val
    return out


def _channels(books: Sequence[Any], name: str) -> list[str]:
    found = _meta(books, name)
    return [str(n) for n in (found[1].get("origin_column_names") or [])] if found else []


def _source(
    books: Sequence[Any], text: dict[str, str], sorted_a: np.ndarray
) -> tuple[str, str] | None:
    """``(book, column)`` of the ONE source column whose sorted finite values are ``sorted_a``."""
    m = _SOURCE.match(text.get("Input Data", ""))
    if not m or text.get("Distribution") != "Normal":
        return None
    hits: list[tuple[str, str]] = []
    for bk in books:
        name = str((getattr(bk, "metadata", {}) or {}).get("origin_book") or "")
        if name != m.group(1) and name.rpartition("@")[0] != m.group(1):
            continue
        if m.group(2) not in _channels(books, name):
            continue  # the sample must be a channel the Stat Stage can pick
        col = book_column(books, name, m.group(2))
        if col is None:
            continue
        v = np.sort(col[np.isfinite(col)])
        if v.shape == sorted_a.shape and np.array_equal(v, sorted_a):
            hits.append((name, m.group(2)))
    return hits[0] if len(hits) == 1 else None


def _band_level(meta: dict[str, Any], lower: str, upper: str) -> float | None:
    """The band level both band columns' long names give (``95% Confidence Band``), else None."""
    names = [str(x) for x in meta.get("origin_column_names") or []]
    labels = [str(x) for x in meta.get("origin_column_labels") or []]
    lab = dict(zip(names, labels, strict=False))
    found = [_LEVEL.match(lab.get(c, "")) for c in (lower, upper)]
    pcts = {m.group(1) for m in found if m}
    if None in found or len(pcts) != 1:
        return None
    level = float(next(iter(pcts))) / 100.0
    return level if 0.0 < level < 1.0 else None


def _plot_title(
    raw: bytes | None,
    page: str,
    meta: dict[str, Any],
    x: str,
    source_meta: dict[str, Any],
    col: str,
) -> str:
    """The page's plot title with ``%(1X)`` expanded, or ``""`` when the file does not prove it.

    The title frame holds ``Normal Q-Q Plot of %(1X)`` (F-200). ``%(1X)`` is plot 1's X column,
    the derived sheet's ``x`` (the sorted sample), whose long name is the source column's name
    (``B``): proven only when that long name equals the source column's short name or label, and
    the template appears exactly once.
    """
    span = page_span(raw, page) if raw else None
    text = page_title_texts(raw, span).get("plot_title", "") if raw and span else ""
    long_name = str(meta.get("x_column_long") or "") if str(meta.get("x_column_name")) == x else ""
    names = [str(n) for n in source_meta.get("origin_column_names") or []]
    labels = [str(n) for n in source_meta.get("origin_column_labels") or []]
    own = {col}
    if col in names and len(labels) == len(names):
        own.add(labels[names.index(col)])
    if text.count(_TITLE_TOKEN) != 1 or not long_name or long_name not in own:
        return ""
    return text.replace(_TITLE_TOKEN, long_name)


def _qq_page(
    layers: list[dict[str, Any]], books: Sequence[Any], raw: bytes | None = None
) -> dict[str, Any] | None:
    if len(layers) != 1:
        return None
    layer = layers[0]
    curves = layer.get("curves") or []
    if (
        len(curves) != 4
        or [c.get("style") for c in curves] != _STYLES
        or layer.get("axes_exchanged")
    ):
        return None
    sheet = str(curves[0].get("book") or "")
    if any(str(c.get("book") or "") != sheet or c.get("plotType") for c in curves):
        return None
    (ax, ay), (lx, ly), (bx, bl), (bx2, bu) = ((str(c.get("x")), str(c.get("y"))) for c in curves)
    if "" in (ax, ay, lx, ly, bx, bl, bu) or bx != bx2 or bl == bu:
        return None
    found = _meta(books, sheet)
    cols = [book_column(books, sheet, n) for n in (ax, ay, lx, ly, bx, bl, bu)]
    if found is None or any(c is None for c in cols):
        return None
    sorted_a, expected, line_x, line_y, t, lower, upper = (np.asarray(c, float) for c in cols)
    meta = found[1]
    a = sorted_a[np.isfinite(sorted_a)]
    n = int(a.size)
    src = _source(books, _text_cells(meta), a) if n >= 3 else None
    level = _band_level(meta, bl, bu)
    if src is None or level is None or not np.all(np.diff(a) >= 0):
        return None
    mean, sd = float(np.mean(a)), float(np.std(a, ddof=1))
    z = sps.norm.ppf((np.arange(1, n + 1) - 0.375) / (n + 0.25))
    if not np.allclose(expected[:n], mean + sd * z, rtol=1e-9, atol=1e-9 * sd):
        return None
    if np.isfinite(expected[n:]).any():
        return None
    on_line = np.isfinite(line_x) & np.isfinite(line_y)
    if on_line.sum() < 2 or not np.array_equal(line_x[on_line], line_y[on_line]):
        return None
    grid = np.isfinite(t) & np.isfinite(lower) & np.isfinite(upper)
    if grid.sum() < 2:
        return None
    tg = t[grid]
    crit = sps.norm.ppf(0.5 + level / 2)
    half = crit * sd * np.sqrt(1 / n + ((tg - mean) / sd) ** 2 / (2 * n - 3))
    if not np.allclose(lower[grid], tg - half, rtol=1e-7, atol=1e-9):
        return None
    if not np.allclose(upper[grid], tg + half, rtol=1e-7, atol=1e-9):
        return None
    book, column = src
    qq = {"orientation": "data", "line": "moment", "band": {"method": "wald", "level": level}}
    src_found = _meta(books, book)
    page = str(layer.get("name") or "")
    span = page_span(raw, page) if raw and page else None
    rows = qq_stats_rows(raw, span, meta, np.asarray(found[0].values, float), a)
    if rows:
        qq["stats"] = rows  # Origin's Mean / SD / N / AD / P box, shown and reproduced (F-901)
    qq.update(qq_looks(curves))  # looks beyond Origin's defaults (F-905)
    if names := qq_legend(layer, meta, [ay, ly, bl, bu]):
        qq["legend"] = names  # the legend's four names, the Y columns' comments (F-932)
    out = {**layer, "curves": [{"book": book, "x": "", "y": column, "plotType": "qq"}], "qq": qq}
    title = _plot_title(raw, page, meta, ax, src_found[1], column) if src_found else ""
    if title and not layer.get("plot_title"):
        out["plot_title"] = title
    return out


def apply_qq(
    figs: list[dict[str, Any]], books: Sequence[Any], raw: bytes | None = None
) -> list[dict[str, Any]]:
    """``figs`` with each normal Q-Q page folded into one ``qq`` figure (module docstring)."""
    by_page: dict[str, list[dict[str, Any]]] = {}
    for f in figs:
        if f.get("name"):
            by_page.setdefault(str(f["name"]), []).append(f)
    folded = {
        name: one
        for name, layers in by_page.items()
        if (one := _qq_page(layers, books, raw)) is not None
    }
    if not folded:
        return figs
    return [folded.get(str(f.get("name") or ""), f) for f in figs]
