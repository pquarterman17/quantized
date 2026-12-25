// Typed access to the desktop bridge (MAIN_PLAN #31; P1.1 extends
// it into the shell-agnostic project-file contract, below).
//
// Both desktop shells (the installed app and `qz --desktop`) serve one Python
// object (quantized/desktop_bridge.py) over HTTP (lib/desktopHttpBridge.ts).
// When it is there, an import can go through a
// NATIVE dialog and carry a real path, so the dataset gets a `source.path` and
// re-import needs no second picker. When it is not — any browser tab — every
// call here reports "unavailable" and callers fall back to the file picker.
//
// That asymmetry is deliberate and must stay VISIBLE. A browser genuinely
// cannot know a path, and quietly pretending otherwise is the "false promise
// that a path was retained" the plan warns against, so `desktopCapabilities()`
// is a real probe rather than an assumption: the bridge can be served while
// its window is not attached yet, in which case it truthfully reports that it
// cannot pick files.
//
// -- P1.1 C1: the shell-agnostic contract --------------------------------
//
// `openFiles` / `openProject` / `saveProjectAs` / `saveProjectTo` / `probe`
// below are the surface every file COMMAND (fileCommands.ts, workspaceIO.ts)
// is meant to consume going forward — named apart from the shell that backs
// them. `pickNativeFiles` /
// `desktopCapabilities` above and `pickNativeDirectory` / `pathState` (now in
// desktopPathBridge.ts, re-exported from here) stay exactly as they were
// (existing callers — importEntry.ts, reopenRecent.ts — are untouched by this slice); `openFiles`/`probe` are now their thin
// contract-named wrappers, kept as separate exports rather than renames so
// nothing existing has to change its import.
//
// The semantics are IDENTICAL across every one of these calls, and this is
// the one rule that must never drift: `null` means "no usable bridge — the
// caller falls back to the browser input/download", a well-formed EMPTY/
// CANCELLED result means "the user backed out of the dialog — do nothing,
// and specifically do NOT fall back". Conflating the two would either lose
// the fallback entirely (browser tabs get no dialog) or — the worse
// direction — pop a SECOND dialog in the user's face right after they
// deliberately closed the first one. `pickNativeFiles`'s own doc comment
// found this the hard way for imports; every function below repeats the
// same distinction for projects.

export interface DesktopCapabilities {
  available: boolean;
  /** The server's own name for the shell behind the bridge. */
  shell: DesktopShellKind | null;
  canPickFiles: boolean;
  canPickDirectory: boolean;
  cwd: string | null;
  home: string | null;
}

export type DesktopShellKind = "pywebview" | "tauri" | "browser";

/** A file's current reachability. `offline` is NOT `missing`: an unreachable
 *  network root means "cannot tell, probably fine", and only `missing` justifies
 *  telling the user their source is gone. `permission_denied` (P1.1) is a
 *  file that is PRESENT but unreadable — also never "gone". */
export type PathState = "ok" | "missing" | "offline" | "invalid" | "permission_denied" | "unknown";

/** Returned by every single-RESULT native call below (never the list-
 *  returning `openFiles`, which keeps using `[]`) when the user cancels the
 *  dialog. A plain string rather than a Symbol/class so it survives a
 *  structured-clone or JSON round trip unchanged if one is ever added on
 *  this boundary — equality (`=== CANCELLED`) is all any caller needs. */
export const CANCELLED = "qz/desktop-bridge/cancelled" as const;
export type Cancelled = typeof CANCELLED;

export interface OpenProjectResult {
  path: string;
  content: string;
}

export interface SaveProjectResult {
  path: string;
}

