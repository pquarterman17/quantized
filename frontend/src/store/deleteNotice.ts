// "Deleted <thing> · Undo" after a one-click delete of a plot object. Call right
// after the action that recorded the history entry; the toast code (lib/undoToast)
// loads on demand so the slices that call this stay small. The plot-object
// actions announce only when their `announce` argument is set: a user's delete
// does, a program clearing decorations (applying a spec, unticking a label) not.

import type { HistoryEntry } from "./history";

export function announceDeleted(history: readonly HistoryEntry[], what: string): void {
  const top = history.at(-1);
  if (!top) return;
  const at = { seq: top.seq, label: top.label, depth: history.length };
  void import("../lib/undoToast").then((m) => m.toastWithUndo(`Deleted ${what}`, "ok", at, undefined, "deleted"), () => {});
}
