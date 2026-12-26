// The desktop shells' close guard (unsaved work, running jobs): the page decides, the shell
// enforces (src-tauri/src/close_guard.rs, quantized/desktop_close_guard.py;
// plans/TAURI_NATIVE_BRIDGE_PLAN.md). The page arms the guard and answers over
// `POST /api/desktop/window/*`, and the shell asks by dispatching the DOM
// event below. Lazy, installed by App.tsx only, so the splash, DiraCulator,
// Convert files and pop-outs never arm. Browser tabs: a no-op.

import { toast } from "../store/toasts";
import { useApp, type AppState } from "../store/useApp";
import { autosaveBusy } from "../useWorkspaceAutosave";
import { postJSON } from "./api/http";
import { jobsLine, runningJobs, stopJobs } from "./closeJobs";
import { hasDesktopShell } from "./desktopBridge";
import { workflowPrefsSlot } from "./workflowPrefs";

export const CLOSE_REQUESTED = "qz:close-requested";

// How long leaving may wait on storage before closing anyway.
const AUTOSAVE_WAIT_MS = 10_000;

type Reply = { ok: boolean; error?: string; supported?: boolean };

async function ok(reply: Promise<Reply>): Promise<void> {
  const r = await reply;
  // `supported: false`: this shell cannot hold a close back (an old
  // pywebview), so there is no guard to arm and nothing to report.
  if (!r.ok && r.supported !== false) throw new Error(r.error ?? "the desktop shell did not take the message");
}

const arm = (armed: boolean) => ok(postJSON<Reply>("/api/desktop/window/close_guard", { armed }));
const acknowledge = () => ok(postJSON<Reply>("/api/desktop/window/close_ack", {}));
const decide = (close: boolean) => ok(postJSON<Reply>("/api/desktop/window/close_decision", { close }));

const why = (e: unknown) => (e instanceof Error ? e.message : "request failed");
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Whether closing now should ask (owner decision 2026-12-23): a named project
 *  that is dirty; an unnamed workspace only if it changed since it was
 *  restored or opened. Preferences ▸ "Warn before closing with unsaved
 *  changes" turns the question off, as it does the browser's warning. */
export function needsCloseQuestion(s: AppState = useApp.getState()): boolean {
  if (!workflowPrefsSlot.load().confirmUnsavedClose) return false;
  if (s.currentProject || s.browserFileName) return s.projectDirty;
  return s.datasets.length > 0 && s.projectDirty && s.dirtyRevision !== s.restoredRevision;
}

/** What closing a browser tab does, then let the shell close. The `pagehide`
 *  event is that tab close: it writes any pending autosave (and keeps it, so
 *  unsaved edits can be recovered), marks the session cleanly ended and sends
 *  pending preferences.
 *
 *  The project lock is NOT released here: the server releases every lock it
 *  holds when the shell stops it. A page too busy to answer can reach this
 *  after the user chose "Keep open", when the shell ignores the decision, and
 *  the project must then still be writable. */
async function leave(): Promise<void> {
  // Ends what the question said closing stops; the shell kills the server.
  await stopJobs();
  window.dispatchEvent(new Event("pagehide"));
  for (let waited = 0; autosaveBusy() && waited < AUTOSAVE_WAIT_MS; waited += 50) await pause(50);
  await decide(true).catch((e: unknown) => toast(`Could not close the window: ${why(e)}`, "danger"));
}

const stay = () => decide(false).catch((e: unknown) => toast(`Could not reach the desktop shell: ${why(e)}`, "danger"));

/** The normal Save (Save As for an unnamed workspace). True only when the
 *  workspace is now on disk; a refusal, failure or cancel has already said so. */
async function save(): Promise<boolean> {
  try {
    await useApp.getState().saveWorkspace();
  } catch (e) {
    toast(`Save failed: ${why(e)}`, "danger");
    return false;
  }
  const s = useApp.getState();
  return s.currentProject !== null && !s.projectDirty;
}

/** Arm the shell's guard and answer its questions; returns the disarm. */
export function installCloseGuard(): () => void {
  if (!hasDesktopShell()) return () => {};
  let busy = false;
  let refocus: (() => void) | null = null;
  // "Keep open" is on its way to the shell, which is armed again once it has it: a close asked for now is a NEW
  // question, owed its own answer as soon as this one is over (it used to be acknowledged and then dropped).
  let staying = false;
  let askedAgain = false;

  async function answer(): Promise<void> {
    const jobs = await runningJobs();
    const unsaved = needsCloseQuestion();
    if (!unsaved && !jobsLine(jobs)) return leave();
    const { openUnsavedCloseDialog } = await import("../components/overlays/UnsavedCloseDialog");
    const s = useApp.getState();
    const dialog = openUnsavedCloseDialog({ unsaved, name: s.currentProject?.name ?? s.browserFileName, jobs });
    refocus = dialog.focus;
    const choice = await dialog.choice;
    refocus = null;
    // Work that arrived behind a prompt with no save question was never asked about.
    if (choice === "discard" && !unsaved && needsCloseQuestion()) return answer();
    if (choice === "discard" || (choice === "save" && (await save()))) return leave();
    staying = true;
    await stay().finally(() => (staying = false));
  }

  function start(): void {
    busy = true;
    askedAgain = false;
    void answer()
      .catch(async (e: unknown) => {
        // E.g. the dialog's code would not load: stay open and say so.
        toast(`Could not ask about unsaved changes: ${why(e)}`, "danger");
        await stay();
      })
      .finally(() => {
        busy = false;
        if (askedAgain) start();
      });
  }

  const onRequest = () => {
    // Acknowledged first and every time, or the shell calls the page hung.
    void acknowledge().catch(() => undefined);
    if (!busy) return start();
    if (staying) askedAgain = true;
    else refocus?.();
  };

  window.addEventListener(CLOSE_REQUESTED, onRequest); // own-document: main-only (the shell dispatches the close request to the main window)
  const armed = arm(true).catch((e: unknown) =>
    toast(`The unsaved-changes prompt on close is off: ${why(e)}`, "danger"),
  );
  return () => {
    window.removeEventListener(CLOSE_REQUESTED, onRequest); // own-document: main-only (the shell dispatches the close request to the main window)
    void armed.then(() => arm(false)).catch(() => undefined);
  };
}
