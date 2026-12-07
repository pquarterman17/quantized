// A category axis on Y3 and further axes (item 54, P6; Y2's twin is lib/catY2.ts). The payload is built before the screen tags a
// series to Y3+ (`multiYView`), so this stage tags them itself, by CHANNEL, from the saved model (`yAxisOf` + `yAxes`): then Y1's and
// Y2's levels are those of their own columns, and each Y3+ axis names the levels of its own. A Y3+ axis is a category axis when its
// columns are text, or when the user picked Category for it (`ExtraYAxis.fmt.category`; an axis that follows Y1's format never is one).
// The export's twin is `y_axes[].cat` (lib/multiYWire.ts, calc/axis_levels.py).

import type uPlot from "uplot";

import { catLevels, type CatLevels } from "./catLevels";
import type { ExtraYAxis } from "./multiYModel";
import { categoricalXPayload, categoricalYPayload, type PlotPayload } from "./plotdata";
import { withY2Categories } from "./catY2";
import type { DataStruct } from "./types";

declare module "./plotdata" {
  interface PlotPayload {
    /** Y3 and further axes that show levels, by axis number (3 = Y3): their values are positions 0, 1, 2 ... */
    extraCategories?: Record<number, string[]>;
  }
}

/** The Y3+ axes in play: channel -> axis number (axes that exist), and the axes whose user picked Category. */
export interface ExtraCat { of: Record<number, number>; picked: Record<number, boolean> }

/** `null` when no Y3+ axis is in play. An assignment to an axis that does not exist (an orphan) stays on Y1, as on the canvas. */
export function extraCatSpec(yAxes: readonly ExtraYAxis[], yAxisOf: Readonly<Record<number, number>>): ExtraCat | null {
  const of: Record<number, number> = {}, picked: Record<number, boolean> = {};
  for (const [ch, n] of Object.entries(yAxisOf)) {
    const spec = yAxes[n - 3];
    if (!spec) continue;
    of[+ch] = n;
    picked[n] = spec.fmt?.category === true;
  }
  return Object.keys(of).length ? { of, picked } : null;
}

/** The channels of `channels` that axis `n` takes. */
const channelsOn = (channels: readonly number[], extra: ExtraCat, n: number): number[] => channels.filter((c) => extra.of[c] === n);

/** Each series of an extra axis tagged `axis: n - 1` (the canvas does the same later; `payload.series` is parallel to `channels`). */
export function tagExtraAxes(payload: PlotPayload, channels: readonly number[], extra: ExtraCat | null): PlotPayload {
  if (!extra || payload.series.length !== channels.length) return payload;
  return { ...payload, series: payload.series.map((s, i) => (extra.of[channels[i]] ? { ...s, axis: extra.of[channels[i]] - 1 } : s)) };
}

/** The levels of each Y3+ axis whose columns are text or picked as Category; their values become positions. */
export function categoricalExtraPayload(payload: PlotPayload, data: DataStruct, channels: readonly number[], extra: ExtraCat | null): PlotPayload {
  if (!extra || payload.series.length !== channels.length) return payload;
  const levels: Record<number, CatLevels> = {};
  for (const n of new Set(Object.values(extra.of))) {
    const cat = catLevels(data, channelsOn(channels, extra, n), extra.picked[n]);
    if (cat) levels[n] = cat;
  }
  if (!Object.keys(levels).length) return payload;
  const position = Object.fromEntries(Object.entries(levels).map(([n, c]) => [n, new Map(c.levels.map((lvl, i) => [lvl, i]))]));
  const cols = (payload.data as (number | null)[][]).map((col, i) => {
    const map = i ? position[(payload.series[i - 1].axis ?? 0) + 1] : undefined;
    return map ? col.map((v) => (v == null ? null : (map.get(v) ?? null))) : col;
  });
  return { ...payload, data: cols as unknown as uPlot.AlignedData, extraCategories: Object.fromEntries(Object.entries(levels).map(([n, c]) => [n, c.labels])) };
}

/** Every category stage of a fetched payload, in one place: X, then Y1 (the channels on no other axis), Y2, Y3+. */
export function withAxisCategories(
  raw: PlotPayload, data: DataStruct, xKey: number | null, xType: Parameters<typeof categoricalXPayload>[3],
  channels: readonly number[], o: { y2Keys: readonly number[] | null; y: boolean; y2: boolean | null | undefined; extra: ExtraCat | null },
): PlotPayload {
  const taken = [...(o.y2Keys ?? []), ...channels.filter((c) => o.extra?.of[c])];
  const left = categoricalYPayload(categoricalXPayload(tagExtraAxes(raw, channels, o.extra), data, xKey, xType), data, channels, taken, o.y);
  return categoricalExtraPayload(withY2Categories(left, data, channels, o.y2), data, channels, o.extra);
}
