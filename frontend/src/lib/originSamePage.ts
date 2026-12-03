// Does the window ALREADY SHOW the Origin page an apply is about to draw? Applying a page replaces the page's own
// notes, shades and lines and keeps the user's, but only over that same page: a note, shade, line or reference line of
// the user's sits at coordinates of the data it was drawn on, so over another page or a plain plot it would be a
// label on the wrong data (pass 30 W3 review). Over anything else an apply starts from the page's own objects.
//
// Evidence, strongest first, none of it a new saved field:
//  1. the page-owned objects on the stage: their ids carry the figure entry they came from (`figann-<id>-…`,
//     `figshade-<id>-…`, `figmark-<id>-…`) and persist verbatim in a `.dwk`, so this survives save, reopen, undo and redo;
//  2. what the last apply in this window recorded (a page with no notes of its own has no ids to read), valid only
//     while the window still shows the sheet it recorded;
//  3. the overlay sheet the apply built (`origin_overlay_source`, saved with the dataset).
// None of the three: not the same page (fail closed: the user's objects are not carried onto it).
// A "same page" is the Origin graph window: any layer of it (the figure's layer family).

import type { Dataset } from "./types";

const PAGE_PREFIXES = ["figann-", "figshade-", "figmark-"] as const;

/** The last page each window applied: window id -> figure entry and the sheet it showed. Session only. */
const shown = new Map<string, { figureId: string; datasetId: string | null }>();

export function recordPageShown(windowId: string | null, figureId: string, datasetId: string | null): void {
  shown.set(windowId ?? "", { figureId, datasetId });
}

interface Stage {
  annotations: readonly { id: string }[];
  regionShades: readonly { id: string }[];
  shapes: readonly { id: string }[];
  activeId: string | null;
  datasets: readonly Pick<Dataset, "id" | "data">[];
  focusedWindowId: string | null;
}

/** True when the window shows the page whose layers' figure ids are `family`. */
export function windowShowsPage(s: Stage, family: ReadonlySet<string>): boolean {
  const mine = (id: string) => PAGE_PREFIXES.some((p) => id.startsWith(p) && [...family].some((f) => id.startsWith(`${p}${f}-`)));
  const ids = [...s.annotations, ...s.regionShades, ...s.shapes].map((o) => o.id);
  const pageIds = ids.filter((id) => PAGE_PREFIXES.some((p) => id.startsWith(p)));
  if (pageIds.length) return pageIds.some(mine);
  const rec = shown.get(s.focusedWindowId ?? "");
  if (rec && rec.datasetId === s.activeId && family.has(rec.figureId)) return true;
  const src = s.datasets.find((d) => d.id === s.activeId)?.data.metadata?.origin_overlay_source;
  return typeof src === "string" && family.has(src);
}

/** Forget what every window last applied (a replaced workspace, and tests). */
export function forgetPagesShown(): void {
  shown.clear();
}
