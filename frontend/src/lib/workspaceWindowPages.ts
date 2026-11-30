// The `.dwk` top-level `windowPages` key: which Origin graph each plot window's spatial page was applied from.
//
// A window's page (an Origin graph of several layers) is the runtime-only `windowArrangements` entry
// (lib/windowArrangement.ts) plus, for the focused window, the live `composition`. The arrangement itself is
// NOT saved: it is a pure function of the saved figure entries and the saved datasets, so a save writes only
// the REFERENCE (the figure id and the sheet the window showed) and the store rebuilds the page on open
// (store/windowPageRestore.ts). A window that cannot be rebuilt opens as before, on its per-channel stack.
//
// Forward compatibility (lib/workspaceForwardCompat.ts, `Workspace.windowPages`): SAFE-DROP. v0.46.0-rc2's
// parseWorkspace reads top-level keys one by one and has none called `windowPages`, so it drops the reference on
// open + save (measured, see the note there) and shows each such window as it did before the key existed. The window
// keeps its own saved view either way, so nothing is replayed more widely; only the page is lost, as it was.
//
// Pure: no store import.

import type { Composition } from "./composition";
import type { OriginFigureEntry } from "./originFigures";
import type { PlotWindow } from "./plotview";
import type { WindowArrangements } from "./windowArrangement";

/** One saved page reference. `datasetId` is the sheet the window showed when the page was kept: a window rebound to
 *  another sheet no longer shows it (the same test `windowShowingPage` makes). `figureId` is the graph window's
 *  first-layer figure entry, the id `applySpatialPanels` records. */
export interface WindowPageRef {
  figureId: string;
  datasetId: string;
}
export type WindowPageRefs = Record<string, WindowPageRef>;

/** The runtime state a save reads the references from (the store spread, `{ ...state, plotWindows: windowsForSave() }`). */
export interface WindowPagesSource {
  windowArrangements?: WindowArrangements;
  /** The focused window's live arrangement: its entry in `windowArrangements` is trusted only while it is still this page. */
  composition?: Composition | null;
  focusedWindowId?: string | null;
}

/** The references a save writes, or undefined when no window shows a page (the key is then left out, so a project that
 *  never made one serializes byte for byte as before). A background window's entry counts while the window still shows
 *  the sheet it was kept on; the focused window's only while its live page is that entry's page. Windows that no
 *  longer exist, and entries made another way (no `figureId`), write nothing. */
export function windowPagesForSave(ws: WindowPagesSource, windows: readonly PlotWindow[]): WindowPageRefs | undefined {
  const kept = ws.windowArrangements;
  if (!kept) return undefined;
  const out: WindowPageRefs = {};
  for (const w of windows) {
    const a = kept[w.id];
    if (w.kind !== "plot" || !a?.figureId || w.datasetId !== a.datasetId || a.datasetId === null) continue;
    if (w.id === ws.focusedWindowId && a.composition !== ws.composition) continue;
    out[w.id] = { figureId: a.figureId, datasetId: a.datasetId };
  }
  return Object.keys(out).length ? out : undefined;
}

/** The references a file's `windowPages` holds that still mean something: the window is a plot window of this file, it
 *  still shows the recorded sheet, and the figure entry exists. A figure that is gone is the one failure worth naming
 *  (its window opens on the stack, and the first migration warning reaches the status line); anything malformed or
 *  naming a window the file lacks is dropped quietly, never thrown. Undefined when nothing is left. */
export function parseWindowPages(
  raw: unknown,
  windows: readonly PlotWindow[],
  figures: readonly OriginFigureEntry[],
  warnings: string[],
): WindowPageRefs | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const out: WindowPageRefs = {};
  for (const [id, ref] of Object.entries(raw)) {
    const w = windows.find((x) => x.id === id && x.kind === "plot");
    const r = ref as Partial<WindowPageRef> | null;
    if (!w || typeof r?.figureId !== "string" || typeof r.datasetId !== "string" || w.datasetId !== r.datasetId) continue;
    if (!figures.some((f) => f.id === r.figureId)) {
      warnings.push(`graph "${w.title || id}" opened without its Origin page: the figure it was applied from is no longer in the project`);
      continue;
    }
    out[id] = { figureId: r.figureId, datasetId: r.datasetId };
  }
  return Object.keys(out).length ? out : undefined;
}
