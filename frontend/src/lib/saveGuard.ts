// The one "Save / Don't save / Cancel" question asked before the current project
// is closed or replaced (New, Open, Open recent, Close project, a dropped
// project). Lazy. What counts as an edit: store/autosaveTrigger.ts's header.
//
// Unsaved means: a project with a file name that was edited since it was saved
// or opened; or a project with no file name that holds anything at all (it
// exists nowhere but the recovery copy).
//
// Open… asks after the pick, and only for a project (a data file replaces
// nothing); the other paths ask before anything else. Accepting returns a ticket
// naming the state that was accepted; the replace itself re-checks the ticket
// and asks again if the project changed while the read was open.

import { waitingSave } from "../store/saveOnce";
import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";
import { flushAutosaveNow } from "../useWorkspaceAutosave";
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
  return ticket();
}

/** The commit point of every replace: ask again if need be, then put unsaved
 *  work into the recovery copies before it leaves the screen. */
export async function mayReplace(options: GuardOptions = {}, accepted?: Ticket): Promise<boolean> {
  if (!(await askToLoseWork(options, accepted))) return false;
  if (hasUnsavedWork()) await flushAutosaveNow();
  return true;
}
