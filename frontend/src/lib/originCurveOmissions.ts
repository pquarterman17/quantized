// Wording for `.opju` graph curves LEFT OUT of their graph
// (`OriginFigure.curve_sheet_omitted`, from
// `io/origin_project/opju_curve_sheets.py`): the reader omits a curve rather
// than draw it from a sheet, X or rows it cannot prove. The fidelity codes
// (`curve_sheet_unresolved`, `curves_left_out`, `error_bar_plots`) only say
// "some curves"; these lines name each one and why. Only the lazy Recover window imports this module.

import type { OriginCurveSheetOmission, OriginFigure } from "./types";

const WHY: Record<string, (recorded: string) => string> = {
  sheet_unknown: () => "the sheet it plots could not be proven",
  x_sheet_unproven: (r) => `the sheet of its X column could not be proven${r ? ` (Y is on ${r})` : ""}`,
  book_not_imported: (r) => `sheet ${r} was not imported`,
  column_not_imported: (r) => `that column of ${r} was not imported`,
  x_not_imported: (r) => `its X column on ${r} was not imported (often a text column)`,
  sheet_x_not_found: (r) => `no X column was found on ${r}; Origin may plot it by row or column position`,
  error_bar_plot: () => "it is an error-bar plot; its bars draw only from a decoded error column",
  error_bar_no_curve: () => "it is an error-bar plot naming no curve of this graph layer; Origin draws no bars for it",
  box_rule_not_the_apps: () => "its box chart is drawn with a rule (whiskers, box range or box style) that this app's box does not follow, so its boxes would differ from Origin's",
  y_is_sheet_x: (r) => `${r} was imported with this column as its X`,
  y_is_x_column: () => "it plots an X column, against an X stored in a form not decoded yet",
  x_token_differs: () => "the graph stores another X for it, in a form not decoded yet",
  worksheet_filter: () => "its workbook has a data filter whose condition is not proven yet; Origin plots only the rows it keeps",
  plot_type_not_drawn: () => "Origin draws it as a plot type not rebuilt here (e.g. a pie in a page of several graphs)",
  hidden_in_origin: () => "hidden in the Origin graph (Origin does not draw it); its column is still imported",
  x_not_a_column: () => "Origin plots it against row numbers or bins, not an X column",
  x_column_unknown: () => "its X column could not be found in the project",
  x_other_book: () => "its X column is in another workbook",
  plot_row_range: () => "Origin plots only part of its rows; that range is not rebuilt here",
  box_kind_not_decoded: () => "its box-chart kind (box, violin, strip…) could not be read",
  histogram_inset_not_placed: () => "the histogram layer has no place on the page: its frame is undecoded, nested in several layers, or overlaps another layer's frame partly",
  histogram_axis_differs_from_bins: () => "the layer's axis range shows none of its histogram bins",
  histogram_height_unproven: () => "the histogram's height (count, relative frequency or density) could not be read",
  histogram_cumulative_line_not_drawn: () => "it is the cumulative percent (0 to 100) of the layer's histogram, which the layer's count axis cannot show and no other axis is decoded for; the layer draws its bars only",
  curve_over_histogram_not_drawn: () => "Origin draws it over a histogram; the graph opens as the histogram, which cannot hold a line",
  stat_layer_in_multi_layer_page: () => "a statistics plot in a multi-panel graph is not rebuilt here",
  stat_layer_of_several_books: () => "a statistics plot drawn from several workbooks is not rebuilt here",
  stat_labels_not_decoded: () => "the category axis names its boxes from something other than the column names, which is not decoded here",
  stat_layer_second_y_axis: () => "the layer has a second Y axis that some of its statistics plots sit on, which is not rebuilt here",
  histogram_of_several_columns: () => "a histogram of several columns is not rebuilt here (one column at a time is)",
  stat_plot_x_not_decoded: () => "Origin draws it as a box chart or histogram from an X not decoded yet",
  map_plot_not_decoded: () => "it is a heatmap or contour whose data could not be bound",
  column_not_resolved: () => "the column it plots could not be identified in the project",
  plot_3d_not_drawn: () => "Origin draws it as a 3D plot, which this app does not draw",
  x_not_resolved: () => "no X column could be inferred for its workbook",
  column_id_unresolved: () => "its data is in the file but belongs to no workbook column the project records (a fit curve or other analysis result), so it is not bound",
  loose_dataset: (r) => `${r} is a dataset no workbook owns (Origin lists it as [??]); loose data is not imported as a book`,
  function_not_read: (r) => `it is a function plot (y = ${r}) that this app does not read as Origin does`,
  // no longer written by the importer (F-1040 `.opj`, F-1068 `.opju` draw the sticks); kept for notes in older saved sessions
  drop_lines_not_drawn: () => "Origin draws it as vertical drop lines (sticks) only, with no line or symbol of its own; drop lines are not drawn here",
  only_text_labels: () => "it is only text labels, which this app does not draw",
  no_line_no_symbol: () => "it has no line and no symbol, so Origin draws nothing for it",
  data_not_saved: (r) => `${r} is linked to an external file (Origin Data Connector) and its data was not saved in the project`,
};

/** One line per omitted curve of `figure`, e.g. "Book1 column B (X A): the
 *  sheet it plots could not be proven"; a plot whose column is unknown reads
 *  "A plot: ...". */
export function omittedCurveLines(figure: OriginFigure): string[] {
  return ((figure.curve_sheet_omitted ?? []) as OriginCurveSheetOmission[]).filter((o) => !(figure.stat_layer && o.reason === "stat_layer_in_multi_layer_page")).map((o) => { // a violin panel draws that one
    const why = WHY[o.reason]?.(o.recorded) ?? o.reason.replaceAll("_", " ");
    const who = o.book ? `${o.book} column ${o.y}${o.x ? ` (X ${o.x})` : ""}` : o.y || "A graph";
    return `${who}: ${why}`;
  });
}
