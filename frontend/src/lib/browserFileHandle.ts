// Browser "Save in place" through the File System Access API (audit-6 lane O,
// P11/B9). A plain browser tab cannot learn a durable path, so before this
// module every Save downloaded a fresh `workspace.dwk`. Where the API exists
// (Chromium), the first Save As picks a file handle and keeps it, and every
// later Ctrl+S overwrites THAT file. Firefox / Safari have no
// `showSaveFilePicker`: callers fall back to the download, unchanged.
//
// A lazy chunk (`store/browserSave.ts` is the orchestrator).
//
// FAIL CLOSED. A kept handle is only written when all three still hold:
//   1. write permission is still granted (re-requested once, which needs the
//      user gesture the Ctrl+S carries; refused -> the handle is dropped);
//   2. the file is still readable (moved/deleted -> dropped);
//   3. it is byte-for-byte the file we last wrote: the `lastModified:size`
//      stamp taken right after our own write must be unchanged. A different
//      stamp means something else edited it, so we never overwrite it
//      silently. The outcome is "stale", and the caller re-prompts with the
//      save picker, whose OS dialog makes the user confirm the replacement.
// `createWritable` stages into a swap file and only replaces on `close()`, so
// a failed write leaves the previous good file untouched.
//
// The handle belongs to ONE document: `checkHandle` refuses it whenever the store's
// `docEpoch` differs from the one it was saved under (Open, restore, Remove all, undo).

import { readFileNames } from "./readFileNames";
import { useApp } from "../store/useApp";
import { focusedDoc } from "./focusedDoc";
import { ownerWin } from "./ownDocument";

export interface FsWritable {
  write(data: string): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}

export interface FsHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<FsWritable>;
  queryPermission?(d: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission?(d: { mode: "readwrite" }): Promise<PermissionState>;
}

