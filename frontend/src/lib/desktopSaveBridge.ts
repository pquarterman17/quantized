// Project save + Recent Projects re-read wire calls - the lazy-only half of
// lib/desktopBridge.ts (bundle diet slice 15). Only lazy modules call these
// (store/workspaceIO.ts's Save/Save As, commands/recentProjectReopen.ts), while
// the eager app needs only the shell check, the import picker and `pathState`
// (the project open dialog's callers are lazy too), so the code moved here verbatim. Same rules as
// the parent module: `null` = no usable bridge, `CANCELLED` = the user backed
// out. desktopBridge.ts re-exports everything here with `export *`, so
// importers and test mocks of "lib/desktopBridge" are unchanged, and Rollup
// bundles this file with the lazy chunks that use its names.
// architecture.test.ts ("re-exported lazy half") keeps eager modules off it.

import { api, bool, CANCELLED, str, type Cancelled, type OpenProjectResult, type SaveProjectResult } from "./desktopBridge";
import { trackProjectWrite } from "./desktopLockBridge";

/** Native "open project" dialog plus an in-process read of the chosen file
 *  (quantized/desktop_bridge.py's `open_project_file` — kept off HTTP
 *  entirely, see that module's doc). `null` = no usable bridge (fall back to
 *  the browser `<input>` picker); `CANCELLED` = the user backed out of the
 *  dialog, including a well-formed backend error (no window attached, a
 *  directory instead of a file) — those degrade to "nothing happened" the
 *  same way a picker cancel does, NOT to the browser fallback, matching
 *  `openFiles`' identical error-vs-missing-bridge split. A path chosen but
 *  unreadable (a genuine read failure after a real pick) reports `null`
 *  instead: the browser picker can still open that same file from disk even
 *  when the backend's own read failed, so falling back there is strictly
 *  more useful than leaving the user stuck. `failed` is told before such a
 *  `null`, with the picked path and the bridge's reason when it was the read
 *  that failed. An opened
 *  project can be saved again without a dialog; with `append` it is read as
 *  data, which is never written. With `data` a picked project comes back as
 *  `projectPath`, unread: `readPickedProject` reads it. */
export async function openProject(
  directory?: string,
  failed?: (unreadable?: string, why?: string | null) => void,
  append?: boolean,
  data = false, // also offer data files; a picked one comes back as `dataPath`, unread
): Promise<OpenProjectResult | { dataPath: string } | { projectPath: string } | Cancelled | null> {
  const bridge = api();
  if (!bridge?.open_project_file) return null;
  try {
    const out = await bridge.open_project_file(directory ?? "", append, data);
    const dataPath = str(out.data_path);
    if (dataPath !== null) return { dataPath };
    const projectPath = str(out.project_path);
    if (projectPath !== null) return { projectPath };
    const path = str(out.path);
    if (path === null) return CANCELLED;
    const content = str(out.content);
    if (content === null) {
      failed?.(path, str(out.error));
      return null;
    }
    return { path, content };
  } catch {
    failed?.();
    return null;
  }
}

/** Read the project `openProject` returned unread (`projectPath`). `error` =
 *  it could not be read, with the bridge's reason when it gave one. */
export async function readPickedProject(path: string): Promise<OpenProjectResult | { error: string | null }> {
  try {
    const out = await api()?.open_picked_project?.(path);
    const resolved = str(out?.path);
    const content = str(out?.content);
    return resolved === null || content === null ? { error: str(out?.error) } : { path: resolved, content };
  } catch {
    return { error: null };
  }
}

/** Drop the pick the person declined, so the bridge will not read it. Best
 *  effort: the next Open dialog drops it too. */
export async function forgetPickedProject(): Promise<void> {
  try {
    await api()?.forget_picked_project?.();
  } catch {
    // Nothing to tell: nothing was opened either way.
  }
}

/** I2 (P0-3/P1-1): `saveProjectTo`'s distinct outcome when a supplied lock
 *  token was refused by `desktop_bridge.py`'s `write_project_file` (the
 *  save-TOCTOU fix — see that method's doc). Distinct from `null` ("no
 *  bridge, or a generic write failure") because the caller's response must
 *  differ: a lock loss means "someone else may hold this now — drop to
 *  read-only, do not retry, do not fall back to a browser download that
 *  would silently create a SECOND copy of the user's edits". */
export const LOCK_LOST = "qz/desktop-bridge/lock-lost" as const;
export type LockLost = typeof LOCK_LOST;

/** `pickSaveDestination`'s outcome when the Save dialog could not be asked for
 *  at all: the call itself failed (the server refused it or did not answer).
 *  Not a cancel, not a refusal, and not "no bridge": the window is a desktop
 *  one, so the caller must say the dialog did not open and must not report a
 *  save. */
