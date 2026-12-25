// Save-workspace-to-file (.dwk export) — extracted from store/useApp.ts (MAIN_PLAN #16, Append
// workspace) under the store-size ratchet (architecture.test.ts's STORE_PINS): a few lines were
// needed for the new `appendWorkspace` action, and this already-cohesive #38 "save" chunk was the
// smallest self-contained piece available to offset them. Same get-only DI as windows.ts/history.ts's
// `SliceGet` — only a TYPE import crosses back into useApp.ts, so no runtime import cycle.
//
// A .dwk must be self-contained (#38): resolve every pending lazy book FIRST — an exported file
// never references a book by a path/token that may not exist on another machine or after a server
// restart.
//
// Bundle headroom slice 9: this module is fetched on the first Save (store/workspaceIOLazy.ts), the
// serializer on top of it (lib/workspaceCodecLazy.ts). `appendWorkspace`'s
// orchestration lives in store/workspaceHydration.ts; its pure merge engine
// is independently click-deferred from there.
//
// P1.1 C3: "Save workspace" now tries a NATIVE Save As first — a real dialog, a real path, a direct
// in-process write (desktopBridge.ts's `pickSaveDestination` + `saveProjectTo` — split from the
// original combined `saveProjectAs` under P2's adversarial-review fix, below, so a lock check can sit
// between the dialog and the write) — and falls back to the pre-existing `saveBlob` download exactly
// when there is no usable bridge OR the write itself failed after a real pick ("no usable bridge" is
// EVERY jsdom test environment and every browser tab). A `CANCELLED` result is a deliberate no-op:
// the user backed out of the native dialog, and falling back to a browser download they never asked
// for would be worse than doing nothing. Only a genuine native save (a real returned path) records a
// Recent Projects entry — see lib/recentProjects.ts's module doc for why a browser download, which
// has no path, never does.

import { CANCELLED, DIALOG_FAILED, hasDesktopShell, isNotOurs, isSaveFailed, isSaveRefused, LOCK_LOST, pickSaveDestination, saveErrorStatus, saveProjectTo, type PathCheck, type SaveProjectResult } from "../lib/desktopBridge";
import { baseName, parentDirectory } from "../lib/importEntry";
import { projectSaveName } from "../lib/projectSaveName";
import { canRelease, classifyLock } from "../lib/lockState";
import { CHECKING_DRIVE, sayWhileSlow } from "../lib/slowStatus";
import { noteStatusPath } from "../lib/statusLine";
import { workspaceCodecOrReport } from "../lib/workspaceCodecLazy";
import { useProjectLock } from "./projectLock";
import type { ProjectIdentity } from "./project";
import { dialogStartFolder } from "./dialogStartFolder";
import { acquireDestinationLock } from "./saveDestinationLock";
import { downloadCopyAfterDialogFailure } from "./saveDialogFailed";
import { checkProjectDrive, forgetLockOfGoneFolder, saveDialogFolder } from "./saveDriveCheck";
import { lookBeforeSave } from "./saveLookFirst";
import { askWhereMessage, destinationLockMessage, writeFailedMessage } from "./saveFailureText";
import { readOnlySaveReason, unboundLockRefusal } from "./saveLockGate";
import { saveOnce } from "./saveOnce";
import { prepareWorkspaceState } from "./workspacePrepare";
import { useRecentProjects } from "./recentProjects";
import { toast } from "./toasts";
import { useWorkingPaths } from "./workingPaths";
import type { AppState } from "./useApp";

type SliceGet = () => AppState;

/** Shared "saved project [to PATH] — N dataset(s)" status/toast text —
 *  used by every successful save branch below (native Save As, quick Save,
 *  and the browser-download fallback) so the phrasing can't drift between them. */
function savedMsg(n: number, path?: string, previous = false): string {
  return `saved ${previous ? "the previous project" : "project"}${path ? ` to ${path}` : ""} — ${n} dataset${n === 1 ? "" : "s"}`;
}

