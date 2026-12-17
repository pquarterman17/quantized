// The Stat Stage's Pareto draw (`statRenderPareto.ts`): the series of the picked category column
// (and value column), and the export request for the settled draw. Local, synchronous math
// (`lib/statPareto`); no backend call. Category = the "group by" column.

import type { StatplotFigureSpec } from "../../lib/api/figures";
import { resolveToHex } from "../../lib/color";
import type { Dist2Extra } from "../../lib/statDist2Extra";
import { paretoRows, paretoSeries, paretoValueRefusal } from "../../lib/statPareto";
import type { DataStruct } from "../../lib/types";
import { seriesColor } from "../../lib/uplotOpts";
import type { ParetoDraw } from "./statRenderPareto";

export interface ParetoOpts {
  /** The category column (the "group by" pick); null refuses with the reason. */
  catCol: number | null;
  /** The value column, summed per category; used only with `sum`. */
  valueCol: number;
  /** Sum the value column instead of counting the rows. */
  sum: boolean;
  table: boolean;
  valueLabel: string;
  groupLabel: string;
  /** The opt-in cut-off reference and right axis title (`Dist2Extra.paretoCutoff` / `paretoRightTitle`). */
  extra?: Dist2Extra;
}

const titled = (t: string | undefined): string | undefined => (t ? t : undefined);

/** The Pareto draw; throws the reason it cannot draw. */
export function computeParetoDraw(data: DataStruct, o: ParetoOpts): ParetoDraw {
  if (o.catCol == null) throw new Error('a Pareto chart needs a category: pick a "group by" column');
  const refusal = o.sum ? paretoValueRefusal(data, o.valueCol, o.valueLabel) : null;
  if (refusal) throw new Error(refusal);
  const { leftOut, ...rows } = paretoRows(data, o.catCol, o.sum ? o.valueCol : null);
  const keepOrder = o.extra?.paretoKeepOrder === true;
  const series = paretoSeries(rows.labels, rows.values, keepOrder);
  return {
    mode: "pareto", series, rows, leftOut, table: o.table,
    valueLabel: titled(o.extra?.yTitle) ?? (o.sum ? o.valueLabel : "Count"), groupLabel: titled(o.extra?.xTitle) ?? o.groupLabel, // an Origin page's own axis titles
    ...(o.extra?.paretoCutoff !== undefined ? { cutoff: o.extra.paretoCutoff } : {}),
    ...(o.extra?.paretoRightTitle ? { rightTitle: o.extra.paretoRightTitle } : {}),
    ...(o.extra?.paretoBarColor ? { barColor: o.extra.paretoBarColor } : {}),
    ...(o.extra?.paretoLineColor ? { lineColor: o.extra.paretoLineColor } : {}),
    ...(o.extra?.paretoLineDash ? { lineDash: o.extra.paretoLineDash } : {}),
    ...(o.extra?.paretoBarValue ? { barValue: o.extra.paretoBarValue, ...(o.extra.paretoBarValueColor ? { barValueColor: o.extra.paretoBarValueColor } : {}) } : {}),
    ...(keepOrder ? { keepOrder } : {}),
    ...(o.extra?.paretoCentreLine ? { centred: true } : {}),
    ...(o.extra?.paretoRightMax !== undefined ? { rightMax: o.extra.paretoRightMax } : {}),
  };
}

/** The status line's count of rows the category column left out (a blank cell, or a column that stops before the
 *  sheet's last row, is a missing category: the row is in no bar), or null when every row has one (a row with
 *  no category and no value to sum is not counted: nothing is lost). */
export function paretoLeftOutNote(d: ParetoDraw): string | null {
  return d.leftOut > 0 ? `${d.leftOut} row${d.leftOut === 1 ? "" : "s"} with no category left out` : null;
}

/** A sheet that already holds one total per category, drawn as a count of ROWS: every category appears once, so every bar is 1.
 *  Says so, and what to do, since counting is the default and the bars alone read as a bug. */
export function paretoTallyNote(d: ParetoDraw): string | null {
  const s = d.series;
  return s.kind === "count" && s.values.length >= 2 && s.values.every((v) => v === 1)
    ? 'Every category appears once, so every bar is 1 (the bars count rows). If this sheet already holds totals, set "bars" to "Sum of" and pick the value column (More options).'
    : null;
}

/** Series colour `i` as the `#rrggbb` matplotlib reads: `seriesColor` is a CSS token (`oklch(...)` under the theme),
 *  which the server cannot parse. Falls back to the theme-less default when the browser cannot resolve it. */
const FALLBACK = ["#8b5cf6", "#ef4444"];
function exportHex(i: number): string {
  return resolveToHex(seriesColor(i)) ?? FALLBACK[i] ?? FALLBACK[0];
}

/** The export request for a settled Pareto draw: the rows, from which the server re-derives the series. */
export function paretoExportSpec(d: ParetoDraw, fmt: string): StatplotFigureSpec {
  return {
    kind: "pareto", data: d.rows.values ?? [], labels: d.rows.labels, fmt, x_label: d.groupLabel, y_label: d.valueLabel,
    dist3: { type: "pareto", count: d.rows.values == null, table: d.table, ...(d.cutoff !== undefined ? { cutoff: d.cutoff } : {}), ...(d.rightTitle ? { right_label: d.rightTitle } : {}), ...(d.rows.values == null ? {} : { value_label: d.valueLabel }), ...(d.keepOrder ? { keep_order: true } : {}), ...(d.lineDash ? { line_dash: d.lineDash } : {}), ...(d.centred ? { centred: true } : {}), ...(d.barValue ? { bar_value_origin: d.barValue, ...(d.barValueColor ? { bar_value_color: d.barValueColor } : {}) } : {}), ...(d.rightMax !== undefined ? { right_max: d.rightMax } : {}), bar_color: d.barColor ?? exportHex(0), line_color: d.lineColor ?? exportHex(1) },
    filename: `pareto_${d.groupLabel.trim() || "categories"}`,
  };
}
