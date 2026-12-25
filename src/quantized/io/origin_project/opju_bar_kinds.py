"""Column, bar, stacked and pie plots of a ``.opju`` layer: drawn as Origin does, or left out.

**The plot type** is byte 76 of the curve record (``opju_plot_kinds``), equal
to Origin C ``DataPlot::GetPlotType()`` on every plot of the 231 built
``tools/plot_corpus`` specimens (Origin 2026b Student, 2026-11-15): 203
column, 213 stacked column, 214 stacked area, 215 horizontal bar; 205, 207,
208, 216 and 218 are kinds quantized has no renderer for; the pie family 225
is a pie / doughnut when its record reads (``opju_pie``: a one-layer page
gets ``figure["pie"]``, drawn by the Pie window).
``opju_plot_kinds.apply_plot_kind`` marks each such curve with a provisional
``plotType``; this pass resolves it per LAYER, because what Origin draws
depends on the layer's other plots:

* **the layer turns the bars, not the plot type.** A layer whose X and Y
  axes are exchanged (``axes_exchanged``, ``opju_layer_record.layer_flags``)
  is Origin's horizontal bar layout: its one bar (215) or column (203) plot
  of a one-layer page is drawn sideways (``"bar"``, ``lib/uplotOrient``);
  anything else in such a layer is left out (grouped / stacked sideways bars
  are not drawn). In an upright layer a 215 plot is drawn upright, i.e. it is
  Origin's column (``SOP_meas`` Graph67, ``Graph_Template`` Graph1 previews),
  and follows the column rules below. A 215 plot whose layer flag could not
  be read is left out (orientation unknown), with any column beside it.
* **one series = no stacking.** A stack of one series is the series itself
  (Origin stacks each plot on the ones before it). So a layer's ONLY
  stacked-area plot is quantized's ``"area"`` (fill down to Y = 0, the 204
  look) and its only stacked-column plot is a ``"column"`` -- unless the
  layer is a 100 % stack, whose one series is a flat 100 %.
* **several column series** (203, or 213): Origin draws them side by side
  (203) or stacked (213) per X, the 213 stack normalised to 100 % when the
  layer's ``stack_percent`` flag is set (else the page template:
  ``StackColP`` 100 %, ``StackColumn`` plain; neither: left out). That is the Stat
  Stage bar chart grouped by the X column with one bar per row, so the
  figure gets ``bar_layout`` ``"grouped"`` / ``"stacked"`` when every curve
  of a one-layer page is one, all on one sheet against the sheet's own X
  column (another X column never reaches the stage), no curve has
  an error bar and that X (from the imported book) holds unique, evenly
  spaced values where it is finite -- the frontend then opens the Stat Stage
  (``originFigureSelection.figureBarState``; the stage offers X as a group
  only for that pick, ``statPicks.withPickedXGroup``). A category is one
  row, so its bar IS the row's value (n = 1: no error whisker). Otherwise several 203 series draw as
  before (by their line style, ``opju_stat_plots``).
* **several stacked areas / stacked bars** (214 / 216) of a one-layer page on
  one X, 100 % flag read and off, keep their ``plotType`` and draw as the
  gallery's stacked series (``opju_stack_series``).
* **a stack of one bar** (216) in an exchanged one-layer page with the 100 %
  flag read and clear is the plain horizontal bar (``"bar"``, F-221).
* **anything else** -- a grouped sideways layer, a stack whose 100 % flag is
  unknown, a stacked layer of a multi-layer page, a 100 % stack of one bar, a
  ``"not_drawn"`` kind -- is LEFT OUT (``plot_type_not_drawn``): drawn as
  lines these show values where Origin shows none (a bar-of-pie, the
  unstacked tops of a stack).

**The template signal** (``opju_layer_kind.page_layer_kind``, the fallback
when the layer record does not authenticate): the page header names the
template the graph was made from, cut to 9 characters. Origin's
stacked-column template is ``StackColumn`` (``StackColu``) and its 100 %
stacked one is cut to ``StackColP``; both read back 213 (plan: "270 -> 213";
``fig_6_a`` Graph2's preview runs 0..100 % from raw counts). It is not
necessary: ``Fig_3`` Graph2 is a 100 % stack on a ``MergeGrap`` page, and the
layer's own flag says so (``opju_layer_record``). Every corpus 213 layer has
an authenticated record, so the template is not consulted there.

Evidence and the per-page gallery check against Origin's saved previews are in
``docs/origin_re/plot_kinds.md``.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

import numpy as np

from quantized.io.origin_project.opju_category_bars import (
    BAR_CATEGORIES,
    TEXT_X_BAR,
    all_text_x,
    category_curves,
    category_layout,
)
from quantized.io.origin_project.opju_column_layers import numeric_columns_xy
from quantized.io.origin_project.opju_curve_sheets import without_captions, without_positions
from quantized.io.origin_project.opju_figure_curves import opju_pages
from quantized.io.origin_project.opju_float_vector import (
    DATA_MARKS,
    DATA_MARKS_NOT_DECODED,
    SCRATCH_KEYS,
    resolve_marks,
)
from quantized.io.origin_project.opju_label_dataset import x_is_indexed
from quantized.io.origin_project.opju_layer_kind import page_layer_kind
from quantized.io.origin_project.opju_pie import PIE_MARKS_NOT_DECODED, pie_spec
from quantized.io.origin_project.opju_sideways_group import (
    grouped_turned,
    stacked_turned,
    unproven,
)
from quantized.io.origin_project.opju_stack_series import stacks_as_series
from quantized.io.origin_project.opju_text_bars import XY_BARS, text_bars_xy

__all__ = [
    "BAR_LAYOUT",
    "BAR_MARKS_NOT_DECODED",
    "PLOT_TYPE_NOT_DRAWN",
    "apply_bar_kinds",
    "book_column",
]

PLOT_TYPE_NOT_DRAWN = "plot_type_not_drawn"
# a column plot over a text X on a sheet the category chart (``opju_category_bars``) does not cover
TEXT_X_NOT_DRAWN = "text_x_bars_not_drawn"
BAR_LAYOUT = "bar_layout"  # "grouped" / "stacked": the Stat Stage bar chart
# drawn, but with quantized's own bar width and gaps (Origin's not decoded; the fill, border and
# pattern are: ``curve_style_bar``)
BAR_MARKS_NOT_DECODED = "bar_marks_not_decoded"
_TEMPLATES = (
    (re.compile(rb"(?i)stackcolp"), "percent"),
    (re.compile(rb"(?i)stackcolu"), "stacked"),
)
_PIE_TEMPLATES = (  # bar-of-pie first: its name holds "Pie"
    (re.compile(rb"(?i)(bar|pie)ofpie"), "bar_of_pie"),
    (re.compile(rb"(?i)doughnut"), "doughnut"),
    (re.compile(rb"(?i)pie"), "pie"),
)
_PROVISIONAL = frozenset(
    {
        "stacked_column", "stacked_area", "stacked_bar", "bar",
        "not_drawn", "pie", "floating", "vector",
    }
)
# provisional curve keys, read here and dropped
_SCRATCH = ("plotGroup", "pieHole", "pieAzimuth", "pieCcw", TEXT_X_BAR, *SCRATCH_KEYS)


def book_column(books: Sequence[Any], book: str, col: str) -> np.ndarray | None:
    """Column ``col`` of the imported book ``book`` as floats: its X (``.time``)
    when ``col`` is the book's X -- or a text X that never became numeric,
    whose ``.time`` is the row index -- else the named column; ``None`` when
    the book or column is not there."""
    for bk in books:
        meta = getattr(bk, "metadata", {}) or {}
        if str(meta.get("origin_book") or "") != book:
            continue
        names = [str(n) for n in meta.get("origin_column_names") or []]
        x_name = str(meta.get("x_column_name") or "")
        if col == x_name or (not x_name and col not in names):
            return np.asarray(bk.time, dtype=float)
        if col in names:
            return np.asarray(np.asarray(bk.values, dtype=float)[:, names.index(col)], dtype=float)
        return None
    return None


def _even_unique_x(books: Sequence[Any], book: str, col: str) -> bool:
    """``True`` when the X column's finite values are unique and evenly
    spaced: the Stat Stage's one category per X value then sits where Origin's
    bar does. A row with no X is drawn by neither."""
    x = book_column(books, book, col)
    if x is None:
        return False
    xs = np.sort(x[np.isfinite(x)])
    if xs.size == 0:
        return False
    if xs.size == 1:
        return True
    d = np.diff(xs)
    return bool(d[0] > 0 and np.allclose(d, d[0], rtol=1e-9, atol=0.0))


def _is_book_x(books: Sequence[Any], book: str, col: str) -> bool:
    """``True`` when ``col`` is the imported book's own X (``.time``): its X
    column, or a text X that never became numeric (``book_column``). Only
    that X reaches the Stat Stage: a curve recorded against another column
    is drawn by the frontend's own-X overlay (``recordedXConflicts``), which
    never opens the stage, and the stage offers no numeric column as a group
    (``statPicks.withPickedXGroup`` covers the X alone)."""
    for bk in books:
        meta = getattr(bk, "metadata", {}) or {}
        if str(meta.get("origin_book") or "") != book:
            continue
        names = [str(n) for n in meta.get("origin_column_names") or []]
        x_name = str(meta.get("x_column_name") or "")
        return col == x_name if x_name else col not in names
    return False


def _numeric_book_x(books: Sequence[Any], book: str, col: str) -> bool:
    """``True`` when ``col`` is the imported book's numeric X column."""
    bk = next((b for b in books if str(b.metadata.get("origin_book") or "") == book), None)
    x_name = str(getattr(bk, "metadata", {}).get("x_column_name") or "") if bk else ""
    return bool(x_name) and col == x_name