export interface DesktopBridgeApi {
  clipboard_probe?: () => Promise<Record<string, unknown>>;
  copy_figure_clipboard?: (pngB64: string, svgB64: string) => Promise<Record<string, unknown>>;
  probe?: () => Promise<Record<string, unknown>>;
  pick_files?: (directory?: string, multiple?: boolean) => Promise<Record<string, unknown>>;
  pick_directory?: (directory?: string) => Promise<Record<string, unknown>>;
  pick_relink_directory?: (directory?: string) => Promise<Record<string, unknown>>;
  revoke_relink_dir?: () => Promise<Record<string, unknown>>;
  path_status?: (path: string) => Promise<Record<string, unknown>>;
  save_file_dialog?: (suggestedName?: string, directory?: string) => Promise<Record<string, unknown>>;
  write_project_file?: (path: string, content: string, lockToken?: string, quick?: boolean) => Promise<Record<string, unknown>>;
  open_project_file?: (directory?: string, append?: boolean, data?: boolean) => Promise<Record<string, unknown>>;
  read_project_file?: (path: string) => Promise<Record<string, unknown>>;
  probe_source?: (path: string) => Promise<Record<string, unknown>>;
  grant_source_paths?: (paths: string[]) => Promise<Record<string, unknown>>;
  project_lock_acquire?: (path: string) => Promise<Record<string, unknown>>;
  project_lock_read?: (path: string) => Promise<Record<string, unknown>>;
  project_lock_refresh?: (path: string, token: string) => Promise<Record<string, unknown>>;
  project_lock_takeover?: (path: string, expectedToken: string) => Promise<Record<string, unknown>>;
  project_lock_release?: (path: string, token: string) => Promise<Record<string, unknown>>;
  pick_pack_destination?: (directory?: string) => Promise<Record<string, unknown>>;
  pack_preview?: (content: string, projectName: string, destinationParent: string) => Promise<Record<string, unknown>>;
  pack_start?: (token: string, content: string, includeFlagged?: boolean) => Promise<Record<string, unknown>>;
  pack_status?: () => Promise<Record<string, unknown>>;
  pack_cancel?: () => Promise<Record<string, unknown>>;
  pack_reset?: () => Promise<Record<string, unknown>>;
}

/** Exported (alongside `str`/`bool`/`num` below) so `lib/desktopLockBridge.ts`
 *  — the PR I2 lock wire calls, split out once this file neared the repo's
 *  general 500-line `.ts` ceiling (architecture.test.ts's RSM_CUTS_PLAN #20
 *  guard) — can reach the SAME accessor and type-narrowing helpers instead of
 *  duplicating them. */
export function api(): DesktopBridgeApi | null {
  return httpBridge();
}

let http: DesktopBridgeApi | undefined;

/** Which desktop shell serves this page, from this port's `qz_shell_<port>`
 *  cookie (web_guard: a native bridge is attached); null in a browser tab.
 *  `?bridge=0` (a `qz --desktop` window on another process's server) is null
 *  too, whatever the cookie says. */
export function shellKind(): "tauri" | "pywebview" | null {
  if (typeof document === "undefined") return null;
  if (new URLSearchParams(location.search).get("bridge") === "0") return null;
  const name = `qz_shell_${location.port || (location.protocol === "https:" ? "443" : "80")}=`;
  const value = document.cookie.split("; ").find((c) => c.startsWith(name))?.slice(name.length);
  return value === "tauri" || value === "pywebview" ? value : null;
}

/** The HTTP bridge, only inside a desktop shell. Each method loads
 *  lib/desktopHttpBridge.ts on first use, so a browser tab never pays for it. */
function httpBridge(): DesktopBridgeApi | null {
  if (shellKind() === null) return null;
  return (http ??= new Proxy({} as DesktopBridgeApi, {
    get:
      (_, name: keyof DesktopBridgeApi) =>
      async (...args: unknown[]) => {
        const { httpDesktopBridge } = await import("./desktopHttpBridge");
        return (httpDesktopBridge[name] as (...a: unknown[]) => Promise<Record<string, unknown>>)(...args);
      },
  }));
}

/** Is the desktop shell present at all? Cheap and synchronous — for deciding
 *  whether to even attempt a native call. Capability still needs `probe`. */
export function hasDesktopShell(): boolean {
  return api() !== null;
}

export const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
export const bool = (v: unknown): boolean => v === true;
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export interface OpenFilesOptions {
  directory?: string;
  multiple?: boolean;
}

