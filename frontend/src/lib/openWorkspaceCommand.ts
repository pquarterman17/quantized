// commands/fileCommands.ts's own size ratchet (RSM_CUTS_PLAN #20's general
// 500-line ceiling): P1.1 C3's native-open wiring pushed that module over,
// so this is the cohesive sibling extracted to offset it — the shared Open/
// Append-workspace flow, alongside its existing lib/openWorkspaceReplace.ts
// neighbor (the replace-and-confirm half of the same feature).

import { IMPORT_ACCEPT, openFilePicker } from "./openFilePicker";
import { hasDesktopShell } from "./desktopBridge";
import { onLoadFailure, runLazy } from "./runLazy";
import type { StoreGet } from "./exportActive";
import { currentViewport } from "./currentViewport";
import type { LoadedWorkspace } from "./workspace";
import { beginOp, endOp } from "../store/pendingOps";
import { maybeUnsaved, type ProjectIdentity } from "../store/project";
import type { Ticket } from "./saveGuard";
import { rejectIfImportRunning } from "./importRunningGuard";

/** "<verb> failed: …" in the status line: nothing was opened. */
const failed = (s: StoreGet, verb: string) => (e: unknown) =>
  s().setStatus(`${verb} failed: ${e instanceof Error ? e.message : "error"}`, "danger");

/** Shared Open/Append-workspace flow (the only difference between the
 *  "open-workspace"/"open-workspace-safe"/"append-workspace" File commands
 *  that call this): pick a .dwk, parse it, and hand the result to `dispatch`
 *  (`loadWorkspace` or `appendWorkspace`).
 *
 *  P1.1 C3: tries a NATIVE open first (desktopBridge.ts's `openProject` — a
 *  real dialog, a real path, an in-process read) and falls back to the
 *  pre-existing `openFilePicker` flow whenever there is no usable bridge.
 *  The no-bridge branch checks the SYNCHRONOUS `hasDesktopShell()` (same
 *  guard `chooseAndImport` uses, same reason: `openProject` itself is
 *  `async`, so awaiting it before falling back would defer `openFilePicker`
 *  to a microtask even in a browser tab — this way the fallback runs
 *  synchronously inside `run()`, BYTE-IDENTICAL to this function's pre-P1.1
 *  body, and every existing test that reads the picker mock immediately
 *  after calling `run()` keeps passing untouched). A `CANCELLED` result is
 *  a no-op: the user backed out of the native dialog, and popping the
 *  browser picker right after would shove a second dialog in their face.
 *  Only a genuine native open records a Recent Projects entry
 *  (lib/recentProjects.ts's module doc explains why a browser-picked file,
 *  which the desktop bridge never saw, does not) — and, per DEFECT A's fix
 *  (2026-08-21), that push happens only once the workspace is ACTUALLY
 *  applied, not here: "open"/"open-safe" route through
 *  openWorkspaceReplace.ts's `replaceWorkspace`/`replaceWorkspaceSafely`
 *  (which sit behind fileCommands.ts's cancelable "Replace the current
 *  workspace?" confirm), and "append" pushes itself right where it commits
 *  (fileCommands.ts's append-workspace dispatch — appendWorkspace never
 *  gates on a confirm, so pushing there is never at risk of over-recording).
 *  A file read via the native dialog but never actually loaded (the confirm
 *  declined) must not pollute Recent Projects — see openWorkspaceReplace.ts's
 *  doc for why THAT is the single choke point for the two confirm-gated
 *  commands.
 *
 *  P3.4 slice 3: the picker's `onchange` callback fires the moment a file is
 *  chosen — well before any parsing starts — so the `withOp` busy state is
 *  registered HERE, inside the callback, not around the `openFilePicker`
 *  call itself (which would show "Opening…" while the OS file dialog is
 *  merely sitting open and the user hasn't picked anything yet). The parse
 *  itself runs off the main thread via `parseWorkspaceFile` (a module Worker
 *  when available, the prior synchronous path as a fallback) — see that
 *  module's doc comment for why the two paths can't diverge. The native
 *  path's content already arrived as an in-memory string (there is no File
 *  to hand a Worker), so it parses via the same `parseWorkspace` the worker
 *  path itself calls under the hood — same validation, same error shape,
 *  still wrapped in `withOp` for the identical "busy only once something is
 *  actually running" reason. */