def _unique_x(books: Sequence[Any], book: str, col: str) -> bool:
    """``True`` when the X column's finite values are all different (F-1322)."""
    x = book_column(books, book, col)
    xs = x[np.isfinite(x)] if x is not None else np.empty(0)
    return xs.size > 0 and np.unique(xs).size == xs.size


def _bar_layout(
    curves: list[dict[str, Any]],
    kind: str,
    layers: int,
    books: Sequence[Any],
    exchanged: object = None,
    indexed: bool = False,
) -> bool:
    """The several-series column layer is Origin's grouped / stacked bar
    chart quantized's Stat Stage draws (module docstring); over text categories
    ``opju_category_bars`` decides."""
    if layers != 1 or len(curves) < 2 or any(c.get("plotType") != kind for c in curves):
        return False
    if all_text_x(curves, books):
        return category_layout(curves, kind, layers, exchanged, _grouped(curves), books)
    if len({(str(c.get("book")), str(c.get("x"))) for c in curves}) != 1:
        return False
    if any(c.get("yErr") for c in curves) or not _grouped(curves):
        return False
    book, x = str(curves[0].get("book")), str(curves[0].get("x"))
    # a NUMERIC own X only: a sheet with no numeric X draws its categories from a Text column
    # (``category_layout``), and an X column that never imported has no names to show (F-522)
    spaced = _unique_x(books, book, x) if indexed else _even_unique_x(books, book, x)  # F-1322
    return _numeric_book_x(books, book, x) and spaced


