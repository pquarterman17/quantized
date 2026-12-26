// The desktop shells' close guard (unsaved work, running jobs): the page decides, the shell
// enforces (src-tauri/src/close_guard.rs, quantized/desktop_close_guard.py;
// plans/TAURI_NATIVE_BRIDGE_PLAN.md). The page arms the guard and answers over
// `POST /api/desktop/window/*`, and the shell asks by dispatching the DOM
// event below. Lazy, installed by App.tsx only, so the splash, DiraCulator,
// Convert files and pop-outs never arm. Browser tabs: a no-op.
//
// Requests are numbered (`detail.seq`, strictly increasing), and the shell
// honours a decision only if it names the newest request it sent. So: a newer
// request that arrives before the decision is on its way is covered by the
// question in hand, and the decision names it; one that arrives while the
// decision is being delivered is remembered and answered next, once. Whichever
// of the two the shell saw first, it is then holding the request the next
// decision names.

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

// How long "Don't save" still answers a further request about the same work
// once its decision has been delivered. Long enough for a request the shell
// sent before it had that decision to reach the page; after it, ask again.
const DISCARD_STANDS_MS = 5_000;

type Reply = { ok: boolean; error?: string; supported?: boolean };

async function ok(reply: Promise<Reply>): Promise<void> {
  const r = await reply;
  // `supported: false`: this shell cannot hold a close back (an old
  // pywebview), so there is no guard to arm and nothing to report.
  if (!r.ok && r.supported !== false) throw new Error(r.error ?? "the desktop shell did not take the message");
}

const arm = (armed: boolean) => ok(postJSON<Reply>("/api/desktop/window/close_guard", { armed }));
const acknowledge = () => ok(postJSON<Reply>("/api/desktop/window/close_ack", {}));
const decide = (close: boolean, seq: number) =>
  ok(postJSON<Reply>("/api/desktop/window/close_decision", { close, seq }));

/** The request's number; null when the event carries none (not the shell's). */
function seqOf(event: Event): number | null {
  const seq = (event as CustomEvent<{ seq?: unknown } | null>).detail?.seq;
  return typeof seq === "number" && Number.isSafeInteger(seq) && seq > 0 ? seq : null;
}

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
  let live = true;
  let newest = 0; // the newest request seen
  let current: number | null = null; // the request being answered; null: idle
  let delivering = false; // its decision is on the way: it covers no newer request
  let next: number | null = null; // a newer request, seen while delivering
  let refocus: (() => void) | null = null;
  // The work the user last said "Don't save" to. A later request about the
  // same work is not asked again: it is the close that answer already allowed
  // (the shell ignored that decision for a request the page had not seen yet).
  // `until`: null while that close is still on its way.
  let discarded: { revision: number; until: number | null } | null = null;

  const stands = () =>
    discarded !== null &&
    discarded.revision === useApp.getState().dirtyRevision &&
    (discarded.until === null || performance.now() < discarded.until);
  const asks = () => needsCloseQuestion() && !stands();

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
    // Work changed while leaving was never asked about: ask, do not close.
    if (asks()) return answer();
    delivering = true;
    await decide(true, current ?? newest).catch((e: unknown) =>
      toast(`Could not close the window: ${why(e)}`, "danger"),
    );
    if (discarded) discarded.until = performance.now() + DISCARD_STANDS_MS;
  }

  async function stay(): Promise<void> {
    discarded = null;
    delivering = true;
    await decide(false, current ?? newest).catch((e: unknown) =>
      toast(`Could not reach the desktop shell: ${why(e)}`, "danger"),
    );
  }

  async function answer(): Promise<void> {
    const jobs = await runningJobs();
    const unsaved = asks();
    if (!unsaved && !jobsLine(jobs)) return leave();
    const { openUnsavedCloseDialog } = await import("../components/overlays/UnsavedCloseDialog");
    const s = useApp.getState();
    const dialog = openUnsavedCloseDialog({ unsaved, name: s.currentProject?.name ?? s.browserFileName, jobs });
    refocus = dialog.focus;
    const choice = await dialog.choice;
    refocus = null;
    // Work that arrived behind a prompt with no save question was never asked about.
    if (choice === "discard" && !unsaved && asks()) return answer();
    // Only an answer to the save question: "Close anyway" about jobs says nothing of the work.
    if (choice === "discard" && unsaved) discarded = { revision: useApp.getState().dirtyRevision, until: null };
    if (choice === "discard" || (choice === "save" && (await save()))) return leave();
    await stay();
  }

  function start(seq: number): void {
    current = seq;
    delivering = false;
    void answer()
      .catch(async (e: unknown) => {
        // E.g. the dialog's code would not load: stay open and say so.
        toast(`Could not ask about unsaved changes: ${why(e)}`, "danger");
        await stay();
      })
      .finally(() => {
        const remembered = next;
        current = next = null;
        // Asked afresh: the shell holds it whether or not it took the decision.
        if (remembered !== null && live) start(remembered);
      });
  }

  const onRequest = (event: Event) => {
    const seq = seqOf(event);
    // Not acknowledged: the shell's own question then lets the user close.
    if (seq === null) return;
    // Acknowledged first and every time, or the shell calls the page hung.
    void acknowledge().catch(() => undefined);
    if (seq <= newest) return refocus?.();
    newest = seq;
    if (current === null) return start(seq);
    if (delivering) return void (next = seq);
    current = seq; // the question in hand answers this one too
    refocus?.();
  };

  window.addEventListener(CLOSE_REQUESTED, onRequest); // own-document: main-only (the shell dispatches the close request to the main window)
  const armed = arm(true).catch((e: unknown) =>
    toast(`The unsaved-changes prompt on close is off: ${why(e)}`, "danger"),
  );
  return () => {
    live = false;
    next = null;
    window.removeEventListener(CLOSE_REQUESTED, onRequest); // own-document: main-only (the shell dispatches the close request to the main window)
    void armed.then(() => arm(false)).catch(() => undefined);
  };
}
