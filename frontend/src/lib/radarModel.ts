// Everything a radar chart draws, from the dataset and the view: ONE function for the canvas, the export builder and the popups, so
// the three cannot be told different things. The rows are the dataset's analysis view (manual exclusions and Data Filter failures
// dropped, the plot's row window applied), and the note under the plot counts what was dropped.

import { defaultPieLabels, pieLabelAt } from "./pieLabels";
import { isCategoricalChannel } from "./categorical";
import { polarChannels } from "./polar";
import { radarNote, radarOutside, radarPlace, radarRefusal, resolveRadar, readRadarOptions, type RadarGeometry } from "./radarOptions";
import { measuredRangedView } from "./measuredCut";
import type { RowRange } from "./rowRange";
import type { ColumnProps } from "./columnProps";
import type { DataStruct, Dataset } from "./types";

export interface RadarCurve {
  channel: number;
  /** The legend text: the user's rename, else "label (unit)". */
  name: string;
  /** Place on each spoke, 0..1, null where the cell is missing. */
  places: (number | null)[];
}

export interface RadarModel {
  /** Why nothing can be drawn (the stage and the export say it); the rest is empty then. */
  refusal: string | null;
  data: DataStruct | null;
  channels: number[];
  names: string[];
  g: RadarGeometry;
  curves: RadarCurve[];
  note: string | null;
}

const EMPTY_G: RadarGeometry = { n: 0, sign: -1, angles: [], scales: [], own: false, rings: 5, labelSpokes: [], ringLabels: [] };

/** The curves a radar chart draws: the plotted columns that hold numbers (a category column names the spokes, it is not a curve). */
export function radarChannels(data: DataStruct, yKeys: readonly number[] | null): number[] {
  return polarChannels(yKeys, data.labels.length).filter((ch) => ch >= 0 && ch < data.labels.length && !isCategoricalChannel(data, ch));
}

export function radarModel(
  dataset: Dataset | null,
  yKeys: readonly number[] | null,
  seriesLabels: Record<number, string>,
  chart: unknown,
  rowRange?: RowRange | null,
  columnProps?: Record<number, ColumnProps>,
): RadarModel {
  const none = (refusal: string | null): RadarModel => ({ refusal, data: null, channels: [], names: [], g: EMPTY_G, curves: [], note: null });
  if (!dataset) return none(null);
  const view = measuredRangedView(dataset, rowRange); // a SIMS element's filled cells are blank, not values
  if (view.refusal) return none(`Plot row range: ${view.refusal}.`);
  const data = view.data ?? dataset.data;
  const channels = radarChannels(data, yKeys);
  const n = data.time.length;
  const refusal = radarRefusal(n, channels.length);
  if (refusal) return { ...none(refusal), data };
  const o = readRadarOptions(chart);
  const g = resolveRadar(o, data.values, channels, n);
  // The names are read from the WHOLE sheet at each drawn row's SOURCE row: a text X (`x_category_labels`) is as long as the sheet,
  // so read off the pruned view it would no longer match and every spoke would be named by its number.
  const full = dataset.data;
  const col = o.labels !== undefined && (o.labels === -1 || o.labels < full.labels.length) ? o.labels : defaultPieLabels(full);
  const names = Array.from({ length: n }, (_v, k) => pieLabelAt(full, col, view.rowIds?.[k] ?? k, columnProps ?? dataset.columnProps));
  const windowRows = rowRange ? rowRange.to - rowRange.from + 1 : dataset.data.time.length;
  const dropped = Math.max(0, windowRows - n);
  const curves = channels.map((ch) => {
    const unit = data.units[ch];
    const label = data.labels[ch] ?? `Series ${ch + 1}`;
    return {
      channel: ch,
      name: seriesLabels[ch] ?? (unit ? `${label} (${unit})` : label),
      places: Array.from({ length: n }, (_v, k) => radarPlace(g, k, data.values[k]?.[ch])),
    };
  });
  return { refusal: null, data, channels, names, g, curves, note: radarNote(dropped, radarOutside(g, data.values, channels)) };
}