def _left_out(
    fig: dict[str, Any], positions: list[int], reason: str = PLOT_TYPE_NOT_DRAWN
) -> dict[str, Any]:
    curves = list(fig.get("curves") or [])
    notes = list(fig.get("curve_sheet_omitted") or [])
    for i in positions:
        c = curves[i]
        book = str(c.get("book", ""))
        notes.append(
            {
                "book": book.rpartition("@")[0] or book,
                "x": str(c.get("x", "")),
                "y": str(c.get("y", "")),
                "recorded": book,
                "reason": reason,
            }
        )
    return {
        **fig,
        "curves": without_positions(curves, positions),
        "legend_labels": without_captions(fig.get("legend_labels") or [], positions),
        "curve_sheet_omitted": notes,
    }


def _grouped(curves: list[dict[str, Any]]) -> bool:
    """``True`` when the plots are one Origin plot group (a head, then its
    members): Origin draws such a group side by side (``opju_pie.plot_group``)."""
    roles = [c.get("plotGroup") for c in curves]
    return roles[0] == "head" and all(r == "member" for r in roles[1:])


def _turned(
    fig: dict[str, Any], curves: list[dict[str, Any]], by_kind: dict[str, list[int]], layers: int
) -> list[int]:
    """An exchanged-axes layer (Origin's horizontal bar layout) of a
    one-layer page: its one bar or column plot is drawn sideways (``"bar"``,
    ``lib/uplotOrient``), and so are several when every one is a STANDALONE
    plot on one sheet X -- Origin draws ungrouped bars at the same positions,
    overlapping (``LSA_fig6`` Graph6 / 8, ``opju_pie.plot_group``). A GROUPED
    sideways layer (not stacked, a plain cluster) is typed as bars for the XY text-bar stage
    to place side by side (``opju_sideways_group``, F-895), a STACKED one (the tornado) to stack
    positives and negatives apart (``stacked_turned``, F-1100); ``_resolve`` leaves either out when
    that does not prove. Every other curve is returned, to be left out: a spread sideways
    layer, stacks,
    and a line drawn upright in a turned layer would put its points where Origin does not."""
    if layers != 1 or not curves or not set(by_kind) <= {"bar", "column"}:
        return list(range(len(curves)))
    alone = all(c.get("plotGroup") == "standalone" for c in curves)
    one_x = len({(str(c.get("book")), str(c.get("x"))) for c in curves}) == 1
    drawn = grouped_turned(fig, curves) or stacked_turned(fig, curves)
    if len(curves) == 1 or (alone and one_x) or drawn:
        for c in curves:
            c["plotType"] = "bar"
        return []
    return list(range(len(curves)))