/** What a save wrote, taken with its content. `doc` (`docEpoch`) changes on every Open / restore /
 *  Remove all: a save that lands after one must not touch the current project or its dirty marker. */
interface Written {
  revision: number; // the change count the content holds: an edit after it is not in the file
  doc: number;
  count: number;
}
const written = (get: SliceGet, state: AppState): Written => ({ revision: get().dirtyRevision, doc: state.docEpoch, count: state.datasets.length });
const superseded = (get: SliceGet, w: Written): boolean => get().docEpoch !== w.doc;
const markClean = (get: SliceGet, w: Written): void => {
  if (!superseded(get, w)) get().markProjectClean(w.revision);
};
/** A save that did not happen: the status line (red) and a toast say the same.
 *  `path`: the file the message names, whole, for the line's tooltip. */
const fail = (get: SliceGet, msg: string, path?: string): void => {
  if (path) noteStatusPath(msg, path);
  get().setStatus(msg, "danger");
  toast(msg, "danger", { ttlMs: 10_000 }); // long enough to read the advice
};
/** The last file a save wrote, and what it held: a later save of that document that
 *  is cancelled must not read as if nothing had been written. */
let landed: { doc: number; revision: number; path: string } | null = null;
const sayOk = (get: SliceGet, w: Written, path?: string): void => {
  if (path) landed = { doc: w.doc, revision: w.revision, path };
  const msg = savedMsg(w.count, path, superseded(get, w));
  get().setStatus(msg);
  toast(msg, "ok", { replaces: "file-saved" }); // the download fallback's "Downloaded …" says the same thing
};

/** `prepareWorkspaceState` + serialize in one call, for the ONE caller that
 *  already knows its `projectDir` before anything else happens: quick Save
 *  (`runSaveWorkspace`, whose destination is the already-known current
 *  project). Save As (`runSaveWorkspaceToFile`) calls `prepareWorkspaceState`
 *  and `serializeWorkspace` separately instead — see that function's own
 *  comment for why. */
async function serializeCurrentWorkspace(
  get: SliceGet,
  projectDir?: string,
  onSnapshot?: (snapshot: Written) => void,
): Promise<string | null> {
  const state = await prepareWorkspaceState(get);
  if (state) onSnapshot?.(written(get, state));
  const codec = state && (await workspaceCodecOrReport("save", get().setStatus));
  return state && codec ? codec.serializeWorkspace(state, projectDir !== undefined ? { projectDir } : undefined) : null;
}

/** Why the dialog must be asked again, or null: the bridge refused this pick, or it is the data
 *  source of a dataset here (exact path; the bridge's own check is what enforces it). */
function badPick(get: SliceGet, destination: Awaited<ReturnType<typeof pickSaveDestination>>): string | null {
  if (isSaveRefused(destination)) return destination.again ? saveErrorStatus(destination.refused) : null;
  if (destination === null || destination === DIALOG_FAILED || destination === CANCELLED) return null;
  const source = get().datasets.find((d) => d.source?.path === destination);
  return source ? `save refused — "${baseName(destination)}" is the data source of "${source.name}". Choose another name.` : null;
}

/** `drive`: where the open project's drive stands, when the caller has just asked.
 *  `nameFirst` (a first Save with no picker): ask the name before the download. */
