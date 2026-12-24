// Shared "replace the whole workspace" helpers for the two open commands
// (commands/fileCommands.ts's "open-workspace" / "open-workspace-safe") —
// split out under that module's own size ratchet (RSM_CUTS_PLAN #20's
// general 500-line ceiling), the same way lib/exportFigureCommand.ts
// already carries a command's body out of the curated command list.

// Slice 40: loadWorkspace's docEpoch and view are read on the next line, so the bodies must be in first.
import "../store/moreActionsReady";
import { commitOpened } from "./browserFileHandle";
import { hasDesktopShell } from "./desktopBridge";
import { canRelease, classifyLock } from "../lib/lockState";
import { rejectIfImportRunning } from "./importRunningGuard";
import { plural } from "./plural";
import { workflowPrefsSlot } from "./workflowPrefs";
import { stageWorkspaceRestore } from "../store/windowHydration";
import { useProjectLock } from "../store/projectLock";
import { beginProjectLockOperation, DETACHED_LOCK, isCurrentProjectLockOperation } from "../store/projectLockEpoch";
import { closeProjectLock, noteProjectLockRelease, pendingProjectLockRelease, reserveProjectLock } from "../store/projectLockLifecycle";
import { followProjectHistory } from "../store/projectFollowsHistory";
import { readOnlyOpenReason } from "../store/projectLockPaths";
import type { ProjectIdentity } from "../store/project";
import { useRecentProjects } from "../store/recentProjects";
import { closeRelinkPanel } from "../store/relinkPanel";
import { notifyMigrationWarnings, toast } from "../store/toasts";
import { useApp } from "../store/useApp";
import { useWorkingPaths } from "../store/workingPaths";
import type { StoreGet } from "./exportActive";
import { parentDirectory } from "./importEntry";
import type { LoadedWorkspace } from "./workspace";

/** Snapshot of the lock this instance held BEFORE a project switch —
 *  captured by `reserveLockForSwitch` synchronously, before that function
 *  overwrites `useProjectLock`'s live `path`/`record`, so the async release
 *  step in `registerWithLockStateMachine` still knows what (if anything) to
 *  release even though the live store no longer reflects it. */
interface PriorLock {
  state: ReturnType<typeof useProjectLock.getState>;
  op: number;
}

/** P3 (adversarial review, 2026-08-19) — the SYNCHRONOUS half of PR I2's
 *  registration, called BEFORE `setCurrentProject` (never after): reserves
 *  `useProjectLock.path` at the NEW project's path immediately, with a
 *  conservative read-only PLACEHOLDER status, so there is NO window where
 *  `useApp.currentProject.path` already names the new project while
 *  `useProjectLock.path` still names the old one (or nothing). That window
 *  used to exist because the old code pointed the lock machine at the new
 *  path only inside an async IIFE, entirely AFTER `setCurrentProject` had
 *  already run — any save gate comparing `lock.path === project.path`
 *  during that gap saw a manufactured mismatch and skipped its own check
 *  entirely, writing completely ungated. The placeholder status
 *  (`"held-by-other-live"`, reused rather than adding a fifth `LockStatus`
 *  just for this — it already means exactly "read-only, not yet writable"
 *  everywhere `canWriteNow`/`isReadOnly` read it) is overwritten with the
 *  REAL status the moment `openProject`'s async read resolves, in
 *  `registerWithLockStateMachine` below; the only user-visible cost is a
 *  possible spurious one-tick "read-only" refusal from a save that lands in
 *  the now-milliseconds-wide gap, never a silent ungated write.
 *
 *  Returns the PRIOR lock (captured before being overwritten) for the async
 *  continuation to release, or `null` when there is nothing to reserve
 *  (`native` absent) or nothing to change (already tracking this exact
 *  path — a same-path reopen needs neither a placeholder nor a release). */
function reserveLockForSwitch(native: ProjectIdentity | undefined): PriorLock | null {
  if (!native) return null;
  const prev = useProjectLock.getState();
  const prior: PriorLock = { state: prev, op: 0 };
  if (prev.path === native.path) return prior; // same project — nothing to reserve or release
  prior.op = reserveProjectLock(native.path);
  return prior;
}

