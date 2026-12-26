// What the startup autosave restore does with what it found — a lazy chunk
// (bundle headroom), fetched alongside the restore's own read by
// ../autosaveStartupRestore.ts, which keeps only the attempt/retry loop
// eager. If this chunk will not load, that loop treats it like any restore
// whose code will not load: it retries, and the pin holds meanwhile.
//
// The rules (soak-fix reviews 2 to 4) are documented in that module's header.

// Slice 40: the restore reads the loaded layout right after loadWorkspace, so the bodies must be in first.
import "../store/moreActionsReady";
import { reportAutosaveHealth } from "../store/autosaveStatus";
import { useRecentProjects } from "../store/recentProjects";
import { useRecoveryChoice } from "../store/recoveryChoice";
import { notifyMigrationWarnings, toast } from "../store/toasts";
import { useApp } from "../store/useApp";
import { stageWorkspaceRestore } from "../store/windowHydration";
import { autosaveHealth, autosaveRestorePending, autosaveState, type loadAutosaveGeneration } from "./autosave";
import { autosaveRestoreSettled, holdSession } from "./autosavePins";
import { onLoadFailure, runLazy } from "./runLazy";
import { shouldOfferRecoveryChoice, type LastProjectRef } from "./recoveryChoice";
import { decideStartup } from "./startupDecision";
import { workflowPrefsSlot } from "./workflowPrefs";

type Picked = Awaited<ReturnType<typeof loadAutosaveGeneration>>;

const report = () => reportAutosaveHealth(autosaveHealth());
const why = (e: unknown) => (e instanceof Error ? e.message : "load failed");

function lastKnownProject(): LastProjectRef | null {
  const entry = useRecentProjects.getState().recentProjects[0];
  return entry ? { name: entry.name, path: entry.path, at: Date.parse(entry.at) } : null;
}

/** Hand a late, contended or carried-over restore to the lazy prompt. */
function offerLater(picked: NonNullable<Picked>, older?: NonNullable<Picked>): void {
  void import("./lateRestore").then(
    (m) => m.offerLateRestore(picked, older),
    (e: unknown) => {
      autosaveRestorePending(`Couldn't show the recovery prompt (${why(e)}) — reload to try again; your unsaved work is kept`);
      report();
    },
  );
}

/** Hold a session for the welcome screen's "Restore last session" card. */
function holdForWelcomeLazy(picked: NonNullable<Picked>, crashed: boolean, older?: NonNullable<Picked>): void {
  void import("./lateRestore").then(
    (m) => m.holdForWelcome(picked, crashed, older),
    (e: unknown) => {
      autosaveRestorePending(`Couldn't hold your unsaved work (${why(e)}) — reload to try again; it is kept`);
      report();
    },
  );
}

/** Apply what the startup restore found. `contended`: it landed late, or the
 *  user has since replaced the workspace, opened a project or imported data
 *  — then it is only offered. A recovery carried over from the previous page
 *  is offered too, beside this page's newest save (review F2). */
export function applyRestored(picked: Picked, contended: boolean, unclean: boolean, setStatus: (msg: string) => void): void {
  if (autosaveState.unreadable?.news) {
    const one = autosaveState.backend?.kind === "localstorage";
    toast(`Autosaved work could not be read (saved by a newer version, or damaged). ${one ? "This browser keeps only one autosave, so the next one replaces it." : "It is kept in this browser until you run 'Delete recovery copy'."}`, "danger");
  }
  const carried = picked?.carried;
  const onlyCarried = carried !== undefined && carried.at === picked?.at;
  // A carried-over recovery is never applied silently (it asks); on the welcome
  // screen it is held like any other autosave, so only "reopen" treats it as contended.
  const reopen = workflowPrefsSlot.load().onStartup === "reopen";
  const older = onlyCarried ? undefined : carried;
  const applied = restorePicked(picked, older, contended || (onlyCarried && reopen), unclean, setStatus);
  // One question at a time, so an answer settles the session it was asked
  // about: behind a prompt, the older carried one waits its turn (it stays in
  // the marker either way).
  if (older && applied) {
    holdSession("Unsaved work from last time is waiting: choose Append, Replace or Discard", older.at + 1);
    report();
    offerLater(older);
  }
}

/** Returns true when nothing is left to ask about `picked`. */
function restorePicked(picked: Picked, older: Picked | undefined, contended: boolean, unclean: boolean, setStatus: (msg: string) => void): boolean {
  const lastProject = lastKnownProject();
  const action = decideStartup({
    mode: workflowPrefsSlot.load().onStartup,
    hasAutosave: !!picked?.workspace.datasets.length,
    crashed: unclean,
    contended,
    newerThanLastProject: picked ? shouldOfferRecoveryChoice(picked.at, lastProject) : false,
  });
  if (action === "nothing" || !picked) return (autosaveRestoreSettled(), report(), true);
  if (action === "late-prompt") return (offerLater(picked, older ?? undefined), false);
  if (action === "welcome-offer") return (holdForWelcomeLazy(picked, unclean, older ?? undefined), false);
  const { workspace: restored, at: autosaveAt } = picked;
  const n = restored.datasets.length;
  const what = `${n} dataset${n === 1 ? "" : "s"}`;
  // P1.2 box 5: only when there IS a named last project AND the candidate is
  // actually newer does silent auto-restore stop being safe — see
  // lib/recoveryChoice.ts's header. Its Recover choice settles the pin
  // (lib/applyRecoveryChoice.ts); Cancel and Keep leave it.
  if (action === "recovery-dialog") {
    // Pinned and marked while the question is open, so no answer but Recover lets it rotate out.
    holdSession("Unsaved work from last time is waiting: choose what to recover", autosaveAt + 1);
    report();
    useRecoveryChoice.getState().offerRecovery({ workspace: restored, autosaveAt, datasetCount: n, lastProject: lastProject as LastProjectRef });
    return false;
  }
  useApp.getState().loadWorkspace(restored);
  stageWorkspaceRestore(useApp.getState().plotWindows, useApp.getState().focusedWindowId);
  autosaveRestoreSettled();
  report();
  // A crash never gets here (decideStartup always offers it on the welcome
  // screen), so this is the ordinary "Reopen last session" restore.
  // BUG-010: this setStatus overwrites loadWorkspace's own migrationNotice
  // status-line fold: the toast below is the only channel that survives it.
  setStatus(`restored ${what} from autosave`);
  // Never a silent restore.
  const doc = useApp.getState().docEpoch;
  void runLazy("Loading restore notice…", () => import("../components/overlays/RestoreBanner")).then((m) => m.showRestoreBanner(what, autosaveAt, () => useApp.getState().docEpoch !== doc), onLoadFailure);
  notifyMigrationWarnings(restored.migrationWarnings);
  return true;
}
