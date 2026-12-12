"""The Origin-project part of an import: decoded graph figures plus the
project-level fidelity manifest.

Pure ``io`` (moved here from ``routes/_originfigures.py``, which re-exports
it): the import route and ``qz convert --to dwk`` (``io/origin_convert.py``)
build the same figures and manifest from the same function. It composes the
pure ``io.origin_project`` functions: figure extraction
(``.opj`` / ``.opju`` record shapes), the loss-aware assessment
(``fidelity.assess_origin_figures``), and the container completeness
diagnostic (``integrity.apply_container_integrity`` -- a file shorter than
its header records is reported as truncated; parse rules are unchanged).
"""

from __future__ import annotations

import struct
from collections.abc import Mapping
from typing import Any, Literal

from quantized.datastruct import DataStruct
from quantized.io.origin_project.fidelity import (
    OriginFidelityManifest,
    assess_origin_figures,
    book_source_names,
    origin_figure_decode_failure,
)
from quantized.io.origin_project.figures import extract_figures
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.graph_preview import (
    PreviewDiagnostic,
    attach_opju_graph_previews,
)
from quantized.io.origin_project.integrity import apply_container_integrity
from quantized.io.origin_project.opj_graph_windows import unrecovered_graph_windows
from quantized.io.origin_project.opju_auto_titles import apply_auto_titles
from quantized.io.origin_project.opju_bar_kinds import apply_bar_kinds
from quantized.io.origin_project.opju_box_look import apply_box_look
from quantized.io.origin_project.opju_category_bars import refuse_rich_errors
from quantized.io.origin_project.opju_cdf_titles import apply_cdf_titles
from quantized.io.origin_project.opju_curve_row_filter import apply_row_filters
from quantized.io.origin_project.opju_curve_sheets import unbound_rebinds
from quantized.io.origin_project.opju_curve_window import RANGED
from quantized.io.origin_project.opju_data_only import settle_data_only
from quantized.io.origin_project.opju_embedded_graphs import unrecovered_embedded_graphs
from quantized.io.origin_project.opju_error_bars import attach_error_bars
from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages
from quantized.io.origin_project.opju_graph_pages import (
    GraphPageReport,
    unrecovered_graph_pages,
)
from quantized.io.origin_project.opju_hist_cumulative import pair_histogram_cumulative
from quantized.io.origin_project.opju_hist_page_bins import apply_page_hist_bins
from quantized.io.origin_project.opju_layer_kind import apply_layer_kinds
from quantized.io.origin_project.opju_legend_presence import apply_legend_listing
from quantized.io.origin_project.opju_map_colorbar import mark_colorbars
from quantized.io.origin_project.opju_map_plots import bind_map_books
from quantized.io.origin_project.opju_map_scale_fit import refuse_unfit_scales
from quantized.io.origin_project.opju_marginal import apply_marginal
from quantized.io.origin_project.opju_marginal_bins import apply_marginal_bins
from quantized.io.origin_project.opju_memo import import_scoped
from quantized.io.origin_project.opju_no_data import omit_unsaved_curves
from quantized.io.origin_project.opju_pareto import apply_pareto
from quantized.io.origin_project.opju_pareto_colors import apply_pareto_colors
from quantized.io.origin_project.opju_pareto_dash import apply_pareto_dash
from quantized.io.origin_project.opju_pareto_text import apply_pareto_text
from quantized.io.origin_project.opju_qq import apply_qq
from quantized.io.origin_project.opju_ridgeline_style import apply_ridgeline_style
from quantized.io.origin_project.opju_stat_box_settings import apply_stat_box_settings
from quantized.io.origin_project.opju_stat_label_apply import apply_stat_labels
from quantized.io.origin_project.opju_stat_plots import apply_stat_kinds
from quantized.io.origin_project.opju_stat_titles import apply_stat_titles
from quantized.io.origin_project.opju_text_bars import refuse_rows_on_panels
from quantized.io.origin_project.opju_top_title import apply_top_title
from quantized.io.origin_project.opju_unresolved_columns import settle_unresolved
from quantized.io.origin_project.opju_x_free_boxes import settle_x_free_boxes
from quantized.io.origin_project.worksheet_fidelity import worksheet_fidelity_summary

__all__ = ["origin_figures_and_fidelity"]