export async function runSaveWorkspaceToFile(get: SliceGet, drive?: PathCheck, at = get().dirtyRevision, nameFirst = false): Promise<void> {
  // A save that waited goes on only if the document it was pressed on is still open.
  const { docEpoch: pressedOn, currentProject: pressed } = get();
  const moved = (): boolean => get().docEpoch !== pressedOn;
  const cancel = (): void => sayCancelled(get, pressed, pressedOn, at);
  // P1.7 PR 3: gather state (resolve pending books, fold the live view) at
  // exactly the point the pre-existing flow always did — but hold off on the
  // actual `JSON.stringify` until AFTER the destination below is picked, so
  // `serializeWorkspace` can be told the right `projectDir` (a bundle source
  // is only writable as `kind: "bundle"` relative to WHERE this save is
  // actually landing, which isn't known yet at this line).
  const state = await prepareWorkspaceState(get);
  const snap = state && written(get, state);
  // The `.dwk` writer is a lazy chunk (lib/workspaceCodecLazy.ts): loaded before the dialog, so a
  // load failure is reported (status + toast) before the user picks anything.
  const codec = state && (await workspaceCodecOrReport("save", get().setStatus));
  if (state === null || snap === null || codec === null) return;

  // P1.1 C3 + P2 (adversarial review, 2026-08-19): the dialog pick and the
  // actual write are now two separate calls (desktopBridge.ts's
  // `pickSaveDestination` + `saveProjectTo`, replacing the combined
  // `saveProjectAs`) specifically so a lock check can sit BETWEEN them — "a
  // fresh native dialog is a deliberate destination pick" is not
  // automatically a SAFE one: nothing previously stopped a read-only
  // session from Save-As-ing back onto the very path another LIVE instance
  // holds the write lock for and silently overwriting it.
  //
  // P1.1: the dialog opens NEXT TO the open project when there is one (its
  // own folder, its own name pre-filled — so Enter re-saves in place, never
  // a same-named fork in whatever folder the last import came from), and
  // otherwise in the current working path, the same hint the import and
  // Open Project dialogs use. Not on a drive that does not answer: the dialog
  // would wait on it (store/saveDriveCheck.ts), so the drive is asked first.
  const project = get().currentProject;
  const checked = drive ?? (project && hasDesktopShell() ? await checkProjectDrive(project.path, get) : null);
  if (project && checked?.folderGone) forgetLockOfGoneFolder(project);
  const working = useWorkingPaths.getState().current;
  const folder = !project && hasDesktopShell() ? await dialogStartFolder(working) : saveDialogFolder(project, checked, working);
  if (moved()) return cancel(); // before the dialog: it would offer the other project's name
  // A pick that must not be written (a file imported from, not a project name) says why and asks again.
  let destination;
  for (;;) {
    destination = await pickSaveDestination(projectSaveName(get()) ?? "project.dwk", folder); // UX9-I: the project's name, else the dataset's
    if (destination === CANCELLED) return; // the user backed out — do nothing, never fall back
    if (moved()) return cancel();
    const why = badPick(get, destination);
    if (why === null) break;
    fail(get, why);
  }
  if (destination === DIALOG_FAILED) {
    // The dialog never opened. A copy is kept, and nothing is called saved.
    downloadCopyAfterDialogFailure(codec.serializeWorkspace(state), projectSaveName(get()), get().setStatus);
    return;
  }
  if (typeof destination === "object" && destination !== null) {
    // The dialog itself refused the pick and said why (P1.2 box 4: the
    // destination is the open project's own declared raw source — see
    // desktop_bridge_dialogs.py's `save_file_dialog`). A refusal, not a
    // cancel: say so, and never fall back to a download either.
    const msg = saveErrorStatus(destination.refused);
    fail(get, msg);
    return;
  }
  // P1.7 PR 3: NOW `projectDir` is knowable — a real native destination
  // means datasets that were resolved from THIS SAME directory's bundle can
  // round-trip as `kind: "bundle"` (`serializeDatasetSource`'s identity
  // check decides per-dataset, not this call); no destination (no usable
  // bridge — every browser tab) means the browser-download fallback below,
  // unchanged, always absolute.
  const content = codec.serializeWorkspace(
    state,
    destination !== null ? { projectDir: parentDirectory(destination) || undefined } : undefined,
  );
  let native: SaveProjectResult | null = null;
  let cause: string | null = null; // why the write failed, when the bridge could say
  if (destination !== null) {
    // I2 (P0-3/P1-1): ACQUIRE the destination's lock first — see
    // `acquireDestinationLock`'s own doc. This replaces the old
    // "only check IF the lock happens to already be tracking this exact
    // path" gate with a real acquisition attempt against ANY destination,
    // whether or not this session ever opened it before.
    const lock = useProjectLock.getState();
    // This window's own lock is used as it is: the backend refuses to acquire a live one twice.
    const own = lock.path === destination && lock.status === "held-by-me" ? lock.record : null;
    const acquired = own
      ? { ok: true as const, record: own }
      : await sayWhileSlow(acquireDestinationLock(lock.provider, lock.instanceId, destination), CHECKING_DRIVE, get);
    if (!acquired.ok) {
      const msg = destinationLockMessage(destination, acquired.status, acquired.cannotCreate === true, acquired.unverifiable);
      fail(get, msg, destination);
      return; // a deliberate refusal, not a failure — no download fallback either
    }
    // The new lock goes back unawaited: a slow drive must not delay what is said. Not when the file is the one now open.
    const giveBack = (): void => void lock.provider.release(destination, acquired.record.token ?? "").catch(() => false);
    if (moved()) {
      if (!own && useProjectLock.getState().path !== destination) giveBack();
      return cancel();
    }
    const write = await saveProjectTo(destination, content, acquired.record.token);
    if (write !== null && write !== LOCK_LOST && !isSaveRefused(write) && !isSaveFailed(write)) {
      native = write;
      if (superseded(get, snap)) {
        // Another project was opened during the write: the locks are now ITS. Give back the
        // destination's, unless that is the very file now open, and move nothing else.
        if (useProjectLock.getState().path !== destination) giveBack();
        return sayOk(get, snap, write.path);
      }
      // Success: release the OLD lock — a DIFFERENT path this instance
      // actually held — now that the NEW path is the project's identity.
      // Never strand the prior lock; mirrors
      // lib/openWorkspaceReplace.ts's identical "switching releases the
      // old" rule for the ordinary open path.
      if (lock.path !== null && lock.path !== destination && canRelease(lock.record, lock.instanceId)) {
        // Not awaited (nor anywhere here): it can take most of a minute. The provider makes a re-take of this path wait.
        void lock.provider.release(lock.path, lock.record?.token ?? "").catch(() => false);
      }
      useProjectLock.setState({
        status: "held-by-me",
        record: acquired.record,
        path: destination,
        openedAsCopy: false,
        needsSaveDialog: false,
        // F2 (code review round 3): the THIRD fresh-acquisition site (with
        // openProject/takeOverEditing in store/projectLock.ts) that must
        // reset the streak — a carried-over count from the OLD project
        // must never demote this brand-new lock after one more blip.
        unverifiableHeartbeats: 0,
        instanceId: acquired.record.instanceId,
      });
    } else {
      // Write failed (or a razor-thin race lost the lock right after this
      // instance acquired it) — release the JUST-acquired new lock and
      // leave the OLD lock completely untouched: the user is still
      // working in the prior project, this Save As simply didn't happen.
      if (!own) giveBack();
      if (isSaveRefused(write)) {
        // The WRITE refused the destination (P1.2 box 4's payload-derived
        // check: a declared source under a spelling neither the pre-check
        // above nor the dialog's cached set matched). A refusal, not a
        // failure — say why, and never fall back to a download that would
        // announce success (self-review on #291).
        const msg = saveErrorStatus(write.refused);
        fail(get, msg);
        return;
      }
      if (isSaveFailed(write)) cause = write.failed;
    }
  }
  if (native !== null) {
    // P1.2 box 1: a native Save As always establishes (or renames) the
    // project's identity and clears the dirty marker — this IS the moment
    // the live workspace and disk agree.
    get().setCurrentProject({ name: baseName(native.path), path: native.path }, snap.revision);
    useRecentProjects.getState().pushRecentProject(baseName(native.path), native.path);
    const dir = parentDirectory(native.path); // P1.1: the folder saved into floats to the top
    if (dir) useWorkingPaths.getState().use(dir);
    sayOk(get, snap, native.path);
    return;
  }

  if (destination !== null) {
    // A file was picked and not written. Say so: a download elsewhere is not that file.
    const msg = writeFailedMessage(destination, cause, true);
    fail(get, msg, destination);
    return;
  }

  // No bridge: a browser tab (a desktop window whose dialog failed left above).
  // A browser download has no durable path, so `currentProject` is deliberately
  // left untouched (lib/recentProjects.ts's module doc has the identical rule
  // for Recent Projects entries — "no path, no identity").
  // Lane O: a Chromium save picker keeps its handle (Ctrl+S then saves in place);
  // otherwise the download, named after the opened/saved file.
  const browser = await import("./browserSave");
  const name = projectSaveName(get());
  if (await browser.browserSaveAs(content, name, browserReport(get, () => snap), snap.doc)) return;
  if (!(await browser.browserDownload(content, name, snap.doc, nameFirst))) return;
  markClean(get, snap); // the downloaded file IS this workspace
  sayOk(get, snap);
}