export function openWorkspaceCommand(
  s: StoreGet,
  verb: string,
  // P1.2 box 1: `dispatch` now also receives the NATIVE identity (name+path)
  // when this open came from a real dialog, so a caller that actually
  // performs the replace (fileCommands.ts) can adopt it as `currentProject`
  // at the exact moment the replace happens — never before a confirm gate a
  // caller might still say no to. Undefined on the browser-picker path
  // (there is no durable path to adopt).
  // A returned promise is chained, so its rejection (fileCommands.ts's
  // lazily loaded replace half, bundle diet slice 17) reports as "<verb>
  // failed: …" exactly like a parse failure.
  dispatch: (ws: LoadedWorkspace, native?: ProjectIdentity, accepted?: Ticket) => void | Promise<void>,
  /** A replace, not an append: ask about unsaved work once a project is picked. */
  replaces?: { skipsLayout?: boolean },
): () => void {
  const label = verb === "open" ? "Opening project…" : "Appending project…";
  // A picked project replaces the open one: ask here, before it is read. A data file never gets this far.
  // The ticket is this pick's alone; the commit asks again if the project changed since (lib/saveGuard).
  const guarded = (open: (accepted?: Ticket) => void, declined?: () => void): void => {
    if (!replaces || !maybeUnsaved(s())) return open();
    // A question that cannot be shown reports like any failed open: nothing is replaced.
    void import("./saveGuard")
      .then((guard) => guard.askToLoseWork({ opening: true, ...replaces }))
      .then((accepted) => (accepted ? open(accepted) : declined?.()))
      .catch((e: unknown) => (declined?.(), failed(s, verb)(e)));
  };
  const pick = (): void => {
    // Open… also takes data files (lib/openPicked); one project file opens directly, as it always has.
    const openOne = (file: File, then?: () => void) =>
      guarded((accepted) => openWorkspaceFile(s, verb, (ws) => Promise.resolve(dispatch(ws, undefined, accepted)).then(then), file));
    const viaPicker = () =>
      openFilePicker((files) => {
        const data = verb === "open" && (files.length > 1 || isDataFile(files[0]?.name));
        if (data) void runLazy("Loading…", () => import("./openPicked")).then((m) => m.openPicked(s, files, openOne), onLoadFailure);
        else if (files[0]) openOne(files[0]);
      }, verb === "open" ? `.dwk,.json,${IMPORT_ACCEPT}` : ".dwk,.json");
    if (!hasDesktopShell()) return viaPicker();
    // P1.1: open where the user already works (the same working-path hint
    // lib/importEntry.ts's `chooseAndImport` forwards for datasets). The
    // folder actually opened from is remembered at the ACCEPTED-apply
    // chokepoint (openWorkspaceReplace.ts's `recordNativeOpen`), not here
    // — a pick the user then declines to load must not move the working
    // path any more than it records a Recent Projects entry (DEFECT A).
    // The desktop branch (bundle diet slice 34) loads with the working-folder store it reads first.
    void runLazy("Loading working folders…", () => import("./openWorkspaceNative"))
      .then((module) => module.openNativeWorkspace(s, verb, label, dispatch, viaPicker, guarded), onLoadFailure)
      .catch(failed(s, verb));
  };

  return () => {
    // Refuse before either picker or native read starts. Keeping this at the
    // shared entry point prevents any Open/Append caller from forgetting the
    // preflight and avoids a second wrapper closure in the eager bundle.
    if (rejectIfImportRunning()) return;
    pick(); // in the click's own task: a browser picker needs the gesture
  };
}

/** A name with a known data extension. Anything else (a project, or a name that says nothing) opens as a
 *  project, as it always has. */
export const isDataFile = (name: string | undefined): boolean =>
  IMPORT_ACCEPT.toLowerCase().split(",").includes(/\.[^.]*$/.exec(name?.toLowerCase() ?? "")?.[0] ?? "");

/** Parse one already-chosen workspace file (picked, or dropped on the window) and hand it to `dispatch`.
 *  The parse entry point (and its Worker) loads once a file is chosen (bundle diet slice 30); a chunk that
 *  will not load lands in the same "<verb> failed: …" status a parse failure does, and nothing is opened. */
export function openWorkspaceFile(
  s: StoreGet,
  verb: string,
  dispatch: (ws: LoadedWorkspace, native?: ProjectIdentity) => void | Promise<void>,
  file: File,
): void {
  const label = verb === "open" ? "Opening project…" : "Appending project…";
  const viewport = currentViewport();
  const op = beginOp(label); // busy from the pick; openWorkspaceRun takes it over (Cancel) or endOp below
  void import("./openWorkspaceRun")
    .then((run) => run.openPickedFile(op, label, verb, s().setStatus, file, viewport))
    .then((ws) => ws && dispatch({ ...ws, fileName: file.name }))
    .catch((e: unknown) => {
      endOp(op); // no-op once openWorkspaceRun ended it
      failed(s, verb)(e);
    });
}
