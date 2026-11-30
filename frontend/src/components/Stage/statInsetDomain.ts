// What a drawn Stat plot says about its inset: the plot's full ranges in the export axes'
// coordinates, whether it takes an inset, and the draw the inset itself paints (the SAME painter
// over a window, `StatDrawData.view`). The window math is `lib/statInset.ts`.

import { barDomain, boxValueDomain, comparisonExtent, drawMarks, violinValueDomain } from "./statDrawMarks";
import type { StatDrawData } from "./statRender";
import { histogramDomain } from "./statRenderHist";
import { sliceCategories } from "./statInsetSlice";
import { slotPlan } from "./statRenderSlots";
import type { InsetView } from "../../lib/plotview";
import { STAT_INSET_MODES, statInsetRefusal, statInsetWire, type StatInsetDomain, type StatInsetWire, type StatInsetFacts, type StatInsetMode } from "../../lib/statInset";

export function statInsetMode(d: StatDrawData | null): StatInsetMode | null {
  return d && (STAT_INSET_MODES as readonly string[]).includes(d.mode) ? (d.mode as StatInsetMode) : null;
}

/** The plot's full ranges: a box or violin plot's category k sits at x = k + 1 (n slots span
 *  [0.5, n + 0.5]), a bar plot's at x = k ([-0.5, n - 0.5]), a histogram's X is the data's. Y is the
 *  painter's own value domain (`boxValueDomain`, `violinValueDomain`, `barDomain`, `histogramDomain`),
 *  so the window and the plot share one frame. */
export function statInsetDomain(d: StatDrawData | null): StatInsetDomain | null {
  if (!d) return null;
  if (d.mode === "box") {
    const n = slotPlan(d.slots, d.boxes.map((b) => b.label)).slots.length;
    return n ? { x: [0.5, n + 0.5], y: boxValueDomain(d.boxes, drawMarks(d), comparisonExtent(d)) } : null;
  }
  if (d.mode === "violin") {
    const n = slotPlan(d.slots, d.violins.map((v) => v.label)).slots.length;
    return n ? { x: [0.5, n + 0.5], y: violinValueDomain(d) } : null;
  }
  if (d.mode === "bar") {
    const n = d.data.groups.length;
    return n ? { x: [-0.5, n - 0.5], y: barDomain(d) } : null;
  }
  if (d.mode === "histogram") return d.counts.length ? histogramDomain(d) : null;
  return null;
}

/** The refusal facts a draw states (a facet grid is the caller's: it has no one draw). */
export function statInsetFacts(d: StatDrawData | null, faceted: boolean): StatInsetFacts {
  const nest = !!d && "nestLabel" in d && !!d.nestLabel;
  return { faceted, nested: nest, broken: d?.mode === "histogram" && !!d.yBreaks?.length };
}

/** Why this plot draws no inset (null: it does) — the one call the stage's note and the export
 *  request make. */
export function statInsetRefusalOf(mode: string, d: StatDrawData | null, faceted: boolean): string | null {
  return statInsetRefusal(mode, statInsetFacts(d, faceted));
}

/** The draw the inset paints: the plot's own over `win`, without what a magnifier cannot carry
 *  (selection, significance marks, the per-group n captions). */
export function insetDraw(d: StatDrawData, win: { x: [number, number]; y: [number, number] }, domainX?: readonly number[]): StatDrawData {
  const view = { ...(d.mode === "histogram" ? { x: win.x } : {}), y: win.y };
  // A category plot's x window is a run of whole categories: the inset paints that run as its own plot.
  const cut = domainX ? sliceCategories(d, win.x, domainX) : d;
  if (cut.mode === "box" || cut.mode === "violin") return { ...cut, view, comparisons: null, selection: null, showN: false };
  if (cut.mode === "bar") return { ...cut, view, comparisons: null, selection: null, showN: false };
  return { ...cut, view } as StatDrawData;
}

/** `{ inset }` for an export request: the window the screen shows, when the inset is on and this plot
 *  takes one (the same predicate as the stage's note), else nothing. */
export function statInsetFragment(
  mode: string, d: StatDrawData | null, on: { saved: InsetView | null } | null | undefined, faceted: boolean,
): { inset?: StatInsetWire } {
  if (!on) return {};
  const wire = statInsetWire(mode, statInsetFacts(d, faceted), on.saved, statInsetDomain(d));
  return wire ? { inset: wire } : {};
}