/** Undo a synchronous reservation if workspace hydration rejects. */
function rollbackLockReservation(prior: PriorLock | null): void {
  if (!prior?.op || !isCurrentProjectLockOperation(prior.op)) return;
  beginProjectLockOperation();
  // The whole captured state: the reservation ran synchronously just before
  // the throw, so only the fields it changed can differ from the snapshot.
  useProjectLock.setState(prior.state);
}

/** PR I2 (L0.47): the ASYNC half — releases the prior project's lock (if
 *  this instance genuinely held one, and it differs from the new path —
 *  see `reserveLockForSwitch`'s doc for why switching projects must never
 *  strand the old lock), then resolves the placeholder `reserveLockForSwitch`
 *  set into the REAL status via `openProject`. Fire-and-forget relative to
 *  the synchronous replace (this function's own callers already gate the
 *  replace itself behind a confirm dialog; re-litigating "should this open
 *  happen" against an async lock check would mean either blocking the whole
 *  open on it, or building a second confirm surface — both deferred, see
 *  store/projectLock.ts's header for the full booked scope). A toast
 *  explains a read-only result with the two named next steps (Take Over
 *  Editing / Open as Copy — commands/projectLockCommands.ts). `openProject`
 *  itself never throws (see that module's own doc), so no `.catch` is
 *  needed here; releasing goes straight through `prior.provider.release`
 *  (not the `releaseLock` action, which reads LIVE store state that
 *  `reserveLockForSwitch` has already overwritten by the time this runs). */
function registerWithLockStateMachine(native: ProjectIdentity | undefined, prior: PriorLock | null): void {
  if (!native || !prior) return;
  const prev = prior.state;
  // Registered SYNCHRONOUSLY, so an undo / quick re-open of the project just left
  // waits for this release before re-acquiring it (store/projectLockLifecycle).
  const earlier = pendingProjectLockRelease();
  const released =
    prev.path && prev.path !== native.path && canRelease(prev.record, prev.instanceId)
      ? prev.provider.release(prev.path, prev.record?.token ?? "").catch(() => false)
      : Promise.resolve();
  noteProjectLockRelease(Promise.all([earlier, released]));
  void (async () => {
    await Promise.all([earlier, released]); // incl. a still-pending release of the path being (re)opened
    // No shell, no extra turn of the event loop before the lock is taken.
    const access = hasDesktopShell() ? await (await import("./desktopLockBridge")).projectWriteAccess(native.path) : null;
    if (prior.op && !isCurrentProjectLockOperation(prior.op)) return;
    if (access && !access.writable) {
      // Opened, not saved here: nothing to lock. Name another window only when its lock is live.
      // A stale one is left out: the Save dialog's own acquire takes it over.
      const { holder } = access;
      const live = holder !== null && classifyLock({ ...holder, pid: String(holder.pid) }, useProjectLock.getState().instanceId, Date.now()) === "held-by-other-live";
      useProjectLock.setState({ ...DETACHED_LOCK, path: native.path, status: live ? "held-by-other-live" : "unlocked" });
      if (live) toast(`"${native.name}": ${readOnlyOpenReason("held-by-other-live")}`, "info");
      return;
    }
    const result = await useProjectLock.getState().openProject(native.path);
    if (!result.readOnly) return;
    toast(`"${native.name}": ${readOnlyOpenReason(result.status)}`, "info");
  })();
}

/** DEFECT A fix (2026-08-21, Sol audit item P1-6): record a Recent Projects
 *  entry ONLY once a native open is actually APPLIED to the session, never
 *  before. The native read itself (lib/openWorkspaceCommand.ts's
 *  `openWorkspaceCommand`) can succeed while the caller still declines to
 *  load it — "open-workspace"/"open-workspace-safe" gate the replace behind
 *  an async `askConfirm("Replace the current workspace?")` a user can
 *  Cancel — so pushing at the READ used to record files the user explicitly
 *  backed out of loading. `replaceWorkspace`/`replaceWorkspaceSafely` below
 *  are the single choke point every accepted replace passes through
 *  (fileCommands.ts's two open commands AND recentProjectsCommands.ts's
 *  "Open recent project…" reopen all call one of these two, never
 *  `loadWorkspace` directly), so pushing HERE — after `loadWorkspace` has
 *  actually run — is provably gated on acceptance without needing a second
 *  "did the confirm say yes" signal threaded through. `append-workspace`
 *  does not call either of these (appendWorkspace merges rather than
 *  replacing, and never gates on a confirm at all — see fileCommands.ts's
 *  own comment), so it pushes at ITS commit point instead
 *  (fileCommands.ts's append-workspace dispatch) — same rule, different
 *  chokepoint, because there IS no shared "apply" function to hang it on
 *  there. A browser-picker open (`native` undefined) still never records
 *  (unchanged from before — lib/recentProjects.ts's module doc).
 *
 *  P1.1: the SAME acceptance gate decides the working path — the folder a
 *  project was actually opened from floats to the top for the next
 *  Open/Save As/import dialog, but only once it is really loaded. Exported
 *  for append-workspace's own commit point (fileCommands.ts). */