/** `snap` is read late: quick Save takes it only once it serializes, after the handle check. */
const browserReport = (get: SliceGet, snap: () => Written | undefined) => ({
  setStatus: (m: string) => get().setStatus(m),
  saved: (file: string) => {
    const w = snap();
    return savedMsg(w?.count ?? get().datasets.length, file, w !== undefined && superseded(get, w));
  },
  clean: () => {
    const w = snap();
    if (w) markClean(get, w);
  },
});

/** Save As instead of a quick save, saying `why` first (or that someone else changed the file). */
function askWhereToSave(get: SliceGet, at: number, name: string, reason: string | undefined, drive: PathCheck, why?: { msg: string; path: string }): Promise<void> {
  const msg = why?.msg ?? askWhereMessage(name, reason);
  if (msg !== null) {
    if (why) noteStatusPath(msg, why.path);
    get().setStatus(msg);
    toast(msg, "info", { ttlMs: 10_000 }); // read behind a native dialog
  }
  return runSaveWorkspaceToFile(get, drive, at);
}

/** "Save" (Ctrl+S) — P1.2 box 1: write straight to the CURRENT project's
 *  known path with no dialog, when one is known and a bridge can reach it.
 *  Falls back to the Save As flow (`runSaveWorkspaceToFile` — native dialog,
 *  or a browser download) whenever there is no known project path yet, or no
 *  bridge to write through: identical to the pre-P1.2 "Save workspace"
 *  command's only behavior, so a browser tab is unaffected by this slice.
 *
 *  A write failure here, as in Save As, is reported and left AS a failure: a
 *  download must never stand in for the file the user meant to update; the
 *  atomic temp-file-plus-`os.replace` write (desktop_bridge.py) already
 *  guarantees the previous good file on disk is untouched, so the only job
 *  left here is to say so plainly and leave the dirty marker set. */
