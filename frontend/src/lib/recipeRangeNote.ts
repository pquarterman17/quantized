// A recipe applied with a FIXED axis range keeps that range (the recipe's author chose it), but a range recorded for one
// dataset can sit almost wholly outside another's data (a reflectivity X of 0.005-0.03 on a scan that runs to 0.17). The
// figure then draws a fraction of the data with nothing saying so. This says so: a note for the apply status, never a
// change to the range. Pure.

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
 *  naming each axis whose fixed range hides most of the points. */
export function hiddenRangeNote(dataset: Dataset, view: Pick<PlotView, "xKey" | "yKeys" | "xLim" | "yLim">): string {
  const parts: string[] = [];
  if (view.xLim && outsideShare(column(dataset.data, view.xKey), view.xLim) > HIDDEN_SHARE) {
    parts.push(`its fixed X range ${view.xLim[0] ?? "auto"} to ${view.xLim[1] ?? "auto"} hides most of this data`);
  }
  if (view.yLim && view.yKeys && view.yKeys.length > 0) {
    const ys = view.yKeys.flatMap((ch) => [...column(dataset.data, ch)]);
    if (outsideShare(ys, view.yLim) > HIDDEN_SHARE) parts.push(`its fixed Y range ${view.yLim[0] ?? "auto"} to ${view.yLim[1] ?? "auto"} hides most of this data`);
  }
  return parts.join("; ");
}
