// The unsaved-edits test of an editable figure and the busy wording: only the
// lazy window chrome and Library figure rows use them (bundle diet).

import type { PlotWindow } from "../lib/plotview";
import { liveWindowDocument } from "./liveWindowDocument";
import type { AppState } from "./useApp";

// Shared by both begin* refusals (a session already open) — one wording, one
// place to update, kept off the StatusBar-only rest of the file (toast(...) +
// status both carry it — the convention the rest of the app follows for
// refusals/failures the user might not be looking at the status bar for).
// Exported so a UI entry point (the Library row button) can pre-emptively
// disable itself with the SAME wording, instead of only discovering the
// refusal after a click.
export const SESSION_BUSY_MSG = "finish or cancel the current Publication Preview before opening another";

export function editableFigureDirty(state: AppState, window: PlotWindow): boolean {
  if (window.kind !== "plot" || !window.document) return false;
  // Cheap path first: this runs inside a per-window Zustand selector on EVERY
  // store notification (including pointermove-rate window drags), and the
  // common case — a window never saved as a figure — needs no document
  // rebuild or stringify to answer. The id never changes with the live
  // facade, so the lookup is equivalent to resolving the live document.
  const saved = state.editableFigures.find((document) => document.id === window.document?.id);
  if (!saved) return true;
  const current = liveWindowDocument(state, window);
  return current !== null && JSON.stringify(saved) !== JSON.stringify(current);
}