def _draw_marks(fig: dict[str, Any], plotted: int, books: Sequence[Any]) -> dict[str, Any]:
    """Floating-column plots that prove (``opju_float_vector``) become ``data_marks`` and leave
    ``curves``; a vector plot that proves stays a curve with its end columns; the others are
    re-typed
    ``"not_drawn"`` so the pass below leaves them out. ``plotted`` = layers
    of the page that hold curves (an empty colour-field layer is not drawn)."""
    curves = [dict(c) for c in fig.get("curves") or []]
    if not any(c.get("plotType") in ("floating", "vector") for c in curves):
        return fig
    # only a layer PROVEN upright (``axes_exchanged is False``, the flag of
    # every proven page) draws marks; an unauthenticated record leaves them out
    if fig.get("axes_exchanged") is False:
        marks, drawn, left = resolve_marks(curves, plotted, books)
    else:
        marks, drawn = [], []
        left = [i for i, c in enumerate(curves) if c.get("plotType") in ("floating", "vector")]
    for i in left:
        curves[i]["plotType"] = "not_drawn"
    if not marks:  # (a proved vector plot is a curve now: re-typed in `curves`)
        return {**fig, "curves": curves}
    keep = [i for i in range(len(curves)) if i not in set(drawn)]
    return {
        **fig,
        "curves": [curves[i] for i in keep],
        "legend_labels": without_captions(fig.get("legend_labels") or [], drawn),
        DATA_MARKS: marks,
        DATA_MARKS_NOT_DECODED: True,
    }


def _stack_percent(fig: dict[str, Any], template: str | None) -> bool | None:
    """The layer's 100 % flag (``opju_layer_record.layer_flags``), else the
    page template's (``StackColP`` / ``StackColumn``), else ``None``."""
    flag = fig.get("stack_percent")
    if isinstance(flag, bool):
        return flag
    return {"percent": True, "stacked": False}.get(template or "")


