import type { OriginFidelityManifest, OriginFidelityStatus } from "./types";

export interface OriginFidelityEntry {
  id: string;
  stem: string;
  siblingIds: string[];
  manifest: OriginFidelityManifest;
}

const LABELS: Record<string, string> = {
  advanced_axis_types: "advanced axis types",
  axis_scale_not_drawn: "an axis scale type the app cannot draw (drawn linear / log)",
  scale_marks_not_drawn: "text, legend and shapes placed on a probability, probit, reciprocal or logit axis",
  point_looks_not_drawn: "single points with a symbol, size or color of their own (they keep the look of their curve)",
  ref_lines_not_drawn: "reference lines: labels, lines placed by a formula, filled bands and layers the graph cannot carry",
  curve_sheet_mismatch: "curves to check: recorded on another sheet",
  curve_sheet_unresolved: "curves left out (their sheet not proven): see Recover",
  curves_left_out: "curves left out (X, rows or plot type not proven): see Recover",
  error_bar_plots: "error-bar plots not attached to their curve: see Recover",
  error_bars: "error bars",
  exact_curve_bindings: "exact curve bindings",
  figure_decode_error: "graph decode failed",
  graph_content_unattributed: "graph content found but its window not identified",
  graphs_not_recovered: "graphs present but not recovered",
  file_truncated: "file appears incomplete or truncated — books and columns past the cut are missing",
  filtered_internal_graph_records: "internal graph records filtered",
  graphic_objects: "drawn arrows and shapes",
  layer_geometry: "layer geometry",
  layers_not_read: "a layer of the page could not be read: not drawn",
  legend_unmatched: "the legend could not be matched to the curves (each curve keeps its column name)",
  line_symbol_mode: "line + symbol mode",
  line_width: "line widths",
  no_graph_records: "no graph records found",
  off_page_layer: "off the page in Origin: not drawn as a panel",
  rich_text_run_formatting: "per-run rich-text formatting",
  saved_graph_preview: "saved Origin preview",
  second_axis_curves_drawn_on_first_scale: "the second Y scale (its curves are drawn on the first scale, so they read wrong there)",
  some_curve_colors: "some curve colors",
  some_curve_styles: "some curve styles",
  symbol_size: "symbol sizes",
  custom_number_format_right: "the custom number format of the right axis",
  custom_number_format_top: "the custom number format of the top axis",
  custom_number_format_x: "the custom number format of the X axis",
  custom_number_format_y: "the custom number format of the Y axis",
  typed_tick_labels_right: "tick labels typed by hand on the right axis (it shows its own numbers)",
  typed_tick_labels_top: "tick labels typed by hand on the top axis (it shows its own numbers)",
  typed_tick_labels_x: "tick labels typed by hand on the X axis (it shows its own numbers)",
  typed_tick_labels_y: "tick labels typed by hand on the Y axis (it shows its own numbers)",
};

export function originFidelityLabel(code: string): string {
  return LABELS[code] ?? code.replaceAll("_", " ");
}

export function originFidelityStatusLabel(status: OriginFidelityStatus): string {
  if (status === "best_effort") return "Best effort";
  if (status === "reference_only") return "Reference only";
  return status === "exact" ? "Exact" : "Unresolved";
}

/** The import toast for one Origin project. Worksheet data that was NOT
 *  imported leads (it is data the user may be missing, so the toast is a
 *  warning); the per-kind detail lives in the Library's Origin fidelity
 *  entry and each book's Origin provenance card. */
export function originImportToast(
  stem: string,
  m: OriginFidelityManifest,
): { msg: string; kind: "info" | "danger" } {
  // A "record" is one graph LAYER (falcon: 34 records in 18 pages); say so, a page count beside it read as a contradiction
  const graphs = `${m.graph_records_actionable} of ${m.graph_records_total} Origin graph layers are editable`;
  const lost = (m.worksheet?.losses ?? []).reduce((n, loss) => n + loss.count, 0);
  const missedGraphs = m.unrecovered_graph_count ?? 0;
  const parts: string[] = [];
  if (lost > 0) parts.push(lost === 1 ? "1 worksheet item" : `${lost} worksheet items`);
  if (missedGraphs > 0) parts.push(missedGraphs === 1 ? "1 graph" : `${missedGraphs} graphs`);
  else if (m.omissions.includes("graph_content_unattributed")) parts.push("graph content");
  if (parts.length > 0) {
    return { msg: `${stem}: ${parts.join(" and ")} could not be imported. ${graphs}`, kind: "danger" };
  }
  return { msg: `${stem}: ${graphs}; fidelity details saved`, kind: "info" };
}