export async function runSaveWorkspace(get: SliceGet): Promise<void> {
  if (!hasDesktopShell()) {
    // Browser tab: single-flight, overwrite the Save As file in place when it is still
    // ours (store/browserSave.ts fails closed and re-prompts); no handle yet = Save As.
    const browser = await import("./browserSave");
    let saved: Written | undefined;
    return browser.quickSave(
      () => serializeCurrentWorkspace(get, undefined, (w) => (saved = w)),
      () => runSaveWorkspaceToFile(get, undefined, undefined, get().browserFileName === null),
      browserReport(get, () => saved),
    );
  }
  const { docEpoch: doc, currentProject: pressed, dirtyRevision: at } = get();
  const run = async (): Promise<void> => {
    if (get().docEpoch !== doc) return sayCancelled(get, pressed, doc, at); // it waited for a save
    const now = get().currentProject; // that save may have named it
    return now === null ? runSaveWorkspaceToFile(get, undefined, at) : quickSaveTo(get, now, at);
  };
  const name = pressed?.name ?? "this project";
  return saveOnce(`${doc} ${pressed?.path ?? ""}`, () => get().dirtyRevision, run, { docEpoch: doc, name });
}

/** The document or its file changed (an Open, Remove all, a restore, a Save As) while this
 *  save was still preparing. `at`: the change count when Save was pressed. */
