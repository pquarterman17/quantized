// The one "Save / Don't save / Cancel" question asked before the current project
// is closed or replaced (New, Open, Open recent, Close project, a dropped
// project). Lazy. What counts as an edit: store/autosaveTrigger.ts's header.
//
// Unsaved means: a project with a file name that was edited since it was saved
// or opened; or a project with no file name that holds anything at all (it
// exists nowhere but the recovery copy).
//
// The question comes BEFORE the file picker. Accepting it returns a ticket
// naming the state that was accepted; the replace itself re-checks the ticket
// and asks again if the project changed while the picker or the read was open.

import { askConfirm } from "../store/confirmDialog";
import { waitingSave } from "../store/saveOnce";
import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";
import { flushAutosaveNow } from "../useWorkspaceAutosave";
import { hasDesktopShell } from "./desktopBridge";
import { hasWorkspaceContent, skipLayoutNote } from "./openWorkspaceReplace";
import { plural } from "./plural";
import { workflowPrefsSlot } from "./workflowPrefs";

export interface Ticket {
  revision: number;
  doc: number;
}

export interface GuardOptions {
  /** An open: Preferences > "Confirm before replacing the project" can turn
   *  the question off. Close and New always ask. */
  opening?: boolean;
  /** "Open without window layout": the question says so. */
  skipsLayout?: boolean;
  /** A file picker follows: it needs a click the browser still counts. */
  picker?: boolean;
}

const ticket = (): Ticket => ({ revision: useApp.getState().dirtyRevision, doc: useApp.getState().docEpoch });
const named = (): boolean => useApp.getState().currentProject !== null || useApp.getState().browserFileName !== null;

export function hasUnsavedWork(): boolean {
  return named() ? useApp.getState().projectDirty : hasWorkspaceContent(useApp.getState);
}

/** The normal Save. True only when the work is now in a file; a refusal,
 *  failure or cancel has already said so. */
async function save(): Promise<boolean> {
  try {
    await useApp.getState().saveWorkspace();
  } catch (e) {
    toast(`Save failed: ${e instanceof Error ? e.message : "request failed"}`, "danger");
    return false;
  }
  return named() && !useApp.getState().projectDirty;
}

/** Null = stay (cancelled, or the save did not happen). */
export async function askToLoseWork(options: GuardOptions = {}, accepted?: Ticket): Promise<Ticket | null> {
  const now = ticket();
  if (accepted && accepted.revision === now.revision && accepted.doc === now.doc) return accepted;
  // A Save still waiting is unsaved work whatever the preference says.
  if (options.opening && !workflowPrefsSlot.load().confirmReplaceWorkspace && waitingSave(now.doc) === null) return now;
  if (!hasUnsavedWork()) return now;
  const s = useApp.getState();
  const name = s.currentProject?.name ?? s.browserFileName;
  const n = s.datasets.length;
  const what = n > 0 ? `${n} dataset${plural(n)}` : "folders, figures, notes or other saved items";
  const unsaved = name ? "There are changes that have not been saved to a file." : `This project (${what}) has not been saved to a file.`;
  const message = `${unsaved}${options.skipsLayout ? skipLayoutNote(s.layoutMode === "windows") : ""}`;
  // Lazy like lib/closeGuard.ts. A dialog that will not load rejects: nothing is replaced.
  const { openUnsavedCloseDialog } = await import("../components/overlays/UnsavedCloseDialog");
  const choice = await openUnsavedCloseDialog({ unsaved: true, name, jobs: [], message }).choice;
  if (choice === "cancel" || (choice === "save" && !(await save()))) return null;
  // A slow save outlives the click that answered; the picker needs a fresh one.
  if (choice === "save" && options.picker && !hasDesktopShell() && navigator.userActivation?.isActive === false) {
    if (!(await askConfirm("Project saved", "Continue to choose the project to open.", "Continue"))) return null;
  }
  return ticket();
}

/** Open: the question, then the picker with the accepted ticket. */
export async function askThenPick(options: GuardOptions, pick: (accepted: Ticket) => void): Promise<void> {
  const accepted = await askToLoseWork({ opening: true, picker: true, ...options });
  if (accepted) pick(accepted);
}

/** The commit point of every replace: ask again if need be, then put unsaved
 *  work into the recovery copies before it leaves the screen. */
export async function mayReplace(options: GuardOptions = {}, accepted?: Ticket): Promise<boolean> {
  if (!(await askToLoseWork(options, accepted))) return false;
  if (hasUnsavedWork()) await flushAutosaveNow();
  return true;
}
