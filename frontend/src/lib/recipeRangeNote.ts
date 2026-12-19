// A recipe applied with a FIXED axis range keeps that range (the recipe's author chose it), but a range recorded for one
// dataset can sit almost wholly outside another's data (a reflectivity X of 0.005-0.03 on a scan that runs to 0.17). The
// figure then draws a fraction of the data with nothing saying so. This says so: a note for the apply status, never a
// change to the range. Pure.

import { effectiveChannels } from "./plotdata";
import type { PlotView } from "./plotview";
import type { Dataset } from "./types";

/** Fewer than this share of the points inside a fixed range is "most of the data hidden". */
const HIDDEN_SHARE = 0.5;

function outsideShare(values: Iterable<number>, lim: readonly [number | null, number | null]): number {
  const [a, b] = [lim[0] ?? -Infinity, lim[1] ?? Infinity]; // a half-open range has one free end
  let total = 0;
  let outside = 0;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    total += 1;
    if (v < lo || v > hi) outside += 1;
  }
  return total === 0 ? 0 : outside / total;
}

function* column(data: Dataset["data"], ch: number | null): Generator<number> {
  if (ch === null) yield* data.time;
  else for (const row of data.values) yield row[ch];
}

/** "" when the view's fixed ranges leave most of `dataset`'s data visible (or it has none); otherwise a short sentence
 *  naming each axis whose fixed range hides most of the points. The Y checks run over the channels the figure really
 *  plots (a view with no explicit pick plots the default curves), the left axis against `yLim` and the right axis
 *  against `y2Lim`. */
export function hiddenRangeNote(
  dataset: Dataset,
  view: Pick<PlotView, "xKey" | "yKeys" | "xLim" | "yLim"> & Partial<Pick<PlotView, "y2Keys" | "y2Lim" | "seriesOrder">>,
): string {
  const parts: string[] = [];
  const lim = (l: readonly [number | null, number | null]) => `${l[0] ?? "auto"} to ${l[1] ?? "auto"}`;
  if (view.xLim && outsideShare(column(dataset.data, view.xKey), view.xLim) > HIDDEN_SHARE) {
    parts.push(`its fixed X range ${lim(view.xLim)} hides most of this data`);
  }
  const plotted = effectiveChannels(dataset.data, view.yKeys, view.xKey, dataset.channelRoles, view.seriesOrder ?? null);
  const right = new Set(view.y2Keys ?? []);
  const sideValues = (onRight: boolean) => plotted.filter((ch) => right.has(ch) === onRight).flatMap((ch) => [...column(dataset.data, ch)]);
  if (view.yLim && outsideShare(sideValues(false), view.yLim) > HIDDEN_SHARE) {
    parts.push(`its fixed Y range ${lim(view.yLim)} hides most of this data`);
  }
  if (view.y2Lim && outsideShare(sideValues(true), view.y2Lim) > HIDDEN_SHARE) {
    parts.push(`its fixed right Y range ${lim(view.y2Lim)} hides most of this data`);
  }
  return parts.join("; ");
}
