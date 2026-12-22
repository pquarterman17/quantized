// Everything a Smith chart draws, from the dataset and the view: ONE function for the canvas, the export builder, the popup and the
// cursor readout, so they cannot be told different things. The rows are the dataset's analysis view (manual exclusions and Data
// Filter failures dropped, the plot's row window applied); each drawn point remembers its SOURCE row, which the readout names.

import { pieLabelAt } from "./pieLabels";
import { radarChannels } from "./radarModel";
import { measuredRangedView } from "./measuredCut";
import type { RowRange } from "./rowRange";
import type { ColumnProps } from "./columnProps";
import { radarFmt } from "./radarOptions";
import { gammaOfCells, readSmithOptions, smithCaption, smithGrid, smithNote, smithRefusal, swrOfGamma, zOfGamma, SMITH_Z0, type Cx, type SmithGrid, type SmithOptions } from "./smithOptions";
import type { Dataset } from "./types";

export interface SmithPoint {
  /** The worksheet row (0-based source row) behind the point. */
  row: number;
  /** Gamma, or null where a cell is missing or the point is outside the unit circle (not drawn). */
  gamma: Cx | null;
  /** |Gamma| > 1: not drawn, counted. */
  outside: boolean;
  /** The point's label (every n-th drawn point), or "". */
  label: string;
}

export interface SmithModel {
  refusal: string | null;
  options: SmithOptions;
  /** The two columns (dataset channels). */
  cols: [number, number];
  /** The trace's legend text: the user's rename of the first column, else the two column names. */
  name: string;
  caption: string;
  points: SmithPoint[];
  grid: SmithGrid;
  note: string | null;
  /** How many points lie outside the unit circle. */
  outside: number;
}

/** The two columns a chart reads: the options', else the first two numeric plotted columns. */
export function smithColumns(options: SmithOptions, channels: readonly number[], nChannels: number): [number, number] | null {
  if (options.cols && options.cols.every((c) => c < nChannels)) return options.cols;
  return channels.length >= 2 ? [channels[0], channels[1]] : null;
}

export function smithModel(
  dataset: Dataset | null,
  yKeys: readonly number[] | null,
  seriesLabels: Record<number, string>,
  chart: unknown,
  rowRange?: RowRange | null,
  columnProps?: Record<number, ColumnProps>,
): SmithModel {
  const options = readSmithOptions(chart);
  const empty = (refusal: string | null): SmithModel => ({ refusal, options, cols: [0, 1], name: "", caption: "", points: [], grid: smithGrid(false), note: null, outside: 0 });
  if (!dataset) return empty(null);
  const view = measuredRangedView(dataset, rowRange); // a SIMS element's filled cells are blank, not values
  if (view.refusal) return empty(`Plot row range: ${view.refusal}.`);
  const data = view.data ?? dataset.data;
  const channels = radarChannels(data, yKeys);
  const cols = smithColumns(options, channels, data.labels.length);
  const refusal = smithRefusal(data.time.length, cols ? 2 : channels.length);
  if (refusal || !cols) return empty(refusal);
  const [a, b] = cols;
  const nameA = data.labels[a] ?? `Series ${a + 1}`, nameB = data.labels[b] ?? `Series ${b + 1}`;
  const full = dataset.data;
  const labelCol = options.labels ?? -1; // the X column (the frequency) unless another is chosen
  let drawn = 0, outside = 0;
  const points: SmithPoint[] = data.time.map((_t, k) => {
    const row = view.rowIds?.[k] ?? k;
    const cell = gammaOfCells(options, data.values[k]?.[a], data.values[k]?.[b]);
    if (cell.outside) outside++;
    const gamma = cell.outside ? null : cell.gamma;
    let label = "";
    if (gamma && options.labelEvery && drawn++ % options.labelEvery === 0) label = pieLabelAt(full, labelCol, row, columnProps ?? dataset.columnProps);
    return { row, gamma, outside: cell.outside, label };
  });
  const windowRows = rowRange ? rowRange.to - rowRange.from + 1 : dataset.data.time.length;
  return {
    refusal: null, options, cols, name: seriesLabels[a] ?? `${nameA}, ${nameB}`, caption: smithCaption(options, nameA, nameB), points,
    grid: smithGrid(options.admittance === true), note: smithNote(Math.max(0, windowRows - data.time.length), outside), outside,
  };
}

/** The cursor's text for the drawn point `p`: the impedance in ohm (and normalised), Gamma as magnitude and angle, and the SWR, all
 *  of the point's TRUE row (its worksheet row number, never its place in a filtered view). */
export function smithReadout(m: SmithModel, p: SmithPoint): string {
  if (!p.gamma) return "";
  const z0 = m.options.z0 ?? SMITH_Z0;
  const [r, x] = zOfGamma(p.gamma);
  const mag = Math.hypot(p.gamma[0], p.gamma[1]), ang = (Math.atan2(p.gamma[1], p.gamma[0]) * 180) / Math.PI;
  const swr = swrOfGamma(p.gamma);
  const cx = (re: number, im: number) => `${radarFmt(re)} ${im < 0 ? "\u2212" : "+"} j${radarFmt(Math.abs(im))}`;
  const z = Number.isFinite(r) ? `Z = ${cx(r * z0, x * z0)} \u03a9 (z = ${cx(r, x)})` : "Z = \u221e (open)";
  return `row ${p.row + 1}: ${z}, \u0393 = ${radarFmt(mag)} \u2220 ${radarFmt(ang)}\u00b0, SWR = ${Number.isFinite(swr) ? radarFmt(swr) : "\u221e"}`;
}
