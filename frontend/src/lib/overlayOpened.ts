// "Overlay in one plot" opens each source the way it opens ALONE: the same channels and the same Y scale.
// A polarised reflectometry file opens with its ++ and -- curves on log Y; the overlay used to draw only the
// first channel of each file, on a linear Y (the critical edge was the only thing left visible).
// Loaded with lib/plotSelectedTogetherRun.ts (lazy); nothing here is eager.

import { datasetViewDefaults } from "../store/windowDefaults";
import { curvesForDatasets } from "./linkedCurves";
import { curveX } from "./perSeriesX";
import { effectiveChannels } from "./plotdata";
import { primaryChannel } from "./plotdataExtras";
import type { Dataset, LinkedCurve } from "./types";

/** The channels `ds` draws on its left axis when opened alone (its first plot's pick, else the parser's value
 *  channels, never its error columns), and how many more it puts on a right axis (not carried to the overlay). */
export function openedChannels(ds: Dataset): { left: number[]; right: number } {
  // Only a file whose parser names its value channels (`default_value_channels`: the ++ and -- of a polarised
  // measurement, the states of a multi-state file) is spread over several curves; any other sheet stays one curve,
  // as an overlay of plain sheets always was.
  const named = ds.data.metadata?.default_value_channels;
  if (!Array.isArray(named) || named.length < 2) return { left: [], right: 0 };
  const v = datasetViewDefaults(ds);
  const hidden = new Set(v.hiddenChannels ?? []);
  const y2 = new Set(v.y2Keys ?? []);
  const all = effectiveChannels(ds.data, v.yKeys ?? null, v.xKey ?? null, ds.channelRoles, null).filter((c) => !hidden.has(c));
  return { left: all.filter((c) => !y2.has(c)), right: all.filter((c) => y2.has(c)).length };
}

/** What tells the channel labels apart: "counts per incident count ++" / "... --" read "++" / "--" in a legend
 *  (the shared words are the same on every curve and make the entry too long to fit). Unchanged when nothing is shared. */
export function distinctTails(labels: readonly string[]): string[] {
  const first = labels[0] ?? "";
  let n = 0;
  while (n < first.length && labels.every((l) => l[n] === first[n])) n++;
  const cut = first.slice(0, n).search(/\S*$/); // back to the start of the word the labels first differ in
  const tails = labels.map((l) => l.slice(cut).trim());
  return cut > 0 && tails.every((t) => t !== "") && new Set(tails).size === tails.length ? tails : [...labels];
}

export interface OverlayPlan {
  curves: LinkedCurve[];
  /** "log" only when EVERY source opens on log Y alone; null leaves the default (linear). */
  yScale: "log" | null;
  /** Sources whose own plot disagrees with the others on the Y scale (empty when they agree). */
  scaleSplit: string[];
  /** Right-axis channels of the sources that the overlay does not draw. */
  leftOut: number;
}

/** The curves of the overlay of `sources`: one per source as before, or every left-axis channel of a source that
 *  opens with several (a polarised reflectometry file: ++ and --); and the Y scale the sources agree on. */
export function planOverlay(sources: readonly Dataset[]): OverlayPlan {
  const base = curvesForDatasets(sources, (ds) => primaryChannel(ds.data));
  let leftOut = 0;
  const curves = sources.flatMap((ds): LinkedCurve[] => {
    const mine = base.filter((c) => c.datasetId === ds.id);
    // Only a source with no layout of its own (no designated X / Y) is a single "name" curve.
    if (mine.length !== 1 || mine[0]!.labelFrom !== "name") return mine;
    const { left, right } = openedChannels(ds);
    leftOut += right;
    if (left.length < 2) return mine;
    const own = curveX(ds, null);
    const names = distinctTails(left.map((c) => ds.data.labels[c] ?? ""));
    return left.map((c, i) => ({ datasetId: ds.id, xKey: own[c] ?? null, yKey: c, label: `${ds.name}: ${names[i]}`, labelFrom: "nameCol" as const }));
  });
  const logs = sources.map((ds) => datasetViewDefaults(ds).yScale === "log");
  const scaleSplit = logs.some(Boolean) && !logs.every(Boolean) ? sources.filter((_, i) => !logs[i]).map((d) => d.name) : [];
  return { curves, yScale: logs.length > 0 && logs.every(Boolean) ? "log" : null, scaleSplit, leftOut };
}
