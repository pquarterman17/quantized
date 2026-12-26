// Does the window ALREADY SHOW the Origin page an apply is about to draw? Applying a page replaces the page's own
// notes, shades and lines and keeps the user's, but only over that same page: a note, shade, line or reference line of
// the user's sits at coordinates of the data it was drawn on, so over another page or a plain plot it would be a
// label on the wrong data (pass 30 W3 review). Over anything else an apply starts from the page's own objects.
//
// Evidence, strongest first:
//  1. the page the window names (`PlotWindow.pageId`, the field a map window has had for the same purpose). An apply writes it, it is
//     saved in the `.dwk` and goes back with undo; it counts only while the window shows a sheet that page draws;
//  2. the page-owned objects on the stage: their ids carry the figure entry they came from (`figann-<id>-…`, `figshade-<id>-…`,
//     `figmark-<id>-…`, `figref-<id>-…`): a file saved before 1 existed, or a stage without a window;
//  3. what the last apply here recorded (session only; a stage without a window has nothing else);
//  4. the overlay sheet the apply built (`origin_overlay_source`, saved with the dataset).
// None of them, and the window shows a sheet the page draws: it cannot be told ("unknown": an older file, or a plain plot of that
// sheet). The caller then neither drops nor carries over what the user made: the page opens in its own window.
// A "same page" is the Origin graph window: any layer of it (the figure's layer family).

import type { Dataset } from "./types";

const PAGE_PREFIXES = ["figann-", "figshade-", "figmark-", "figref-"] as const;

/** An object an apply put on the stage, not the user. */
export const isPageObject = (o: { id: string }): boolean => PAGE_PREFIXES.some((p) => o.id.startsWith(p));

/** The last page each window applied: window id -> figure entry and the sheet it showed. Session only. */
const shown = new Map<string, { figureId: string; datasetId: string | null }>();

let justShown: string | undefined;

export function recordPageShown(windowId: string | null, figureId: string, datasetId: string | null): void {
  shown.set(windowId ?? "", { figureId, datasetId });
  justShown = windowId ?? "";
}

/** The undo position (the newest history entry's `seq`) each window's page had when its apply finished. A later Library open
 *  asks whether the user has edited since: any newer entry means yes (Ctrl+Z back to this position means no). Session only. */
const appliedAt = new Map<string, number>();

/** Called once an apply has run to its end: the window that apply drew a page in (if it drew one) is marked at `topSeq`. */
export function markPageApplied(topSeq: number | undefined): void {
  if (justShown !== undefined && topSeq !== undefined) appliedAt.set(justShown, topSeq);
  justShown = undefined;
}

/** True when `windowId` holds a page applied in this session and the undo stack has grown past that apply. */
export function pageEditedSinceApply(windowId: string, topSeq: number | undefined): boolean {
  const at = appliedAt.get(windowId);
  return at !== undefined && topSeq !== undefined && topSeq > at;
}

interface Stage {
  annotations: readonly { id: string }[];
  regionShades: readonly { id: string }[];
  shapes: readonly { id: string }[];
  refLines: readonly { id: string }[];
  activeId: string | null;
  datasets: readonly Pick<Dataset, "id" | "data">[];
  focusedWindowId: string | null;
  plotWindows: readonly { id: string; pageId?: string }[];
}

export type PageInWindow = "same" | "other" | "unknown";

/** Whether the window shows the page whose layers' figure ids are `family` and whose curves come from `sheets` (file header). */
export function pageInWindow(s: Stage, family: ReadonlySet<string>, sheets: ReadonlySet<string>): PageInWindow {
  const say = (mine: boolean): PageInWindow => (mine ? "same" : "other");
  const src = s.datasets.find((d) => d.id === s.activeId)?.data.metadata?.origin_overlay_source;
  const built = typeof src === "string" ? src : undefined; // the page whose apply built this sheet
  const drawn = built !== undefined ? family.has(built) : s.activeId !== null && sheets.has(s.activeId);
  if (!drawn) return "other";
  const named = s.plotWindows.find((w) => w.id === s.focusedWindowId)?.pageId;
  if (named !== undefined) return say(family.has(named));
  const ids = [...s.annotations, ...s.regionShades, ...s.shapes, ...s.refLines].filter(isPageObject).map((o) => o.id);
  if (ids.length) return say(ids.some((id) => PAGE_PREFIXES.some((p) => id.startsWith(p) && [...family].some((f) => id.startsWith(`${p}${f}-`)))));
  const rec = shown.get(s.focusedWindowId ?? "");
  if (rec && rec.datasetId === s.activeId) return say(family.has(rec.figureId));
  return built !== undefined ? "same" : "unknown";
}

/** Forget what every window last applied (a replaced workspace, and tests). */
export function forgetPagesShown(): void {
  shown.clear();
  appliedAt.clear();
  justShown = undefined;
}
