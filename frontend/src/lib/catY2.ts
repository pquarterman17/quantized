// A category axis on the SECOND Y axis (item 54, P6). Y1's (`categoricalYPayload`, lib/plotdata.ts) reads the curves on the left axis; this reads
// the curves on Y2 the same way, through the one resolver (`lib/catLevels.ts`): their values become ordinal positions 0, 1, 2 ... and
// `y2Categories` names them. A text column on Y2 is a category axis by itself; a numeric one only when the user picked Category for Y2
// (`AxisFormat.category` on `y2Fmt`; a Y2 that follows Y's format never is one). The export's twin is `y2_cat` (lib/figureCatSpec.ts, calc/axis_levels.py).

import type uPlot from "uplot";

import { catLevels } from "./catLevels";
import type { PlotPayload } from "./plotdata";
import type { DataStruct } from "./types";

declare module "./plotdata" {
  interface PlotPayload {
    /** The second Y axis shows these levels: its values are positions 0, 1, 2 ... */
    y2Categories?: string[];
  }
}

/** The channels of `channels` drawn on Y2 (series are in channel order; Y3 and further axes are not Y2). */
export const y2Channels = (series: readonly { axis?: number }[], channels: readonly number[]): number[] => channels.filter((_, i) => (series[i]?.axis ?? 0) === 1);

/** The Y2 stage of the payload: `flag` true = the user picked Category, false = a text column only, null = none (a view with Y3 and further
 *  axes: their series are tagged later, so Y2's columns cannot be told apart here). */
export const withY2Categories = (payload: PlotPayload, data: DataStruct, channels: readonly number[], flag: boolean | null | undefined): PlotPayload =>
  flag === null ? payload : categoricalY2Payload(payload, data, channels, flag === true);

export function categoricalY2Payload(payload: PlotPayload, data: DataStruct, channels: readonly number[], forced: boolean): PlotPayload {
  const own = payload.series.length === channels.length ? y2Channels(payload.series, channels) : [];
  const cat = own.length ? catLevels(data, own, forced) : null;
  if (!cat) return payload;
  const position = new Map(cat.levels.map((lvl, i) => [lvl, i]));
  const cols = (payload.data as (number | null)[][]).map((col, i) => (i && payload.series[i - 1].axis === 1 ? col.map((v) => (v == null ? null : (position.get(v) ?? null))) : col));
  return { ...payload, data: cols as unknown as uPlot.AlignedData, y2Categories: cat.labels };
}
