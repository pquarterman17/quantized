"""Box / violin / strip, histogram and column plots of a ``.opju`` graph (plan item 6).

**The plot type.** Byte 76 of a curve's record (``curve_style_color.
opju_style_record``) is Origin's plot type, the byte ``opju_plot_gates``
already reads for error bars. On the 231 built ``tools/plot_corpus``
specimens (25 plot types, Origin 2026b Student, 2026-11-15) it equals Origin C
``DataPlot::GetPlotType()`` on every plot, box / violin / strip (206) and
histogram (219) included.

**No X column.** Origin draws these against no X: its ``xof()`` of every such
plot is the row-index pseudo-dataset ``_A``, and the token's record X id is 0
(``opju_curve_token_x``: ``x_not_a_column``). quantized draws them on the Stat
Stage from the Y column alone, so such a curve is KEPT with ``x == ""`` and a
``plotType`` instead of being omitted. A 206 / 219 curve whose record names
an X column (Origin's indexed / grouped box chart) is not this shape and is
not touched here.

**Box vs violin vs strip.** All three read back 206; only the page's template
differs (``Box`` / ``Violin`` / ``ColumnScatter``, ``worksheet -p 206 <tpl>``),
and the page header names it (``opju_layer_kind.page_layer_kind``). The name
is a SUFFICIENT signal: a template naming none of the three (a merged graph,
``MergeGrap``), or more than one, leaves every such curve omitted
(``box_kind_not_decoded``). A layer whose curves are not ALL row-less curves
of one kind is not drawn on the Stat Stage, so its row-less curves are
omitted again (``x_not_a_column``), never drawn against the sheet's X, and
so are those of a page with more than one decoded layer (the frontend applies
such a page panel by panel on the XY stage): ``stat_layer_in_multi_layer_page``,
and of a layer plotting several books (applied as an XY overlay):
``stat_layer_of_several_books``.
**Column plots (203).** A curve whose record is Origin's column plot carries
``plotType`` ``"column"``: the frontend draws it as bars from zero at each X
(``originCurveSeriesStyle``), Origin's figure for ONE column series. Several
column plots of a layer over one numeric X are XY bars too (``xy_column_bars``,
``opju_column_layers``, F-1803: a plot group side by side); a layer of several
that does not prove keeps none (they draw as before, by their line style).
Stacked (213), horizontal (215 / 216) and floating (207) columns are not decoded here.

**What a drawn figure still lacks** is noted on it, the way
``marker_encoding_not_decoded`` is (``fidelity``): a histogram carries
``histogram_bins_not_decoded`` (Origin's bin width / start are not decoded;
quantized bins with its own default rule, so bar heights can differ), and a
box / violin / strip carries ``box_marks_not_decoded`` (quantized draws its own
whisker rule and marks; Origin's box statistics, data-point / half-violin /
distribution overlays are not decoded). The overlays are NOT told from the
template: ``SOP_meas`` Graph78's template is plain ``BOX`` yet Origin draws a
distribution curve beside each box, so every box-family figure carries the
note.

**Half violin and paired (F-130).** A ``HalfVioli`` page (cut to 9 characters) keeps
``plotType`` ``"half_violin"`` and a ``BeforeAft`` page ``"paired"``: the frontend
opens the Stat Stage's half violin (one right-hand half per column) and paired
(first column before, second after) plots. A paired layer of any other column
count is omitted. The split violin (``ViolinSpl``) stays omitted: its specimen,
two columns and no group column, is drawn by Origin as a full violin per column,
so no pairing of levels (the split) is recorded to read.

A histogram layer of several columns is the Stat Stage histogram of the first
column plus the others as ``statPicks.histCols`` (plan item 15; Origin overlays
each column's histogram on shared bins, ``histogram/clean`` preview), when the
page template positively reads as a plain histogram (``Hist`` / ``HIST``). The
layout is the LAYER's, not the template's (F-824): a layer record whose byte 104 has bit
``0x20`` (``layer_stacked``, ``Stack/Offset`` 1) on a ``Hist`` / ``HistStack`` page draws
stacked, and the figure carries ``hist_stacked`` (the stage's ``histStack``). A ``HistStack`` page
without the bit (SOP_meas Graph7 / 8 / 16 are drawn side by side), a probability one
(``HISTPROB``) or a page naming no template stays omitted (``histogram_of_several_columns``).
Side by side against overlaid is the PAGE record's (F-1130, ``opju_hist_layout``): a grouped
layer whose page record has byte 177 bit ``0x80`` clear draws side by side (``hist_side``, the
stage's ``histSide``), an ungrouped one or one with the bit set overlaid.

**Ridgeline (F-137).** A row-less plot 121 on a page whose template reads ``Ridgelin(e)``
keeps ``plotType`` ``"ridgeline"``: the Stat Stage ridgeline, one ridge per column (Origin
draws the density of each column's values). Any other template leaves it out
(``box_kind_not_decoded``). Its curves are placed by the second sheet signal, whose
plot-type gate (200-203) needs an X column a 121 never has, so ``opju_figure_curves``
skips that newly-proven check for a ``"ridgeline"`` curve: the page template proved it.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.opju_curve_sheets import without_captions, without_positions
from quantized.io.origin_project.opju_figure_curves import opju_pages
from quantized.io.origin_project.opju_hist_layout import page_hist_layout
from quantized.io.origin_project.opju_hist_mixed import one_layer_mixed, split_mixed_layer
from quantized.io.origin_project.opju_layer_hist_bins import hist_page_layers, layer_hist_bins
from quantized.io.origin_project.opju_layer_kind import page_layer_kind
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_plot_kinds import X_NOT_A_COLUMN as _X_NOT_A_COLUMN
from quantized.io.origin_project.opju_right_axis_range import layer_right_range, layer_right_ranges
from quantized.io.origin_project.opju_stat_labels import bottom_label_type, custom_label_text
from quantized.io.origin_project.opju_stat_layer import page_is_all_violin
from quantized.io.origin_project.opju_stat_right_y import right_plot_columns

__all__ = [
    "BOX_KIND_NOT_DECODED",
    "BOX_MARKS_NOT_DECODED",
    "HISTOGRAM_BINS_NOT_DECODED",
    "HISTOGRAM_OF_SEVERAL_COLUMNS",
    "STAT_LAYER_IN_PANELS",
    "STAT_LAYER_OF_SEVERAL_BOOKS",
    "STAT_LABELS_NOT_DECODED",
    "STAT_SECOND_Y_AXIS",
    "apply_stat_kinds",
]

BOX_KIND_NOT_DECODED = "box_kind_not_decoded"
# Figure-level fidelity notes (the ``marker_encoding_not_decoded`` mechanism):
# the figure IS drawn, but not with Origin's own bins / box marks.
HISTOGRAM_BINS_NOT_DECODED = "histogram_bins_not_decoded"
BOX_MARKS_NOT_DECODED = "box_marks_not_decoded"
STAT_LAYER_IN_PANELS = "stat_layer_in_multi_layer_page"
HISTOGRAM_OF_SEVERAL_COLUMNS = "histogram_of_several_columns"
STAT_LAYER_OF_SEVERAL_BOOKS = "stat_layer_of_several_books"
STAT_SECOND_Y_AXIS = "stat_layer_second_y_axis"
STAT_LABELS_NOT_DECODED = "stat_labels_not_decoded"
_BOX_FAMILY = "box"  # provisional plotType of a 206 curve until the page names it
_BOX_KINDS = (
    # exact: the plain template and its box / data-point variants; a split violin
    # (cut to ``ViolinSpl``) or any other violin template is NOT one (fail closed)
    (re.compile(rb"(?i)violin(?:box|dat)?(?![a-z])(?![ _-]?spl)"), "violin"),
    # the half violin (``HalfVioli``) and the before-after plot (``BeforeAft``) share
    # 206 with the box; only their template token tells them apart (F-130)
    (re.compile(rb"(?i)halfvioli"), "half_violin"),
    (re.compile(rb"(?i)beforeaf"), "paired"),
    (re.compile(rb"(?i)columnsca"), "strip"),
    # not the box INSIDE a ``ViolinBox`` template (a violin with its box overlay, F-128)
    (re.compile(rb"(?i)(?<!violin)box"), "box"),
)
_PLAIN_HIST = ((re.compile(rb"(?i)hist(?![a-z])"), "histogram"),)
# a STACKED layer is proven by its own record (F-824), so the stacked template reads too; a
# probability one (``HISTPROB``: its normalisation is not decoded) never does
_HIST_OR_STACK = ((re.compile(rb"(?i)hist(?:stack(?:ed)?)?(?![a-z])"), "histogram"),)
# a 121 plot (ridgeline, F-137) is told by its page template as well, never by the byte alone
_RIDGELINE_PAGE = ((re.compile(rb"(?i)ridgelin"), "ridgeline"),)
_STAT_KINDS = frozenset(
    {"box", "violin", "strip", "histogram", "half_violin", "paired", "ridgeline"}
)


def _rowless(c: Any) -> bool:
    return isinstance(c, dict) and c.get("x") == "" and c.get("plotType") in _STAT_KINDS


def apply_stat_kinds(
    figs: list[dict[str, Any]], b: bytes, books: Sequence[Any] = ()
) -> list[dict[str, Any]]:
    """``figs`` with each layer's row-less stat curves resolved (box family
    by the page template) or omitted again (module docstring)."""
    layers: dict[str, int] = {}
    for f in figs:
        layers[str(f.get("name") or "")] = layers.get(str(f.get("name") or ""), 0) + 1
    kinds: dict[str, str | None] = {}
    own_ranges: dict[str, Any] = {}  # page -> its layers' own right ranges (F-970, F-980)

    def own_range(fig: dict[str, Any], name: str) -> dict[str, float] | None:
        if name not in own_ranges:
            own_ranges[name] = layer_right_ranges(b, name)
        n = layers[name]  # a one-layer page's figure is its layer 1, numbered or not
        return layer_right_range(own_ranges[name], int(fig.get("layer") or (1 if n == 1 else 0)), n)

    pages: list[tuple[int, str]] | None = None
    hist_cache = hist_page_layers(figs)  # F-255: a multi-layer page's histogram layers
    box_curves: dict[str, int] = {}  # row-less box-family curves of each page (opju_stat_layer)
    for f in figs:
        for c in f.get("curves") or []:
            if _rowless(c) and c.get("plotType") == _BOX_FAMILY:
                key = str(f.get("name") or "")
                box_curves[key] = box_curves.get(key, 0) + 1
    violin_pages: dict[str, bool] = {}
    out: list[dict[str, Any]] = []
    for fig in figs:
        fig = _single_column_only(fig)
        curves = list(fig.get("curves") or [])
        rowless = [i for i, c in enumerate(curves) if _rowless(c)]
        if not rowless:
            out.append(fig)
            continue
        found = {str(curves[i]["plotType"]) for i in rowless}
        alone = layers[str(fig.get("name") or "")] == 1 and bool(fig.get("name"))
        mixed: tuple[dict[str, Any], list[Any], list[int]] | None = None
        if alone and len(rowless) < len(curves) and found == {"histogram"}:
            # histograms under XY curves on a one-layer page: the histograms are drawn (F-1804)
            lone = one_layer_mixed(b, fig, curves, rowless, books)
            if lone is not None:
                mixed = (fig, curves, rowless)  # taken back when the histograms fail a gate below
                fig, curves = lone, list(lone["curves"])
                rowless = list(range(len(curves)))
        kind: str | None = found.pop() if len(found) == 1 else None
        was_hist = kind == "histogram"
        right_y: dict[str, list[str]] | None = None
        right_range: dict[str, float] | None = None
        fold: tuple[dict[str, list[str]], dict[str, float]] | None = None
        hist_stacked = False
        hist_side = False
        reason = _X_NOT_A_COLUMN
        name = str(fig.get("name") or "")
        if kind == _BOX_FAMILY and name:
            if name not in kinds:
                if pages is None:
                    pages = opju_pages(b)
                kinds[name] = _box_kind(b, pages, name)
            kind = kinds[name]
            reason = BOX_KIND_NOT_DECODED
        if not name or layers[name] > 1:
            # a multi-layer page is applied panel by panel on the XY stage
            # (unnamed: an embedded graph, not a page of its own)
            kind, reason = None, STAT_LAYER_IN_PANELS
            if name and _has_second_y_axis(fig):  # F-980: this layer's own right range
                right_range = own_range(fig, name)
        elif len(rowless) != len(curves):
            kind, reason = None, _X_NOT_A_COLUMN
        elif kind is not None and not _labels_proven(b, name, curves, books):
            # the category axis reads its tick text from its own label text (bottom label type 13)
            # and it is not the names the stage would draw (SOP_meas fig_SHAP_stability: SOC,
            # Temperature, SOH_Q, SOH_R over columns named Capacity, R_50%) or is not stored (F-829)
            kind, reason = None, STAT_LABELS_NOT_DECODED
        elif (
            kind is not None
            and (fold := _right_fold(b, name, kind, curves, own_range(fig, name))) is None
            and (_has_second_y_axis(fig) or right_plot_columns(b, name, kind, curves) is not None)
        ):
            # a layer with a right-hand Y axis puts some plots on it (ZPL_violin's NV plots on the
            # left, the SiV / GeV / SnV ones on the right). Which plots sit on the right is READ
            # since F-965 (one bit of each plot's record, specimen-proven) and the right axis's
            # RANGE since F-970; when BOTH are read the stage draws it (F-967: a right Y for box
            # and violin, `_right_fold` below). Any other layer with a second axis stays out: the
            # right-hand plots would draw off their axis (F-821), and a layer whose plots are on
            # the right with no range read is refused too, carrying what was read.
            right_y = right_plot_columns(b, name, kind, curves)
            right_range = own_range(fig, name)  # F-970: the right axis's own range, if any
            kind, reason = None, STAT_SECOND_Y_AXIS
        elif len({str(c.get("book")) for c in curves}) > 1:
            # curves of several books apply as an XY overlay, not a Stat Stage
            kind, reason = None, STAT_LAYER_OF_SEVERAL_BOOKS
        elif kind == "paired" and len(curves) != 2:
            # a before-after plot is exactly one column pair (before, after)
            kind, reason = None, BOX_KIND_NOT_DECODED
        elif kind == "ridgeline":
            if pages is None:
                pages = opju_pages(b)
            if not _page_reads(b, pages, name, _RIDGELINE_PAGE):
                kind, reason = None, BOX_KIND_NOT_DECODED
        elif kind == "histogram" and len(curves) > 1:
            if pages is None:
                pages = opju_pages(b)
            stacked = fig.get("layer_stacked") is True and _page_reads(
                b, pages, name, _HIST_OR_STACK
            )
            layout = (  # F-1130: clustered or overlaid, from the page record and the plot group
                None
                if stacked
                or len(rowless) != len(curves)
                or not _page_reads(b, pages, name, _HIST_OR_STACK)
                else page_hist_layout(b, name, len(curves))
            )
            if not stacked and layout is None and not _plain_histogram_page(b, pages, name):
                kind, reason = None, HISTOGRAM_OF_SEVERAL_COLUMNS
            elif stacked:
                hist_stacked = True
            elif layout == "side":
                hist_side = True
        if name and reason == STAT_LAYER_IN_PANELS and was_hist:
            page = [f for f in figs if f.get("name") == name]
            bins, why = layer_hist_bins(
                b, name, page, fig, [curves[i] for i in rowless], books, hist_cache
            )
            if bins is not None and len(rowless) == len(curves):
                # proven: applied panel by panel as a histogram series
                drawn = [{**c, "plotType": "histogram", "histBins": bins} for c in curves]
                out.append({**fig, "curves": drawn})
                continue
            if bins is not None:  # a step line over the bars (F-305): bars only when it is proven
                split = split_mixed_layer(fig, curves, rowless, bins, books)
                if split is not None:
                    out.append(split)
                    continue
            elif len(rowless) == len(curves):
                reason = why or reason
        if kind is None and mixed is not None:
            # the histograms are not drawn after all (a second Y axis, several books, a layout not
            # read): the layer stays as it was, its XY curves drawn and the histograms noted
            fig, curves, rowless = mixed
            reason, right_y, right_range = _X_NOT_A_COLUMN, None, None
        if kind is not None:
            note = HISTOGRAM_BINS_NOT_DECODED if kind == "histogram" else BOX_MARKS_NOT_DECODED
            drawn_fig = {**fig, "curves": [{**c, "plotType": kind} for c in curves], note: kind}
            if fold:  # F-967: the stage draws these columns against a right Y of this range
                drawn_fig.update(stat_right_y=fold[0], stat_right_y_range=fold[1])
            if hist_stacked:
                drawn_fig["hist_stacked"] = True  # the Stat Stage stacks the columns (F-824)
            if hist_side:
                drawn_fig["hist_side"] = True  # side by side in each bin (F-1130)
            out.append(drawn_fig)
            continue
        stat_layer: dict[str, Any] = {}
        if (
            reason == STAT_LAYER_IN_PANELS
            and name
            and len(rowless) == len(curves)
            and {c.get("plotType") for c in curves} == {_BOX_FAMILY}
            and len({str(c.get("book")) for c in curves}) == 1
        ):
            if name not in violin_pages:
                violin_pages[name] = page_is_all_violin(b, name, box_curves.get(name, 0))
            if violin_pages[name]:
                # F-560: drawn as a violin panel; the omission below stays, so a reader without the
                # panel (v0.46.0) shows the layer left out exactly as before
                stat_layer = {
                    "stat_layer": {
                        "kind": "violin",
                        "book": str(curves[0].get("book")),
                        "ys": [str(c.get("y")) for c in curves],
                    }
                }
        notes = list(fig.get("curve_sheet_omitted") or [])
        notes += [
            {
                "book": str(curves[i].get("book", "")).rpartition("@")[0]
                or str(curves[i].get("book", "")),
                "x": "",
                "y": str(curves[i].get("y", "")),
                "recorded": str(curves[i].get("book", "")),
                "reason": reason,
            }
            for i in rowless
        ]
        out.append(
            {
                **fig,
                "curves": without_positions(curves, rowless),
                "legend_labels": without_captions(fig.get("legend_labels") or [], rowless),
                "curve_sheet_omitted": notes,
                **stat_layer,
                **({"stat_right_y": right_y} if right_y else {}),
                **({"stat_right_y_range": right_range} if right_range else {}),
            }
        )
    return out


def _label_of(books: Sequence[Any], curve: dict[str, Any]) -> str | None:
    """The name the stage draws for ``curve``: its column's long name, or the book's X long name
    when the plotted column is the designated X."""
    book = str(curve.get("book") or "").partition("@")[0]
    letter = str(curve.get("y") or "")
    for bk in books:
        meta = getattr(bk, "metadata", None) or {}
        if str(meta.get("origin_book") or "") != book:
            continue
        if letter == str(meta.get("x_column_name") or "\x00"):
            return str(meta.get("x_column_long") or "") or None
        names = [str(n) for n in meta.get("origin_column_names") or []]
        labels = [str(n) for n in meta.get("origin_column_labels") or []]
        if letter in names and len(labels) == len(names):
            return labels[names.index(letter)] or None
    return None


def _labels_proven(b: bytes, name: str, curves: list[dict[str, Any]], books: Sequence[Any]) -> bool:
    """``False`` when the page's bottom tick labels are a custom text (label type 13) that is not
    exactly the names the stage draws: Origin shows that text, so any other name is wrong. Every
    other label type is not judged here."""
    span = page_span(b, name) if name else None
    if span is None:
        return True
    region = b[span[0] : span[1]]
    if bottom_label_type(region) != 13:
        return True
    text = custom_label_text(region)
    labels = [_label_of(books, c) for c in curves]
    return text is not None and None not in labels and " ".join(str(x) for x in labels) == text


def _right_fold(
    b: bytes, name: str, kind: str, curves: list[dict[str, Any]], rng: dict[str, float] | None
) -> tuple[dict[str, list[str]], dict[str, float]] | None:
    """``(columns, range)`` of a box / violin layer whose right-hand plots AND right-hand range
    are both read (F-965, F-970): the only layer the Stat Stage can draw with a second Y (F-967).
    ``None`` for any other, which stays refused. ``rng`` is the layer's own right range (F-980)."""
    cols = right_plot_columns(b, name, kind, curves)
    return (cols, rng) if cols and rng else None