export function recordNativeOpen(native: ProjectIdentity | undefined): void {
  if (!native) return;
  useRecentProjects.getState().pushRecentProject(native.name, native.path);
  const dir = parentDirectory(native.path);
  if (dir) useWorkingPaths.getState().use(dir);
}

/** `loadWorkspace` + the P3.4 slice 4 staging call that must immediately
 *  follow it (see `stageWorkspaceRestore`'s doc) — shared by open-workspace's
 *  two branches (empty library, and the confirmed-replace path) so the
 *  three-statement sequence isn't duplicated.
 *
 *  P1.2 box 1: `native` is the project identity to adopt — a real native
 *  open/reopen passes its `{name, path}`; a browser-picker open (no durable
 *  path) passes nothing, which CLEARS `currentProject` rather than leaving
 *  it pointing at whatever was open before. Either way the identity is set
 *  in the SAME call as the actual replace, never before it (a confirm
 *  dialog can still say no) — see store/project.ts's header on why that
 *  ordering matters. */
function replaceWorkspaceImpl(s: StoreGet, ws: LoadedWorkspace, native: ProjectIdentity | undefined, skipLayout: boolean): boolean {
  if (rejectIfImportRunning()) return false;
  followProjectHistory(); // BEFORE the entry is pushed: it records the project this open replaces
  // UX9-I: an open into an EMPTY session with nothing to undo records no step
  // -- its Undo could only empty the project just opened (the audit's "Undid
  // open workspace" blank screen). Opening a file is not an edit; the opened
  // project is the start of its history. Redo is cleared too: those entries
  // belong to a workspace that is gone. Over real content (or under older
  // steps) the entry stays, the safety net for an accidental replace, and its
  // Undo says so with a Redo toast (store/projectFollowsHistory).
  if (hasWorkspaceContent(s) || s().history.length > 0) s().recordHistory(skipLayout ? "open workspace without layout" : "open workspace");
  else if (s().future.length) useApp.setState({ future: [] });
  // C1 (review F4): an open relink panel refers to the OUTGOING project's
  // datasets, and the backend independently revokes its directory grants at
  // the native project-open moment (`_read_granted` -> `clear_dir_grants`)
  // — close the panel here so `newRootConsented` can't survive as a stale
  // "verified" label over a grant that no longer exists. This chokepoint
  // (see recordNativeOpen's doc) is what every accepted replace passes
  // through; closePanel is idempotent when the panel isn't open. Reached
  // through store/relinkPanel.ts so the relink store stays lazy (a no-op
  // until it loads: no panel can be open and no grant minted before then).
  closeRelinkPanel();
  const priorLock = reserveLockForSwitch(native);
  try {
    s().loadWorkspace(ws, skipLayout ? { skipLayout: true } : undefined);
  } catch (error) {
    rollbackLockReservation(priorLock);
    throw error;
  }
  if (!native) closeProjectLock();
  // BUG-010 (review): `loadWorkspace`'s own `migrationNotice` status-line
  // fold above is real here (nothing downstream in this function overwrites
  // `status`), but a status line is easy to miss on a big load — every
  // OTHER load path joins the toast channel too, so File ▸ Open does the
  // same instead of being the one loader that doesn't.
  notifyMigrationWarnings(ws.migrationWarnings);
  // P3: reserve the lock machine's `path` at the NEW identity BEFORE
  // `setCurrentProject` flips `useApp.currentProject` — see
  // `reserveLockForSwitch`'s doc for why the ordering itself is the fix.
  s().setCurrentProject(native ?? null);
  if (!native) commitOpened(ws.fileName); // browser Open: adopt the file's name, drop the old Save handle
  stageWorkspaceRestore(s().plotWindows, s().focusedWindowId);
  registerWithLockStateMachine(native, priorLock);
  recordNativeOpen(native); // DEFECT A — see recordNativeOpen's doc
  return true;
}