interface PickerWindow {
  showSaveFilePicker?: (o: {
    suggestedName?: string;
    excludeAcceptAllOption?: boolean;
    types?: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FsHandle>;
}

export type BrowserSave =
  | { kind: "saved"; name: string; unverified?: true }
  | { kind: "cancelled" }
  | { kind: "stale"; reason: string }
  /** `picked`: a file had been chosen, so the browser may already have emptied it. */
  | { kind: "failed"; reason: string; picked?: true }
  | { kind: "refused"; reason: string };

/** `epoch` = the document (`useApp.docEpoch`) the handle was saved under. It changes on every
 *  Open / restore / Remove all and is restored by undo/redo, so the handle follows the DOCUMENT. */
interface Held {
  handle: FsHandle;
  stamp: string;
  epoch: number;
}
let held: Held | null = null;
/** A name worth suggesting, valid only for the document (`epoch`) it was learned under. */
let openedName: { name: string; epoch: number } | null = null;
const liveEpoch = (): number => useApp.getState().docEpoch;
/** Mirror the learned name into the store so the title bar can show it. */
const shown = (name: string | null): void => useApp.getState().setBrowserFileName(name);

const picker = (): PickerWindow["showSaveFilePicker"] => {
  const w = ownerWin(focusedDoc()) as unknown as PickerWindow & Window; // the window the user is in holds the gesture
  return w.showSaveFilePicker?.bind(w) as PickerWindow["showSaveFilePicker"];
};
const stampOf = (f: File): string => `${f.lastModified}:${f.size}`;
const errName = (e: unknown): string => (e instanceof Error ? e.name : "");
const errMsg = (e: unknown): string => (e instanceof Error && e.message ? e.message : "error");

/** True when a save picker exists (Chromium); false in Firefox / Safari / jsdom. */
export const canPickSaveFile = (): boolean => typeof picker() === "function";

/** True once a Save As has kept a handle that Ctrl+S can overwrite. */
export const hasSaveHandle = (): boolean => held !== null;

/** The file name a Save As / download should offer: the kept handle's own name,
 *  else the opened workspace's, else the project's, else `workspace.dwk`. */
export function defaultSaveName(projectName?: string | null): string {
  const named = openedName && openedName.epoch === liveEpoch() ? openedName.name : null;
  const base = held?.handle.name ?? named ?? projectName ?? "workspace";
  return /\.(dwk|json)$/i.test(base) ? base : `${base}.dwk`;
}

/** A browser Open really replaced the workspace with `name`'s file: any kept
 *  handle names the OLD file, so it is dropped, and `name` is adopted for the
 *  next download / Save As suggestion. */
export function commitOpened(name?: string): void {
  held = null;
  openedName = name ? { name, epoch: liveEpoch() } : null; // called right after loadWorkspace: the NEW epoch
  shown(name ?? null);
}

/** A Save As that could only DOWNLOAD (no picker in this browser): the file has a name but no handle to overwrite, so the title bar
 *  shows it and the next Save As suggests it. `epoch` is the document the content was serialized under; a different one (an Open
 *  while it serialized) is not named by it. */
export function noteDownloaded(name: string, epoch?: number): void {
  if (epoch !== undefined && epoch !== liveEpoch()) return;
  openedName = { name, epoch: liveEpoch() };
  shown(name);
}

/** Forget the kept file and the opened name (a new document has none). */
export function resetBrowserFile(): void {
  held = null;
  openedName = null;
  shown(null);
}

/** Write and close (the swap-file replace happens at close, so a throw here left
 *  the old file intact), then read back the stamp; null = could not verify. */
async function writeThrough(handle: FsHandle, content: string): Promise<string | null> {
  const w = await handle.createWritable();
  try {
    await w.write(content);
    await w.close();
  } catch (e) {
    await w.abort?.().catch(() => undefined);
    throw e;
  }
  return handle.getFile().then(stampOf, () => null);
}

/** Arm (or, unverifiable, drop) the handle after a write. `was` is the `held` this save
 *  started from: if it changed meanwhile (an Open, a Save As, an undo dropped or replaced
 *  it), the late write must not resurrect the old handle under the new document. */
function keep(handle: FsHandle, stamp: string | null, epoch: number, was: Held | null): BrowserSave {
  if (held === was) {
    held = stamp === null ? null : { handle, stamp, epoch };
    if (stamp === null) openedName = { name: handle.name, epoch };
    shown(handle.name);
  }
  return stamp === null ? { kind: "saved", name: handle.name, unverified: true } : { kind: "saved", name: handle.name };
}

/** Why the picked file must not be written, or null. A browser shows no paths, so a file imported
 *  from is known by its name, whatever the case: the data files the datasets here came from. */
function badName(name: string): string | null {
  const wanted = name.toLowerCase();
  const imported = readFileNames.has(wanted) || useApp.getState().datasets.some((d) => [d.name, d.source?.path].some((n) => n?.split(/[\\/]/).pop()?.toLowerCase() === wanted));
  if (imported) return `${name} is a file you imported from. Choose another name.`;
  return /\.(dwk|json)$/i.test(name) ? null : `${name} is not a project file name (use .dwk). Choose another name.`;
}

/** Chrome empties a chosen file before the page sees it: say so when it did (it cannot be undone). */
async function emptied(handle: FsHandle): Promise<string> {
  const size = await handle.getFile().then((f) => f.size, () => -1);
  return size === 0 ? ` ${handle.name} is now empty: the browser clears a file as soon as you choose it.` : "";
}

let warnedFor = -1;

/** The line to show before the first Save As of a workspace with imported data, else null. */
export function pickWarning(): string | null {
  const named = held !== null || openedName?.epoch === liveEpoch();
  const { datasets } = useApp.getState();
  const imported = datasets.length > 0 && (!named || datasets.some((d) => /\.[a-z][a-z0-9]{0,4}$/i.test(d.name)));
  if (!imported || warnedFor === liveEpoch()) return null;
  warnedFor = liveEpoch();
  return "Pick a new name: the browser empties a file as soon as you choose it";
}

/** Save As: ask the user for a file, write it, keep the handle. A refused pick is told to
 *  `refused` and the picker opens again. */
export async function saveAsPicked(
  content: string,
  projectName?: string | null,
  docEpoch?: number,
  refused?: (why: string) => void,
): Promise<BrowserSave> {
  const pick = picker();
  if (!pick) return { kind: "failed", reason: "this browser cannot pick a save location" };
  let handle: FsHandle;
  const was = held;
  const epoch = docEpoch ?? liveEpoch(); // the epoch the CONTENT was serialized under, when the caller knows it
  let why: string | null = null;
  for (;;) {
    try {
      handle = await pick({
        suggestedName: defaultSaveName(projectName),
        types: [{ description: "Quantized workspace", accept: { "application/json": [".dwk"] } }],
        excludeAcceptAllOption: true,
      });
    } catch (e) {
      if (errName(e) === "AbortError") return { kind: "cancelled" };
      // A browser may not open a second picker without a new key press: the refusal stands.
      return why === null ? { kind: "failed", reason: errMsg(e) } : { kind: "refused", reason: why };
    }
    why = badName(handle.name);
    if (why === null) break;
    why += await emptied(handle);
    refused?.(why);
  }
  try {
    return keep(handle, await writeThrough(handle, content), epoch, was);
  } catch (e) {
    if (held === was) held = null;
    return { kind: "failed", reason: errMsg(e) + (await emptied(handle)).replace(/^ /, ". ").replace(/\.$/, ""), picked: true };
  }
}

/** Is the kept file still safe to overwrite? null = yes. Otherwise the outcome to
 *  report: "stale" (handle dropped, the caller re-prompts) or "failed" (handle kept,
 *  retry). Run it BEFORE serializing, while the key press's user gesture is fresh. */
export async function checkHandle(): Promise<Extract<BrowserSave, { kind: "stale" | "failed" }> | null> {
  const cur = held;
  if (!cur) return { kind: "stale", reason: "no file chosen yet" };
  const { handle } = cur;
  const drop = (reason: string, keepName = true): { kind: "stale"; reason: string } => {
    held = null;
    if (keepName) openedName = { name: handle.name, epoch: cur.epoch }; // the next download / suggestion keeps the user's name
    return { kind: "stale", reason };
  };
  // A different document (Open, restore, Remove all, or an undo across one): never write it
  // into this file. Undoing back to the saved document makes the epochs match again.
  if (cur.epoch !== useApp.getState().docEpoch) return drop(`the workspace changed since ${handle.name} was chosen`, false);
  try {
    let perm = (await handle.queryPermission?.({ mode: "readwrite" })) ?? "granted";
    if (perm !== "granted") perm = (await handle.requestPermission?.({ mode: "readwrite" })) ?? "denied";
    if (perm !== "granted") return drop(`permission to write ${handle.name} was revoked`);
  } catch {
    // A thrown request is usually an expired gesture: keep the handle, retry next press.
    return { kind: "failed", reason: "the browser could not confirm write permission; press Ctrl+S again" };
  }
  let now: string;
  try {
    now = stampOf(await handle.getFile());
  } catch {
    return drop(`${handle.name} was moved or deleted`);
  }
  return now === cur.stamp ? null : drop(`${handle.name} was changed outside Quantized`);
}

/** Ctrl+S: overwrite the kept file if, and only if, it is still ours. */
export async function saveInPlace(content: string): Promise<BrowserSave> {
  const bad = await checkHandle();
  if (bad) return bad;
  const was = held as Held;
  const { handle, epoch } = was;
  try {
    return keep(handle, await writeThrough(handle, content), epoch, was);
  } catch (e) {
    return { kind: "failed", reason: errMsg(e) };
  }
}