def _has_second_y_axis(fig: dict[str, Any]) -> bool:
    """``True`` when the layer titles a second (right-hand) Y axis that is not hidden."""
    return bool(str(fig.get("y2_title") or "").strip()) and not fig.get("y2_title_hidden")


def _single_column_only(fig: dict[str, Any]) -> dict[str, Any]:
    """``fig`` with its ``"column"`` plot types dropped when it has more than
    one: Origin draws a layer's column series side by side, quantized's bars
    from zero at each X would overlap them (module docstring)."""
    curves = fig.get("curves") or []
    columns = sum(1 for c in curves if c.get("plotType") == "column")
    drawn = fig.get("bar_layout") or fig.get("xy_text_bars") or fig.get("xy_column_bars")
    if drawn or columns <= 1:
        # a grouped / stacked layer the Stat Stage or the XY stage draws (``opju_bar_kinds``)
        return fig
    return {
        **fig,
        "curves": [
            {k: v for k, v in c.items() if k != "plotType"} if c.get("plotType") == "column" else c
            for c in curves
        ],
    }


def _box_kind(b: bytes, pages: list[tuple[int, str]], name: str) -> str | None:
    """box / violin / strip from the page template, or ``None`` (unnamed,
    or a name matching more than one)."""
    if not name:
        return None
    for off, page in pages:
        if page == name:
            hits = {k for pat, k in _BOX_KINDS if page_layer_kind(b, off, name, ((pat, k),))}
            return hits.pop() if len(hits) == 1 else None
    return None


def _page_reads(
    b: bytes,
    pages: list[tuple[int, str]],
    name: str,
    kinds: tuple[tuple[re.Pattern[bytes], str], ...],
) -> bool:
    """``True`` when the page ``name``'s template matches one of ``kinds``."""
    return any(
        page == name and page_layer_kind(b, off, name, kinds) is not None for off, page in pages
    )


def _plain_histogram_page(b: bytes, pages: list[tuple[int, str]], name: str) -> bool:
    """``True`` when the page template reads as a plain ``Hist`` / ``HIST``
    histogram (module docstring): the several columns overlay, not stack."""
    return _page_reads(b, pages, name, _PLAIN_HIST)