function sayCancelled(get: SliceGet, project: ProjectIdentity | null, doc: number, at: number): void {
  // A Save As of this document took over and has said so: what was asked for is in that file.
  const now = get().currentProject?.path;
  if (project && now !== project.path && get().docEpoch === doc && landed?.doc === doc && landed.path === now && landed.revision >= at) return;
  const wrote = landed?.doc === doc && (!project || landed.path === project.path) ? landed : null;
  const name = project?.name ?? (wrote ? baseName(wrote.path) : "the project");
  const msg = !wrote
    ? `save cancelled — the project was replaced or cleared before ${name} was written`
    : wrote.revision !== at
      ? `the earlier save of ${name} finished, but the changes made after it were not saved: the project was replaced or cleared first`
      : `the earlier save of ${name} finished; this save was cancelled: the project was replaced or cleared first`;
  fail(get, msg, wrote?.path);
}

async function quickSaveTo(get: SliceGet, project: ProjectIdentity, at: number): Promise<void> {
  const doc = get().docEpoch; // the document Ctrl+S was pressed on: `project` is ITS file
  // P1.1: a project on an UNMOUNTED share is temporarily offline, not a
  // write target (a failed write reads as "the save is broken, use Save As",
  // which quietly forks the project). Say so first (an absent file also reads
  // as changed below), and leave the dirty marker set. A deleted file on a
  // live volume is written anew; one whose FOLDER is gone cannot be, and its
  // lock file went with the folder: say that, and ask where to save at once.
  // A file not ours to overwrite, or one this window holds no lock on, goes to the Save dialog.
  const looked = await lookBeforeSave(project, get, () => get().docEpoch === doc && get().currentProject?.path === project.path);
  if (looked === null) return sayCancelled(get, project, doc, at);
  const { drive, problem, access } = looked;
  if (problem?.askWhere) return askWhereToSave(get, at, project.name, undefined, drive, problem);
  if (problem) return fail(get, problem.msg, problem.path);
  const { needsSaveDialog, path: boundPath } = useProjectLock.getState();
  if (!access?.writable || (needsSaveDialog && boundPath === project.path)) return askWhereToSave(get, at, project.name, access?.reason, drive);
  // PR I2 (L0.47): quick-save is the ONE write that lands on a KNOWN path
  // with no fresh dialog — the exact write "never permit silent concurrent
  // writes to one project" guards. This first check is a CHEAP, CACHED
  // pre-check against `useProjectLock`'s last-known status for THIS exact
  // path — it exists to fail fast (skip resolving pending books / serializing
  // for nothing) on the common, UI-visible read-only case, but it is NOT the
  // actual safety guarantee: the cache is only refreshed by the ~30s
  // heartbeat tick (store/projectLock.ts's `heartbeat`), so it can be stale.
  // See the FRESH re-verification right before `saveProjectTo` below for what
  // actually enforces this. Any OTHER lock-tracked path, or no lock tracked
  // at all (the booked-defer in-memory provider's honest default — see
  // store/projectLock.ts's header), is left alone: this gate can only ever
  // make a write MORE cautious, never invent a refusal the lock state itself
  // doesn't support.
  const cachedLock = useProjectLock.getState();
  const unbound = unboundLockRefusal(cachedLock, project); // fail closed (store/saveLockGate.ts)
  if (unbound) {
    fail(get, unbound);
    return;
  }
  if (cachedLock.path === project.path && !cachedLock.canWriteNow()) {
    const msg = readOnlySaveReason(cachedLock.status, cachedLock.record === null && !cachedLock.needsSaveDialog);
    fail(get, msg);
    return;
  }
  // P1.7 PR 3: a quick save's destination IS `project.path` — no dialog, no
  // uncertainty — so `projectDir` is knowable up front, unlike Save As.
  let snap: Written | undefined;
  const content = await serializeCurrentWorkspace(get, parentDirectory(project.path) || undefined, (w) => (snap = w));
  if (content === null || snap === undefined) return;
  // Nor after a Save As meanwhile: that moved the project, and its lock, to another file.
  if (snap.doc !== doc || get().currentProject?.path !== project.path) return sayCancelled(get, project, doc, at); // that content must never go into this file

  // I2 (P0-3/P1-1): THE actual enforcement point — the CURRENTLY held
  // token (re-reads `useProjectLock.getState()` fresh, not the `cachedLock`
  // captured above, in case a takeover happened via the UI while
  // `serializeCurrentWorkspace` was running) travels straight into the
  // write call. `write_project_file`'s own exclusive-OS-lock CAS is what
  // actually verifies it, IMMEDIATELY before the write, in the SAME
  // round-trip as the write itself — closing the save TOCTOU a separate
  // frontend "read, then write" could never truly close across processes
  // (there is always a gap between two round-trips; there is none within
  // one). No token to hold (the lock system hasn't opined on this exact
  // path) means an empty string, which skips the backend check entirely —
  // this can only ever make a write MORE cautious, never invent a refusal
  // the lock state itself doesn't support. Save As is still deliberately
  // left ungated here — a fresh native dialog is always a new, deliberate
  // destination pick; see `acquireDestinationLock` on that path instead.
  const lock = useProjectLock.getState();
  const token = lock.path === project.path ? (lock.record?.token ?? "") : "";
  const result = await saveProjectTo(project.path, content, token, true);
  // Another file is the project now (an Open, or a Save As while this write ran): its lock and dialogs are not this write's.
  const wrote = snap;
  const elsewhere = (): boolean => superseded(get, wrote) || get().currentProject?.path !== project.path;
  if (result === LOCK_LOST) {
    // Drop to read-only honestly (a fresh read reports who, if anyone,
    // holds it now) and STOP — no retry loop, and specifically no fallback
    // to a browser download, which would silently create a second,
    // divergent copy of the user's edits instead of surfacing the loss.
    //
    // R4: LOCK_LOST already proves — via the write's own rejection, not
    // this read — that this instance no longer owns the lock. A `null`
    // from the read below can mean EITHER "verified: nothing holds it now"
    // OR "the provider itself couldn't be asked", and `read()`'s bare
    // `LockRecord | null` contract can't tell those apart. Never re-derive
    // `classifyLock(null, ...)`'s `"unlocked"` from that ambiguity — it
    // would read as "free to reacquire", the exact misleading-editable
    // impression this fix exists to prevent. Fail closed to the same
    // read-only placeholder every other refusal in this module uses
    // instead; a populated record (someone else's) still classifies
    // normally, since that IS verified information.
    const current = await lock.provider.read(project.path).catch(() => null);
    const status = current === null ? "held-by-other-live" : classifyLock(current, lock.instanceId, Date.now());
    if (!elsewhere()) useProjectLock.setState({ status, record: current, needsSaveDialog: true, unverifiableHeartbeats: 0 });
    const msg = "save refused — the project lock was lost (another instance may hold it now)";
    fail(get, msg);
    return;
  }
  if (isSaveRefused(result) && isNotOurs(result.refused) && !elsewhere()) {
    return askWhereToSave(get, at, project.name, result.refused, drive);
  }
  if (isSaveRefused(result)) {
    // The named project's own path is now one of its declared sources (a
    // relink pointed a dataset at the .dwk itself, or an alias spelling the
    // open-time cache never saw) — the backend refused before touching
    // disk; say exactly that rather than "could not write" (self-review on
    // #291). The dirty marker stays set.
    const msg = saveErrorStatus(result.refused);
    fail(get, msg);
    return;
  }
  if (result === null || isSaveFailed(result)) {
    // Say what the person is anxious about: the save did not half-write over their project.
    const msg = writeFailedMessage(project.path, isSaveFailed(result) ? result.failed : null, false);
    fail(get, msg, project.path);
    return;
  }
  if (!superseded(get, snap)) {
    get().markProjectClean(snap.revision);
    useRecentProjects.getState().pushRecentProject(project.name, project.path);
  }
  sayOk(get, snap, result.path);
}
