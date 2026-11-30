// A plot window's own spatial page (an Origin graph window of several layers).
//
// The live arrangement is the store singleton `composition` (lib/composition.ts):
// ephemeral, and nulled by every focus switch. A page window therefore lost its
// panels the moment another window took focus and came back as the per-channel
// stack of its first sheet (pass 23, W1). The arrangement is the one part of a
// window's figure that no durable binding can rebuild, so it is remembered here,
// per window, at the one place focus changes hands (`store/windowFocus._focusHandoff`):
// the outgoing window's live page is kept, the incoming window's page is put back.
//
// Never saved: a reopened workspace has no pages, exactly as before (the Library
// re-applies the figure). Pure: no store import.

import type { Composition, SpatialComposition } from "./composition";
import { figureLayerFamily, type OriginFigureEntry } from "./originFigures";
import type { PlotWindow } from "./plotview";

export interface WindowArrangement {
  /** The sheet the window showed when the page was kept: a window rebound to another sheet no longer shows this page. */
  datasetId: string | null;
  composition: SpatialComposition;
  /** The Origin graph window (its first layer's figure id) the page was applied from; absent for a page made another way. */
  figureId?: string;
}

export type WindowArrangements = Readonly<Record<string, WindowArrangement>>;

/** The arrangement map after focus moves from `from` to `to`, and the `composition` the incoming window shows.
 *  Entries of windows that no longer exist are dropped. The outgoing window's entry is its LIVE page, or removed when
 *  it is no longer showing one; its `figureId` survives only while the live page is still the one that was applied. */
export function handoffArrangements(
  kept: WindowArrangements,
  windows: readonly PlotWindow[],
  from: { id: string | null; datasetId: string | null; composition: Composition | null },
  to: { id: string; datasetId: string | null },
): { windowArrangements: WindowArrangements; composition: SpatialComposition | null } {
  const next: Record<string, WindowArrangement> = {};
  for (const w of windows) {
    const was = kept[w.id];
    if (w.id !== from.id) {
      if (was) next[w.id] = was;
    } else if (from.composition?.kind === "spatial") {
      next[w.id] = {
        datasetId: from.datasetId,
        composition: from.composition,
        figureId: was?.composition === from.composition ? was.figureId : undefined,
      };
    }
  }
  const mine = next[to.id];
  // The same map object when nothing changed, so a focus switch with no page anywhere writes nothing new to the store.
  const keys = Object.keys(next);
  const same = keys.length === Object.keys(kept).length && keys.every((k) => next[k] === kept[k]);
  return { windowArrangements: same ? kept : next, composition: mine && mine.datasetId === to.datasetId ? mine.composition : null };
}

/** The window whose own page was applied from `figureId`, if one is open. A window rebound to another sheet since the page
 *  was kept (`datasetId` differs) no longer shows it. The focused window's entry is trusted only while its live page is still that page. */
export function windowShowingPage(
  arrangements: WindowArrangements,
  windows: readonly PlotWindow[],
  focusedId: string | null,
  live: Composition | null,
  figureId: string,
): PlotWindow | undefined {
  return windows.find((w) => {
    const a = arrangements[w.id];
    return w.kind === "plot" && a?.figureId === figureId && w.datasetId === a.datasetId && (w.id !== focusedId || a.composition === live);
  });
}

/** What a Library open of an Origin graph reads from the store, and the two window actions it may take. */
export interface PageOpenState {
  originFigures: OriginFigureEntry[];
  windowArrangements: WindowArrangements;
  plotWindows: readonly PlotWindow[];
  focusedWindowId: string | null;
  composition: Composition | null;
  focusWindow: (id: string) => void;
  restoreWindow: (id: string) => void;
}

/** Bring forward (restoring a minimized one) the OTHER window already showing graph `figureId`'s own page; true when it
 *  did. False when none is open, or when it is the focused window itself (the apply then refreshes it in place). */
export function focusOpenPage(s: PageOpenState, entryId: string): boolean {
  const entry = s.originFigures.find((figure) => figure.id === entryId);
  const family = entry ? figureLayerFamily(entry, s.originFigures) : [];
  const open = entry && windowShowingPage(s.windowArrangements, s.plotWindows, s.focusedWindowId, s.composition, family[0]?.id ?? entry.id);
  if (!open || open.id === s.focusedWindowId) return false;
  (open.winState === "minimized" ? s.restoreWindow : s.focusWindow)(open.id);
  return true;
}

/** The arrangements after window `srcId` is duplicated as `newId` (shown on `datasetId`): the copy shows the same page, so a
 *  duplicated page window is not the stack of its sheet. The source's page is its entry, or for the focused window its live
 *  page (`live`) while the entry is still that page. Nothing changes (the same map) when the source shows no page. */
export function duplicatedArrangements(
  kept: WindowArrangements,
  srcId: string,
  newId: string,
  datasetId: string | null,
  live: Composition | null,
  focusedId: string | null,
): WindowArrangements {
  const a = kept[srcId];
  return a && (srcId !== focusedId || a.composition === live) ? { ...kept, [newId]: { ...a, datasetId } } : kept;
}