export const DIALOG_FAILED = "qz/desktop-bridge/dialog-failed" as const;

/** Re-read a project path already covered by an earlier open/save grant this
 *  session (quantized/desktop_bridge.py's `read_project_file`) — no dialog.
 *  For reopening a Recent Projects entry. `null` covers both "no bridge" and
 *  "the grant lapsed / the read failed"; there is no dialog here to cancel,
 *  so unlike `openProject` there is no `CANCELLED` outcome. Callers that want
 *  the offline-vs-missing distinction before attempting this should check
 *  `pathState` first, same as `reopenRecent.ts` does for datasets. */
export async function readProject(path: string): Promise<OpenProjectResult | null> {
  const bridge = api();
  if (!bridge?.read_project_file) return null;
  try {
    const out = await bridge.read_project_file(path);
    const resolved = str(out.path);
    const content = str(out.content);
    if (resolved === null || content === null) return null;
    return { path: resolved, content };
  } catch {
    return null;
  }
}

/** Native "Save As" dialog ONLY — no write. Split out of `saveProjectAs`
 *  below (P2, adversarial review) for a caller that must insert a check
 *  BETWEEN the destination pick and the actual write — "a fresh native
 *  dialog is a deliberate destination pick" is not automatically a SAFE
 *  one (store/workspaceIO.ts's `runSaveWorkspaceToFile` uses this to refuse
 *  overwriting a path another LIVE instance holds the project lock for,
 *  before ever calling `saveProjectTo`). Same null/`CANCELLED` semantics as
 *  every other dialog method here: `null` = no usable bridge, `CANCELLED` =
 *  the user backed out; `DIALOG_FAILED` = the call itself failed. Requires BOTH `save_file_dialog` AND
 *  `write_project_file` to exist — the latter is what the caller will use
 *  next — so a caller is never handed a destination it then has no bridge
 *  method to write to. */
/** The save dialog REFUSED the pick (or failed) and said why — distinct from
 *  the user cancelling. P1.2 box 4 made this reachable on purpose:
 *  `save_file_dialog` now returns `{path: null, error}` when the chosen
 *  destination is the open project's own declared raw source, and mapping
 *  that onto `CANCELLED` (as this function did for every `path: null`) made
 *  the refusal SILENT — the user picked their raw file, nothing happened, no
 *  message. The caller shows `refused` as the save's status. */
export interface SaveRefused {
  readonly refused: string;
  /** The pick itself is the fault: say why and open the dialog again. */
  readonly again?: boolean;
}

/** Narrow a save-path outcome to the refusal object (the only object shape
 *  besides `{path}` these calls return). */
export function isSaveRefused(v: unknown): v is SaveRefused {
  return typeof v === "object" && v !== null && "refused" in v;
}

/** Every refusal the backend can voice on a save path starts with one of
 *  these (desktop_bridge.py / desktop_bridge_dialogs.py); anything else in
 *  an `error` is a FAILURE (dialog crash, no window) and is reported as one. */
const REFUSAL_PREFIXES = ["refusing to save — ", "refusing to write — "] as const;

/** Turn a backend `error` string into the status a caller shows: a refusal
 *  becomes "save refused — <reason>" (the prefix is not doubled), a failure
 *  "save failed — <error>" (self-review on #291). */
export function saveErrorStatus(error: string): string {
  for (const prefix of REFUSAL_PREFIXES) {
    if (error.startsWith(prefix)) return `save refused — ${error.slice(prefix.length)}`;
  }
  return `save failed — ${error}`;
}

/** The write's own "ask first" refusals (desktop_file_identity.py). */
export function isNotOurs(error: string): boolean {
  return error === "changed on disk" || error === "not saved here" || error === "cannot be read";
}

/** A write that failed for a cause the bridge could name
 *  (desktop_save_errors.py: "read only", "no access", "in use", "disk full",
 *  "path too long", "folder missing"). A failure with no known cause stays
 *  `null`, as before. */
export interface SaveFailed {
  readonly failed: string;
}

export function isSaveFailed(v: unknown): v is SaveFailed {
  return typeof v === "object" && v !== null && "failed" in v;
}

function isRefusal(error: string): boolean {
  return REFUSAL_PREFIXES.some((prefix) => error.startsWith(prefix));
}