export function replaceWorkspace(s: StoreGet, ws: LoadedWorkspace, native?: ProjectIdentity): boolean {
  return replaceWorkspaceImpl(s, ws, native, false);
}

/** "Open Without Layout…" (PR E2's safe-open) — same replace as
 *  `replaceWorkspace` above, but `loadWorkspace`'s `skipLayout` option drops
 *  the incoming plotWindows/focusedWindowId/toolWindowLayout and lands on
 *  the single fresh window every layout-less doc already gets; everything
 *  else restores normally. */
export function replaceWorkspaceSafely(s: StoreGet, ws: LoadedWorkspace, native?: ProjectIdentity): boolean {
  return replaceWorkspaceImpl(s, ws, native, true);
}

/** Whether the CURRENT session holds anything a workspace replace would
 *  discard. Sol's PR #152 review (P1): gating the confirm on
 *  `datasets.length` alone let a dataset-free session with real content —
 *  folders, workbooks, frozen editable/publication figures, pages,
 *  reports, smart folders, saved graphs, macro steps, saved ROIs — get
 *  silently replaced. Enumerated from EVERY persisted, user-owned
 *  collection `loadWorkspace` (store/workspaceHydration.ts, P4.1's fourth
 *  domain) resets unconditionally on load (verified against its return
 *  object, not assumed). */
export function hasWorkspaceContent(s: StoreGet): boolean {
  const st = s();
  return (
    st.datasets.length > 0 ||
    st.folders.length > 0 ||
    st.workbooks.length > 0 ||
    st.originFigures.length > 0 ||
    st.editableFigures.length > 0 ||
    st.figureDocs.length > 0 ||
    st.pages.length > 0 ||
    st.reports.length > 0 ||
    st.analysisResults.length > 0 ||
    st.smartFolders.length > 0 ||
    st.savedPlotSpecs.length > 0 ||
    st.macroSteps.length > 0 ||
    st.savedRois.length > 0 ||
    // Sol follow-up (PR #152): techniqueViewMemory is serialized in the
    // .dwk, restored per project, and overwritten on load — customized
    // plotting behavior is user-owned project content, not disposable
    // preference state.
    Object.keys(st.techniqueViewMemory).length > 0
  );
}

/** Whether an open that replaces the workspace must ask first: there is
 *  something to lose AND the "Confirm before replacing the workspace" pref
 *  (owner decision 2026-11-25, ON by default; Preferences ▸ General) is on.
 *  The one gate for File ▸ Open, Open without layout, Recent projects and the
 *  crash-recovery Replace. */
export function needsReplaceConfirm(s: StoreGet): boolean {
  return workflowPrefsSlot.load().confirmReplaceWorkspace && hasWorkspaceContent(s);
}

/** Shared "you're about to replace N datasets" confirm body for both open
 *  commands; `extra` appends the safe-open's layout-skip notice. Stays
 *  dataset-oriented when there ARE datasets (the common case); a
 *  dataset-free-but-not-empty session (`hasWorkspaceContent` above is the
 *  only way `n === 0` still gets here) degrades to naming the OTHER
 *  content instead of claiming "0 datasets". */
export function replaceConfirmMessage(n: number, extra = ""): string {
  const subject =
    n > 0
      ? `the ${n} dataset${plural(n)} currently loaded, plus every folder, report and saved figure`
      : `the current session's folders, workbooks, and saved figures, reports, and pages`;
  return `Opening this file discards ${subject}.${extra} Save your work first if you need it.`;
}

/** The "Open without layout" confirm's extra sentence. Classic: everything opens in one default window.
 *  Windows mode: the saved arrangement is skipped, and the project opens with the remembered desk (the
 *  per-user template lays out a project that has no layout of its own, plan P6; UX pass 5 m3). */
export function skipLayoutNote(windowsMode: boolean): string {
  return windowsMode
    ? " The saved window layout will be skipped — it opens in one default window, arranged like your last desk when one is remembered."
    : " The saved window layout will be skipped — everything opens in one default window.";
}