def _one_bar_stack(fig: dict[str, Any], curves: list[dict[str, Any]], layers: int) -> bool:
    """A one-layer exchanged-axes page whose ONLY plot is a stacked bar (216)
    with its 100 % flag read and clear: Origin stacks each plot on the ones
    before it, so one plot is the plain horizontal bar (``one_bar_stack/bar_1``
    PNG, ledger F-221). A 100 % flag unread or set leaves it out (a flat 100 %)."""
    return (
        layers == 1
        and len(curves) == 1
        and curves[0].get("plotType") == "stacked_bar"
        and fig.get("stack_percent") is False
    )


def _resolve(
    fig: dict[str, Any],
    layers: int,
    template: str | None,
    books: Sequence[Any],
    plotted: int,
    indexed: bool = False,
) -> dict[str, Any]:
    out = _resolve_kinds(fig, layers, template, books, plotted, indexed)
    if not out.get(BAR_CATEGORIES):
        out = text_bars_xy(out, books)  # else the XY stage draws them over their text categories
    drawn = out.get(BAR_CATEGORIES) or out.get(XY_BARS)
    if loose := unproven(out):  # a grouped sideways layer the text-bar stage did not take
        out = _left_out(out, loose)
    if not drawn:  # admitted for the category chart / the XY text layers, which did not prove
        for kind, why in ((None, "x_not_imported"), ("column", TEXT_X_NOT_DRAWN)):
            cs = out.get("curves") or []
            is_line = kind is None
            left = [i for i in category_curves(cs) if (cs[i].get("plotType") is None) is is_line]
            out = _left_out(out, left, why) if left else out
    out = numeric_columns_xy(out, books)  # several columns over one numeric X: XY bars (F-1803)
    curves = [{k: v for k, v in c.items() if k not in _SCRATCH} for c in out.get("curves") or []]
    return {**out, "curves": curves}


def _resolve_kinds(
    fig: dict[str, Any],
    layers: int,
    template: str | None,
    books: Sequence[Any],
    plotted: int,
    indexed: bool = False,
) -> dict[str, Any]:
    exchanged = fig.get("axes_exchanged")
    if exchanged is not True:  # a turned layer leaves them all out below
        fig = _draw_marks(fig, plotted, books)
    curves: list[dict[str, Any]] = [dict(c) for c in fig.get("curves") or []]
    if exchanged is False:
        for c in curves:  # an upright layer: a 215 bar plot is Origin's column
            if c.get("plotType") == "bar":
                c["plotType"] = "column"
    by_kind: dict[str, list[int]] = {}
    for i, c in enumerate(curves):
        by_kind.setdefault(str(c.get("plotType")), []).append(i)
    out = dict(fig)
    if exchanged is True and curves and set(by_kind) == {"ridgeline"}:
        # Origin's ridgeline layer is stored with its axes exchanged (value on X);
        # the Stat Stage draws its own, so nothing here is sideways (F-137)
        out["curves"] = curves
        return out
    if exchanged is True and stacks_as_series(fig, curves, "stacked_bar", layers):
        out["curves"] = curves  # kept as drawn: bars on their side, stacked
        return out
    if exchanged is True and _one_bar_stack(fig, curves, layers):
        curves[0]["plotType"] = "bar"  # a stack of one bar is the bar itself (F-221)
        by_kind = {"bar": [0]}
    if exchanged is True:
        turned = _turned(fig, curves, by_kind, layers)
        out["curves"] = curves
        return _left_out(out, turned) if turned else out
    gone: list[int] = list(by_kind.get("not_drawn", []))
    if "pie" in by_kind:
        spec = pie_spec(curves, layers, template, lambda bk, x: _is_book_x(books, bk, x))
        if spec is None:
            gone += by_kind["pie"]
        else:  # every curve is a pie plot: the Pie window draws them (``opju_pie``)
            out["pie"] = spec
            out[PIE_MARKS_NOT_DECODED] = True
    area = by_kind.get("stacked_area", [])
    gone += by_kind.get("stacked_bar", [])  # only an exchanged layer draws it
    if len(area) == 1:
        curves[area[0]]["plotType"] = "area"  # a stack of one
    elif not stacks_as_series(fig, curves, "stacked_area", layers):
        gone += area  # else kept: the series style stacks them
    bar = by_kind.get("bar", [])
    if bar:  # orientation unknown (no layer flag): fail closed
        gone += bar + by_kind.get("column", [])
    stacked = by_kind.get("stacked_column", [])
    percent = _stack_percent(fig, template)
    if len(stacked) == 1 and "column" not in by_kind and percent is False:
        # a stack of one (a 100 % stack of one is a flat 100 %: left out)
        curves[stacked[0]]["plotType"] = "column"
    elif (
        stacked
        and percent is not None
        and _bar_layout(curves, "stacked_column", layers, books, exchanged, indexed)
    ):
        for i in stacked:
            curves[i]["plotType"] = "column"
        out[BAR_LAYOUT] = "percent" if percent else "stacked"
        out[BAR_MARKS_NOT_DECODED] = True
        if all_text_x(curves, books):
            out[BAR_CATEGORIES] = True
    else:
        gone += stacked
    if not stacked and not bar and _bar_layout(curves, "column", layers, books, exchanged, indexed):
        out[BAR_LAYOUT] = "grouped"
        out[BAR_MARKS_NOT_DECODED] = True
        if all_text_x(curves, books):
            out[BAR_CATEGORIES] = True
    out["curves"] = curves
    return _left_out(out, sorted(gone)) if gone else out


