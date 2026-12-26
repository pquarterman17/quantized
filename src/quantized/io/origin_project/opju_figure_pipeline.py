"""The figure pipeline of an ``.opju`` import: the extraction, then every fold that resolves
what the raw layers cannot say alone (kinds, titles, legends, row filters ...).

Moved out of ``import_manifest.origin_figures_and_fidelity`` so that it can run on more than one
byte stream: the file as stored, and the file with its LZ4 attachments spliced in (F-990,
``opju_packed_fit_pages``). Same steps, same order.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from quantized.datastruct import DataStruct
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.graph_preview import PreviewDiagnostic, attach_opju_graph_previews
from quantized.io.origin_project.opju_auto_titles import apply_auto_titles
from quantized.io.origin_project.opju_bar_kinds import apply_bar_kinds
from quantized.io.origin_project.opju_box_bare_look import apply_bare_look
from quantized.io.origin_project.opju_box_look import apply_box_look
from quantized.io.origin_project.opju_category_bars import refuse_rich_errors
from quantized.io.origin_project.opju_cdf_titles import apply_cdf_titles
from quantized.io.origin_project.opju_connected_pairs import restore_connected_pairs
from quantized.io.origin_project.opju_curve_row_filter import apply_row_filters
from quantized.io.origin_project.opju_curve_sheets import unbound_rebinds
from quantized.io.origin_project.opju_curve_window import RANGED
from quantized.io.origin_project.opju_data_only import settle_data_only
from quantized.io.origin_project.opju_error_bars import attach_error_bars
from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages
from quantized.io.origin_project.opju_hist_cumulative import pair_histogram_cumulative
from quantized.io.origin_project.opju_hist_page_bins import apply_page_hist_bins
from quantized.io.origin_project.opju_label_dataset import apply_label_datasets
from quantized.io.origin_project.opju_layer_kind import apply_layer_kinds
from quantized.io.origin_project.opju_legend_presence import apply_legend_listing
from quantized.io.origin_project.opju_map_colorbar import mark_colorbars
from quantized.io.origin_project.opju_map_plots import bind_map_books
from quantized.io.origin_project.opju_map_scale_fit import refuse_unfit_scales
from quantized.io.origin_project.opju_marginal import apply_marginal
from quantized.io.origin_project.opju_marginal_bins import apply_marginal_bins
from quantized.io.origin_project.opju_no_data import omit_unsaved_curves
from quantized.io.origin_project.opju_pareto import apply_pareto
from quantized.io.origin_project.opju_pareto_colors import apply_pareto_colors
from quantized.io.origin_project.opju_pareto_dash import apply_pareto_dash
from quantized.io.origin_project.opju_pareto_text import apply_pareto_text
from quantized.io.origin_project.opju_qq import apply_qq
from quantized.io.origin_project.opju_ridgeline_style import apply_ridgeline_style
from quantized.io.origin_project.opju_special_points import draw_special_points
from quantized.io.origin_project.opju_special_ticks import apply_special_ticks
from quantized.io.origin_project.opju_stat_box_settings import apply_stat_box_settings
from quantized.io.origin_project.opju_stat_label_apply import apply_stat_labels
from quantized.io.origin_project.opju_stat_plots import apply_stat_kinds
from quantized.io.origin_project.opju_stat_titles import apply_stat_titles
from quantized.io.origin_project.opju_text_bars import refuse_rows_on_panels
from quantized.io.origin_project.opju_top_title import apply_top_title
from quantized.io.origin_project.opju_unresolved_columns import settle_unresolved
from quantized.io.origin_project.opju_x_free_boxes import settle_x_free_boxes
from quantized.io.origin_project.progress import ImportProgress

__all__ = ["opju_figures"]


def connector_books(primary: DataStruct | None) -> list[str]:
    """Books the worksheet decode found saved without their data
    (``origin_worksheet_fidelity["unsaved_books"]``, F-010)."""
    wf = primary.metadata.get("origin_worksheet_fidelity") if primary is not None else None
    rows = wf.get("unsaved_books") if isinstance(wf, Mapping) else None
    return [str(r["book"]) for r in rows or [] if isinstance(r, Mapping) and r.get("book")]


def opju_figures(
    raw: bytes,
    books: list[DataStruct],
    primary: DataStruct | None,
    progress: ImportProgress | None = None,
) -> tuple[list[dict[str, Any]], list[PreviewDiagnostic]]:
    """``(figures, preview diagnostics)`` of the ``.opju`` bytes ``raw`` after every fold."""
    # curves of a book whose data the file does not hold: omitted with
    # that reason first (opju_no_data), before the sheet check below
    raw_figs = omit_unsaved_curves(
        extract_figures_opju(raw, row_windows=True, progress=progress),
        books,
        connector_books(primary),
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
    raw_figs = apply_bare_look(raw_figs, raw)  # no-box / dots-only layers (opju_box_bare_look)
    raw_figs = apply_top_title(raw_figs, raw)  # ... and its title: the top X title (F-864)
    raw_figs = settle_x_free_boxes(raw_figs)  # a box freed from sheet_x_not_found (F-801)
    raw_figs = restore_connected_pairs(raw_figs, raw)  # dots + data line: paired (F-1236)
    raw_figs = apply_label_datasets(raw_figs, raw, books)  # tick names from a dataset (F-1321)
    raw_figs = apply_special_ticks(raw_figs)  # labels typed on single ticks (F-1701)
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
    raw_figs = apply_auto_titles(raw_figs, books, raw)
    # curves the legend text does not name get no legend row (opju_legend_presence)
    raw_figs = apply_legend_listing(raw_figs)
    # a single point with its own symbol: a mark on a plain line (opju_special_points)
    raw_figs = draw_special_points(raw_figs)
    raw_figs, preview_diagnostics = attach_opju_graph_previews(raw_figs, raw)
    # an unresolved-plot note stays only on a page that draws nothing (F-910)
    raw_figs = settle_unresolved(raw_figs)
    return raw_figs, preview_diagnostics
