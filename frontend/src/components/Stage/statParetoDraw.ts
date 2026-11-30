// The Stat Stage's Pareto draw (`statRenderPareto.ts`): the series of the picked category column
// (and value column), and the export request for the settled draw. Local, synchronous math
// (`lib/statPareto`); no backend call. Category = the "group by" column.

import type { StatplotFigureSpec } from "../../lib/api/figures";
import { paretoRows, paretoSeries } from "../../lib/statPareto";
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
}

/** The Pareto draw; throws the reason it cannot draw. */
export function computeParetoDraw(data: DataStruct, o: ParetoOpts): ParetoDraw {
  if (o.catCol == null) throw new Error('a Pareto chart needs a category: pick a "group by" column');
  const rows = paretoRows(data, o.catCol, o.sum ? o.valueCol : null);
  const series = paretoSeries(rows.labels, rows.values);
  return {
    mode: "pareto", series, rows, table: o.table,
    valueLabel: o.sum ? o.valueLabel : "Count", groupLabel: o.groupLabel,
  };
}

/** The export request for a settled Pareto draw: the rows, from which the server re-derives the series. */
export function paretoExportSpec(d: ParetoDraw, fmt: string): StatplotFigureSpec {
  return {
    kind: "pareto", data: d.rows.values ?? [], labels: d.rows.labels, fmt, x_label: d.groupLabel, y_label: d.valueLabel,
    dist3: { type: "pareto", count: d.rows.values == null, table: d.table, bar_color: seriesColor(0), line_color: seriesColor(1) },
    filename: `pareto_${d.groupLabel}`,
  };
}