def apply_bar_kinds(
    figs: list[dict[str, Any]], b: bytes, books: Sequence[Any]
) -> list[dict[str, Any]]:
    """``figs`` with every layer's provisional bar / stack / pie plot types
    resolved (module docstring). Figures with none are returned as they are."""
    layers: dict[str, int] = {}
    plotted: dict[str, int] = {}
    for f in figs:
        layers[str(f.get("name") or "")] = layers.get(str(f.get("name") or ""), 0) + 1
        if any("function" not in c for c in f.get("curves") or []):  # F-1667: no sheet's plot
            plotted[str(f.get("name") or "")] = plotted.get(str(f.get("name") or ""), 0) + 1
    templates: dict[tuple[str, bool], str | None] = {}
    pages: list[tuple[int, str]] | None = None
    out: list[dict[str, Any]] = []
    for fig in figs:
        kinds = {str(c.get("plotType")) for c in fig.get("curves") or []}
        # an exchanged-axes layer is resolved whatever it plots: a line drawn
        # upright there puts its points where Origin does not (``_turned``)
        tagged = any(c.get(TEXT_X_BAR) for c in fig.get("curves") or [])
        plain = not kinds & (_PROVISIONAL | {"column"}) and fig.get("axes_exchanged") is not True
        if plain and not tagged:
            out.append(fig)
            continue
        name = str(fig.get("name") or "")
        table = (
            _TEMPLATES if "stacked_column" in kinds else _PIE_TEMPLATES if "pie" in kinds else None
        )
        key = (name, table is _PIE_TEMPLATES)  # one page may hold a stack and a pie
        if table is not None and name and key not in templates:
            if pages is None:
                pages = opju_pages(b)
            templates[key] = _template_kind(b, pages, name, table)
        count = layers[name] if name else 2  # unnamed: an embedded graph
        shown = plotted.get(name, 1) if name else 2
        indexed = x_is_indexed(fig, b) if kinds & {"column", "bar", "stacked_column"} else False
        out.append(_resolve(fig, count, templates.get(key), books, shown, indexed))
    return out


def _template_kind(
    b: bytes,
    pages: list[tuple[int, str]],
    name: str,
    table: Sequence[tuple[re.Pattern[bytes], str]],
) -> str | None:
    """The page template's kind from ``table`` (``"stacked"`` / ``"percent"``,
    or ``"pie"`` / ``"doughnut"`` / ``"bar_of_pie"``), else ``None``."""
    for off, page in pages:
        if page == name:
            return page_layer_kind(b, off, name, table)
    return None
