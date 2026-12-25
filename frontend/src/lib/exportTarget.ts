// The figure the quick Export dialog will write (audit A2/D2; gap audit 1.1).
// Publication Preview names its target ("Export figure — circle.csv"); the quick
// dialog used to name none, so with a Library row selected and another plot
// focused the user could not tell which would be written. Selecting a Library
// item never retargets (only opening it does), so the target is the ACTIVE
// dataset -- the same one `exportActive` and the Preview's draft resolve --
// captured when the dialog opens and re-checked when it closes.
//
// A dataset id is not enough: two figure windows ("Raw", "Fit") can show one
// dataset with different limits, traces and styles, and the spec is built from
// the FOCUSED window's live view. So the target also pins that window, names it
// (title and file name), and keeps a revision of its figure document taken at
// open; a close, a focus move or an edit while the dialog is open is refused
// with the reason, and the user may reopen export for the figure now in front.

import type { StoreGet } from "./exportActive";
import { stemFromName } from "./exportActive";
import { displayedWindowTitle } from "./plotview";
import { liveWindowDocument } from "../store/liveWindowDocument";
import { askConfirm } from "../store/confirmDialog";
import { toast } from "../store/toasts";

export interface ExportTarget {
  /** The source dataset. */
  id: string;
  /** Dialog title, e.g. "Export figure — Raw (circle.csv)". */
  title: string;
  /** The figure window the live view belongs to; null in a store with no windows. */
  windowId: string | null;
  /** The figure's own name (blank-title windows resolve to the dataset's). */
  figureName: string;
  /** File-name stem: the figure's name, not the dataset's. */
  stem: string;
  /** The figure document as it was when the dialog opened. */
  revision: string | null;
}

const UNSAFE_NAME = /[\\/:*?"<>|\u0000-\u001f]/g;

function target(s: StoreGet, windowId: string | null): { name: string; revision: string | null } | null {
  const st = s();
  const w = windowId ? st.plotWindows.find((x) => x.id === windowId && x.kind === "plot") : undefined;
  // A window not showing the active dataset (a blank main window) names nothing: the dataset is the target.
  if (!w || w.datasetId !== st.activeId) return null;
  return { name: displayedWindowTitle(w, st.datasets), revision: JSON.stringify(liveWindowDocument(st, w)) };
}

/** The focused figure window over the active dataset as the export target, or null when none. */
export function exportTarget(s: StoreGet): ExportTarget | null {
  const st = s();
  const d = st.datasets.find((x) => x.id === st.activeId);
  if (!d) return null;
  const win = target(s, st.focusedWindowId);
  if (!win) return { id: d.id, title: `Export figure — ${d.name}`, windowId: null, figureName: d.name, stem: stemFromName(d.name), revision: null };
  const name = win.name.trim() || d.name;
  return {
    id: d.id,
    title: name === d.name ? `Export figure — ${name}` : `Export figure — ${name} (${d.name})`,
    windowId: st.focusedWindowId,
    figureName: name,
    stem: stemFromName(name).replace(UNSAFE_NAME, "_").trim() || stemFromName(d.name),
    revision: win.revision,
  };
}

/** Why the figure the dialog named is no longer the one to write, or null while it still is. */
export function exportTargetChange(s: StoreGet, t: ExportTarget): string | null {
  if (t.windowId === null) return null;
  const st = s();
  if (!st.plotWindows.some((w) => w.id === t.windowId)) return `The figure “${t.figureName}” was closed while the dialog was open.`;
  if (st.focusedWindowId !== t.windowId) {
    const now = exportTarget(s);
    return `The figure in front changed from “${t.figureName}” to “${now?.figureName ?? "another window"}” while the dialog was open.`;
  }
  return target(s, t.windowId)?.revision === t.revision ? null : `The figure “${t.figureName}” was edited while the dialog was open.`;
}

/** False (with a status + toast) when the active plot changed while the
 *  dialog was open: the file must be the figure the dialog named. A closed,
 *  refocused or edited FIGURE of the same dataset asks whether to reopen
 *  export for the current one (`reopen`); nothing is written either way. */
export async function targetStillActive(s: StoreGet, t: ExportTarget, reopen?: () => Promise<void>): Promise<boolean> {
  if (s().activeId !== t.id) {
    const msg = "Export cancelled: the active graph changed while the dialog was open.";
    s().setStatus(msg);
    toast(msg, "info");
    return false;
  }
  const why = exportTargetChange(s, t);
  if (why === null) return true;
  s().setStatus(`Export cancelled: ${why}`);
  const now = reopen ? exportTarget(s) : null;
  if (now && (await askConfirm("Nothing was exported", `${why} Export “${now.figureName}” instead?`, "Reopen export"))) await reopen?.();
  return false;
}