// `string` already subsumes the `Cancelled` literal (a `qz/desktop-bridge/
// cancelled`-valued string) at the type level — the return type keeps just
// `string` (callers still narrow with `=== CANCELLED`); the eliminated
// literal added no-redundant-type-constituents noise without adding a
// distinguishable case for tsc. `SaveRefused` IS a distinguishable case (an
// object), so it stays.
//
// `directory` (P1.1) seeds where the dialog opens — the caller's current
// working path, the same hint `openFiles`/`openProject` already forward.
export async function pickSaveDestination(
  suggestedName: string,
  directory?: string,
): Promise<string | SaveRefused | null> {
  const bridge = api();
  if (!bridge?.save_file_dialog || !bridge.write_project_file) return null;
  try {
    const dialogOut = await bridge.save_file_dialog(suggestedName, directory ?? "");
    const path = str(dialogOut.path);
    if (path !== null) return path;
    const error = str(dialogOut.error);
    if (error === null) return CANCELLED;
    return dialogOut.choose_again === true ? { refused: error, again: true } : { refused: error };
  } catch {
    return DIALOG_FAILED;
  }
}

/** Native "Save As" dialog, then an in-process write of `contents` to the
 *  chosen path — `pickSaveDestination` followed by `saveProjectTo`, so the
 *  two refusal shapes those voice (the dialog refusing the pick, the write
 *  refusing the path) reach this caller too, never collapsed into a cancel
 *  (self-review on #291: this combo used to map every `path: null` onto
 *  `CANCELLED`, the exact defect `pickSaveDestination` had already fixed).
 *  `null` = no usable bridge OR the write itself failed after a real pick
 *  (fall back to the browser download — the content is not lost, just not
 *  landed at a native path); `CANCELLED` = the user backed out of the save
 *  dialog — do nothing, never fall back to a download the user did not ask
 *  for; `SaveRefused` = say why, and do not fall back either. A caller that
 *  needs a lock check BETWEEN the pick and the write (store/workspaceIO.ts's
 *  Save As) uses the two halves directly. */
export async function saveProjectAs(
  suggestedName: string,
  contents: string,
  directory?: string,
): Promise<SaveProjectResult | Cancelled | SaveRefused | null> {
  const destination = await pickSaveDestination(suggestedName, directory);
  if (destination === DIALOG_FAILED) return null;
  if (destination === null || destination === CANCELLED || isSaveRefused(destination)) return destination;
  const written = await saveProjectTo(destination, contents);
  return written === LOCK_LOST || isSaveFailed(written) ? null : written; // no token was supplied, so LOCK_LOST cannot occur
}

/** Write `contents` directly to an already-known project `path` — no dialog.
 *  `null` covers both "no bridge" and "the write failed / the path was
 *  never consented" — there is no dialog here to cancel, so no `CANCELLED`
 *  outcome. `lockToken`, when supplied, is forwarded to
 *  `write_project_file`'s I2 lock-token binding (P0-3/P1-1): the backend
 *  verifies it under the SAME exclusive-OS-lock CAS every other lock
 *  mutation uses, immediately before the write, and this resolves
 *  `LOCK_LOST` (never `null`) when it was refused — see that constant's
 *  doc for why the two must stay distinguishable to the caller. Omitting
 *  `lockToken` (or passing `""`) skips the check entirely, byte-identical
 *  to this function's pre-I2 behavior. A `SaveRefused` is the backend
 *  declining the destination itself (a declared raw source) — distinct from
 *  both `null` and `LOCK_LOST`, since the caller must say why and must not
 *  fall back to a download. `quick`: a save that follows no
 *  dialog, so the backend drops an answer left by an abandoned Save As. */
export async function saveProjectTo(
  path: string,
  contents: string,
  lockToken?: string,
  quick = false,
): Promise<SaveProjectResult | LockLost | SaveRefused | SaveFailed | null> {
  const bridge = api();
  if (!bridge?.write_project_file) return null;
  try {
    // Counted as running: this project's lock is not released under it (lib/desktopLockBridge.ts).
    const out = await trackProjectWrite(path, bridge.write_project_file(path, contents, lockToken ?? "", quick));
    const error = str(out.error);
    if (error === "lock lost") return LOCK_LOST;
    // P1.2 box 4, self-review on #291: the WRITE can refuse too — the
    // destination is one of the payload's own declared sources (a spelling
    // the frontend pre-check and the dialog's cached set never matched).
    // A refusal must reach the caller as one, never as a generic `null`
    // that Save As would turn into a browser download with an OK toast.
    if (error !== null && (isRefusal(error) || isNotOurs(error))) return { refused: error };
    if (!bool(out.ok)) {
      const cause = str(out.cause);
      return cause === null ? null : { failed: cause };
    }
    return { path: str(out.path) ?? path };
  } catch {
    return null;
  }
}