/** P1.1 C1: the contract-named "pick files" call. Returns absolute paths the
 *  backend has already consented to read, or `null` when there is no usable
 *  bridge — `null` means "fall back to the picker", which is DIFFERENT from
 *  `[]` ("the user cancelled"), and conflating the two would re-open the
 *  browser picker every time someone backed out of the native one. */
export async function openFiles(opts: OpenFilesOptions = {}): Promise<string[] | null> {
  const bridge = api();
  if (!bridge?.pick_files) return null;
  try {
    const out = await bridge.pick_files(opts.directory ?? "", opts.multiple ?? true);
    const paths = out.paths;
    if (!Array.isArray(paths)) return null;
    return paths.filter((p): p is string => typeof p === "string");
  } catch {
    return null;
  }
}

/** Same call as `openFiles({ directory, multiple: true })` — kept as its own
 *  export (rather than folded away) so `importEntry.ts`/its tests need no
 *  change for this slice. */
export async function pickNativeFiles(directory?: string): Promise<string[] | null> {
  return openFiles({ directory, multiple: true });
}

// -- P1.1 C1/C3: native project open/save ------------------------------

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
 *  `null`, with the picked path when it was the read that failed. An opened
 *  project can be saved again without a dialog; with `append` it is read as
 *  data, which is never written. */
export async function openProject(
  directory?: string,
  failed?: (unreadable?: string) => void,
  append?: boolean,
  data = false, // also offer data files; a picked one comes back as `dataPath`, unread
): Promise<OpenProjectResult | { dataPath: string } | Cancelled | null> {
  const bridge = api();
  if (!bridge?.open_project_file) return null;
  try {
    const out = await bridge.open_project_file(directory ?? "", append, data);
    const dataPath = str(out.data_path);
    if (dataPath !== null) return { dataPath };
    const path = str(out.path);
    if (path === null) return CANCELLED;
    const content = str(out.content);
    if (content === null) {
      failed?.(path);
      return null;
    }
    return { path, content };
  } catch {
    failed?.();
    return null;
  }
}

// `readProject` (the Recent Projects re-read) and the save half -
// `pickSaveDestination` / `saveProjectTo` / `saveProjectAs`, their refusal
// helpers and `LOCK_LOST` - live in lib/desktopSaveBridge.ts: only lazy
// modules call them (bundle diet slice 15). Re-exported so no importer or
// test mock of "lib/desktopBridge" changed.
export * from "./desktopCapabilitiesBridge"; // the capability probe (bundle diet slice 34)
export * from "./desktopSaveBridge";
export * from "./desktopPathBridge"; // the folder picker and path probe (bundle diet slice 32)

// PR I2's filesystem project lock (P0-3/P1-1) wire calls live in the
// sibling lib/desktopLockBridge.ts — split out once this file neared the
// repo's general 500-line `.ts` ceiling (architecture.test.ts's
// RSM_CUTS_PLAN #20 guard). It reuses `api`/`str`/`bool`/`num` exported
// above rather than duplicating them.

// -- P1.7 / C1: source probing + relink ----------------------------------
// `probeSource` / `grantSourceReadPaths` / `pickRelinkDirectory` /
// `revokeRelinkDir` (and the `SourceProbe` / `PickDirError` shapes) live in
// the sibling lib/desktopRelinkBridge.ts — split out when this file crossed
// the repo's general 500-line `.ts` ceiling (architecture.test.ts's
// RSM_CUTS_PLAN #20 guard) as the P1.2 save-refusal path landed. Re-exported
// here, exactly as lib/workspace.ts re-exports its own extractions, so every
// existing importer and test mock of "lib/desktopBridge" keeps working.
export * from "./desktopRelinkBridge";

// -- P1.7 PR 4: "Pack Project" -------------------------------------------
// `pickPackDestination` / `packPreview` / `packStart` / `packStatus` /
// `packCancel` / `packReset` (and the `PortableManifest`/`PackStatus`
// shapes) live in the sibling lib/desktopPackBridge.ts, split out from the
// start rather than grown here — same 500-line-ceiling reasoning as
// desktopRelinkBridge.ts, re-exported the same way.
export * from "./desktopPackBridge";