def _connector_books(primary: DataStruct | None) -> list[str]:
    """Books the worksheet decode found saved without their data
    (``origin_worksheet_fidelity["unsaved_books"]``, F-010)."""
    wf = primary.metadata.get("origin_worksheet_fidelity") if primary is not None else None
    rows = wf.get("unsaved_books") if isinstance(wf, Mapping) else None
    return [str(r["book"]) for r in rows or [] if isinstance(r, Mapping) and r.get("book")]


@import_scoped
def origin_figures_and_fidelity(
    raw: bytes, suffix: str, books: list[DataStruct], primary: DataStruct | None = None
) -> tuple[list[dict[str, Any]], OriginFidelityManifest]:
    """``(actionable figures, fidelity manifest)`` for one Origin project.

    ``primary`` (the book the import returns in full): the ``.opju``
    worksheet decode's own loss report (``metadata["origin_worksheet_fidelity"]``)
    is folded in as ``origin_fidelity["worksheet"]`` — a short, bounded
    summary (``io.origin_project.worksheet_fidelity``) — so worksheet losses
    are shown at import time instead of sitting unread in metadata.
    """
    container: Literal["opj", "opju"] = "opj" if suffix == ".opj" else "opju"
    missed = GraphPageReport(0, [])
    embedded: tuple[int, list[dict[str, str]]] = (0, [])
    try:
        if container == "opj":
            # an error-bar plot's bars drawn on the curve it decorates, if proven
            raw_figs = attach_error_bars(extract_figures(raw), books)
            preview_diagnostics: list[PreviewDiagnostic] = []
        else:
            # curves of a book whose data the file does not hold: omitted with
            # that reason first (opju_no_data), before the sheet check below
            raw_figs = omit_unsaved_curves(
                extract_figures_opju(raw, row_windows=True), books, _connector_books(primary)
            )
            # a proven Origin Pareto page (two layers over a derived sheet) is
            # one Pareto-tagged figure, before its text-X curve is dropped below
            # (and before the data-only settle, whose omissions would hide its plot types)
            raw_figs = apply_pareto(raw_figs, books)
            # a loose dataset's curve whose data-only book was not built: noted, not drawn (F-914)
            raw_figs = settle_data_only(raw_figs, books, raw, column_id_table(raw, opju_pages(raw)))
            # curves re-bound to a sheet the import did not produce are
            # omitted + diagnosed, not left for the frontend to skip silently
            raw_figs = unbound_rebinds(raw_figs, books)
            # polar / offset-stacked layers left out, bubble / colour-mapped noted
            raw_figs = apply_layer_kinds(raw_figs, raw)
            # a histogram + cumulative-percent page drawn from Origin's own bins
            raw_figs = pair_histogram_cumulative(raw_figs, books)
            # column / bar / stacked / pie plot types resolved per layer
            raw_figs = apply_bar_kinds(raw_figs, raw, books)
            # a curve's own rows: only on a one-layer page (the panels draw every row)
            raw_figs = refuse_rows_on_panels(raw_figs, RANGED)
            # box / violin / strip / histogram curves: drawn from Y, or omitted
            raw_figs = apply_stat_kinds(raw_figs, raw, books)
            # ... and their tick labels, sub-groups and box-position proof (opju_stat_label_apply)
            raw_figs = apply_stat_labels(raw_figs, raw, books)
            # ... and the box's own whisker rule, outliers, mean marker (opju_stat_box_settings)
            raw_figs = apply_stat_box_settings(raw_figs, raw)
            raw_figs = apply_box_look(raw_figs, raw)  # ... and its own colours (opju_box_look)
            raw_figs = apply_top_title(raw_figs, raw)  # ... and its title: the top X title (F-864)
            raw_figs = settle_x_free_boxes(raw_figs)  # a box freed from sheet_x_not_found (F-801)
            # a CDF page's axis titles and plot title (F-141)
            raw_figs = apply_cdf_titles(raw_figs, raw, books)
            # a scatter + two histogram strips page: one marginal plot (opju_marginal)
            raw_figs = apply_marginal(raw_figs)
            for f in raw_figs:
                f.pop("_flat_text", None)  # the folds that read the flat scrape have run
            # ... and its scatter's axis titles (opju_stat_titles)
            raw_figs = apply_stat_titles(raw_figs, raw, books)
            # ... and its strips' decoded bin width (opju_marginal_bins)
            raw_figs = apply_marginal_bins(raw_figs, raw, books)
            # ... and a one-layer histogram page's own bins (opju_hist_page_bins)
            raw_figs = apply_page_hist_bins(raw_figs, raw, books)
            # a normal Q-Q page: one qq plot with Origin's line, band and axes (opju_qq)
            raw_figs = apply_qq(raw_figs, books, raw)
            # a Stat page's legend flag; ridgeline colours, overlap, x title
            raw_figs = apply_ridgeline_style(raw_figs, raw)
            # a Pareto page's bar / line colour, when not Origin's default (opju_pareto_colors)
            raw_figs = apply_pareto_colors(raw_figs, raw)
            raw_figs = apply_pareto_dash(raw_figs, raw)  # ... and its line's dash (F-930)
            raw_figs = apply_pareto_text(raw_figs, raw)  # ... and its text sizes (F-995)
            # a heatmap / contour / ternary kept only when its book was imported
            raw_figs = bind_map_books(raw_figs, books)
            # ... and its colour scale only when its range holds the cells (opju_map_scale_fit)
            raw_figs = refuse_unfit_scales(raw_figs, books)
            # a heatmap page's second layer, when it is the scale's colour bar (opju_map_colorbar)
            raw_figs = mark_colorbars(raw_figs, books)
            # an error-bar plot's bars drawn on the curve it decorates, if proven
            raw_figs = attach_error_bars(raw_figs, books)
            # a text-category chart whose error bars the Stat Stage cannot draw: left out whole
            raw_figs = refuse_rich_errors(raw_figs)
            # a filtered book's curves: drawn with the rows its proven filter keeps
            raw_figs = apply_row_filters(raw_figs, books, raw)
            # an automatic axis title (%(?X) / %(?Y)): the first curve's name (opju_auto_titles)
            raw_figs = apply_auto_titles(raw_figs, books)
            # curves the legend text does not name get no legend row (opju_legend_presence)
            raw_figs = apply_legend_listing(raw_figs)
            raw_figs, preview_diagnostics = attach_opju_graph_previews(raw_figs, raw)
            # an unresolved-plot note stays only on a page that draws nothing (F-910)
            raw_figs = settle_unresolved(raw_figs)
        figs, fidelity = assess_origin_figures(
            raw_figs,
            container=container,
            source_names=book_source_names(books),
            preview_diagnostics=preview_diagnostics,
        )
        if container == "opju":
            # a page counts as recovered when one of its layers is IMPORTED:
            # a page whose decoded layers were all filtered (no curves, no
            # source) is still reported, with Origin's saved preview
            imported = {str(f.get("name")) for f in figs}
            missed = unrecovered_graph_pages(raw, imported)
            embedded = unrecovered_embedded_graphs(raw, imported)
    except (IndexError, ValueError, ArithmeticError, KeyError, struct.error):
        # Figures are an optional nicety; a decode hiccup on a malformed or
        # truncated project must degrade to "no figures", never fail the
        # whole import (the data books already succeeded above).
        figs = []
        fidelity = origin_figure_decode_failure(container=container)
    manifest = apply_container_integrity(fidelity, raw, container)
    if container == "opj":
        # .opj graph windows the layer gate skips (``opj_graph_windows``),
        # reported in the same shape as the .opju pages below.
        try:
            names = unrecovered_graph_windows(raw)
        except (IndexError, ValueError, ArithmeticError, KeyError, struct.error):
            names = []  # same degrade-not-fail rule as the figures above
        missed = GraphPageReport(len(names), [{"page_name": n} for n in names])
    if missed.missing or missed.unattributed:
        # A graph window the figure decoder could not read is diagnosed, not
        # silently absent ("no graph records found" would then be untrue).
        code = "graphs_not_recovered" if missed.missing else "graph_content_unattributed"
        omissions = [o for o in manifest["omissions"] if o != "no_graph_records"]
        manifest = {**manifest, "omissions": sorted({*omissions, code})}
        if missed.missing:
            manifest["unrecovered_graph_count"] = missed.missing
            manifest["unrecovered_graphs"] = [dict(g) for g in missed.pages]
    if embedded[0]:
        # fit-report / sparkline graphs inside a workbook (opju_embedded_graphs):
        # listed apart, not as lost user graphs -- their data are the report's
        # or the sheet's own columns
        manifest["embedded_graph_count"] = embedded[0]
        manifest["embedded_graphs"] = embedded[1]
    worksheet = primary.metadata.get("origin_worksheet_fidelity") if primary is not None else None
    if isinstance(worksheet, Mapping):
        manifest = {**manifest, "worksheet": worksheet_fidelity_summary(worksheet)}
    return figs, manifest
