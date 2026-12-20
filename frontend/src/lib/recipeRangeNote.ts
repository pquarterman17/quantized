// A recipe applied with a FIXED axis range keeps that range (the recipe's author chose it), but a range recorded for one
// dataset can sit almost wholly outside another's data (a reflectivity X of 0.005-0.03 on a scan that runs to 0.17). The
// figure then draws a fraction of the data with nothing saying so. This says so: a note for the apply status, never a
// change to the range. Pure.

import { effectiveChannels } from "./plotdata";
import { lineEntersView } from "./rangeHidesAll";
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

/** True when there are finite points but none lies inside the X range and its own axis' Y range. */
function jointlyHidden(
  dataset: Dataset,
  view: Parameters<typeof hiddenRangeNote>[1],
  plotted: number[],
  right: Set<number>,
): boolean {
  const xs = [...column(dataset.data, view.xKey)];
  let any = false;
  for (const ch of plotted) {
    const ylim = right.has(ch) ? view.y2Lim : view.yLim;
    let i = 0;
    for (const y of column(dataset.data, ch)) {
      const x = xs[i++];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      any = true;
      if (outsideShare([x], view.xLim!) === 0 && (!ylim || outsideShare([y], ylim) === 0)) return false;
    }
  }
  return any;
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
  const plottedCh = effectiveChannels(dataset.data, view.yKeys, view.xKey, dataset.channelRoles, view.seriesOrder ?? null);
  const rightCh = new Set(view.y2Keys ?? []);
  // A line between two points can cross a view that holds none of them: then "all" would be wrong, and it says so.
  const lineMayCross = (): boolean => {
    const xs = [...column(dataset.data, view.xKey)];
    return plottedCh.some((ch) => lineEntersView(xs, [...column(dataset.data, ch)], view.xLim, rightCh.has(ch) ? view.y2Lim : view.yLim));
  };
  const how = (share: number) => (share >= 1 ? (lineMayCross() ? "every point of this data (a line between two points may still cross it)" : "all of this data") : "most of this data");
  const lim = (l: readonly [number | null, number | null]) => `${l[0] ?? "auto"} to ${l[1] ?? "auto"}`;
  const xShare = view.xLim ? outsideShare(column(dataset.data, view.xKey), view.xLim) : 0;
  if (view.xLim && xShare > HIDDEN_SHARE) parts.push(`its fixed X range ${lim(view.xLim)} hides ${how(xShare)}`);
  const plotted = effectiveChannels(dataset.data, view.yKeys, view.xKey, dataset.channelRoles, view.seriesOrder ?? null);
  const right = new Set(view.y2Keys ?? []);
  const sideValues = (onRight: boolean) => plotted.filter((ch) => right.has(ch) === onRight).flatMap((ch) => [...column(dataset.data, ch)]);
  const yShare = view.yLim ? outsideShare(sideValues(false), view.yLim) : 0;
  if (view.yLim && yShare > HIDDEN_SHARE) parts.push(`its fixed Y range ${lim(view.yLim)} hides ${how(yShare)}`);
  const y2Share = view.y2Lim ? outsideShare(sideValues(true), view.y2Lim) : 0;
  if (view.y2Lim && y2Share > HIDDEN_SHARE) parts.push(`its fixed right Y range ${lim(view.y2Lim)} hides ${how(y2Share)}`);
  // Each range alone leaves some points, but no point is inside all of them (a row must pass X and its own Y).
  if (parts.length === 0 && view.xLim && (view.yLim || view.y2Lim) && jointlyHidden(dataset, view, plotted, right)) {
    parts.push(`its fixed X and Y ranges together hide ${lineMayCross() ? "every point of this data (a line between two points may still cross them)" : "all of this data"}`);
  }
  return parts.join("; ");
}
