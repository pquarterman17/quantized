// The draw a category plot's inset paints for a window of categories: the plot's OWN draw cut to the
// contiguous run of whole categories the window covers (`lib/statInsetCategories`). The painter then lays
// the run out as a plot of its own: category k of the run sits where the export puts it once its axes are
// limited to the window, because both space the categories evenly. Everything index-aligned with the
// categories (box stats, points, colour levels, the axis slots, a bar's series rows) is cut together.

import { categoryRun, isCategoryMode } from "../../lib/statInsetCategories";
import type { AxisSlot } from "../../lib/groupAxis";
import type { StatDrawData } from "./statRender";

type Grouped = Extract<StatDrawData, { mode: "box" | "violin" }>;
const pick = <T>(a: readonly T[] | null | undefined, kept: readonly number[]): T[] | undefined => (a ? kept.map((i) => a[i]) : undefined);

/** The axis slot of each plotted group when `slots` places every group exactly once, else null (one slot per group). */
function groupSlots(slots: readonly AxisSlot[] | null | undefined, groups: number): number[] | null {
  if (!slots) return null;
  const at = new Array<number>(groups).fill(-1);
  for (const [j, s] of slots.entries()) {
    if (s.group === null) continue;
    if (s.group < 0 || s.group >= groups || at[s.group] !== -1) return null;
    at[s.group] = j;
  }
  return at.every((j) => j >= 0) ? at : null;
}

function sliceGrouped(d: Grouped, run: [number, number]): StatDrawData {
  const labels = d.mode === "box" ? d.boxes : d.violins;
  const at = groupSlots(d.slots, labels.length) ?? labels.map((_, i) => i);
  const kept = labels.flatMap((_, g) => (at[g] >= run[0] && at[g] < run[1] ? [g] : []));
  const axis = groupSlots(d.slots, labels.length) ? d.slots!.slice(run[0], run[1]).map((s) => (s.group === null ? s : { ...s, group: kept.indexOf(s.group) })) : null;
  const common = { slots: axis, points: pick(d.points, kept) ?? null, colorLevels: pick(d.colorLevels, kept) ?? null };
  if (d.mode === "box") return { ...d, ...common, boxes: pick(d.boxes, kept)! };
  return { ...d, ...common, violins: pick(d.violins, kept)!, boxes: pick(d.boxes, kept) ?? null };
}

/** `d` cut to the categories `x` covers (a plot that takes no category window, or a window over the whole run, comes back as it is). */
export function sliceCategories(d: StatDrawData, x: readonly number[], domainX: readonly number[]): StatDrawData {
  if (!isCategoryMode(d.mode)) return d;
  const run = categoryRun(x, domainX);
  if (!run || (run[0] === 0 && run[1] === Math.round(domainX[1] - domainX[0]))) return d;
  if (d.mode === "bar") {
    return { ...d, data: { ...d.data, groups: d.data.groups.slice(run[0], run[1]) }, colorLevels: pick(d.colorLevels, Array.from({ length: run[1] - run[0] }, (_, i) => run[0] + i)) ?? null, slots: null };
  }
  return d.mode === "box" || d.mode === "violin" ? sliceGrouped(d, run) : d;
}
