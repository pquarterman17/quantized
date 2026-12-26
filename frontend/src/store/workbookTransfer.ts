// Cross-instance workbook Copy/Paste/Duplicate (PR I, LIBRARY_WORKBOOK_UX_PLAN
// L0.23/L0.24) — the thin store orchestrator around lib/workbookTransfer.ts's
// pure build/parse/paste core. Composed into the ONE useApp store instance
// exactly like store/reimport.ts (see that file's header): owns no state of
// its own, calls get()/set() directly, one `recordHistory` per successful
// gesture.
//
// TRANSPORT RULING (frozen-scope item 2, "clipboard is the natural
// transport; if... unreliable, a file-based transport is acceptable —
// document the ruling"): this slice ships CLIPBOARD-TEXT ONLY, via the same
// `copyText`/`navigator.clipboard.readText()` pair every other clipboard
// feature in this app already uses (lib/clipboard.ts's `copyText`,
// components/Stage/worksheet/useWorksheetBlockOps.ts's `readText` paste).
// The package is plain JSON text carrying its own `format`/`version`
// envelope (lib/workbookTransfer.ts) — no separate marker prefix is added,
// because `parseTransferPackage` already length-guards BEFORE attempting
// `JSON.parse` (so pasting arbitrary non-Quantized clipboard text, however
// large, is cheap to reject) and its `format` field check IS the "compatible
// payload present" test a Paste command gates on (`canPasteWorkbook` below).
// LARGE WORKBOOKS (Group F, which supersedes PR I's booked defer of a
// file-based fallback): above `MAX_TRANSFER_PACKAGE_CHARS` Copy no longer
// refuses — `buildCopyText` stores the package in the backend's guarded,
// expiring temporary store and the clipboard gets a small versioned
// descriptor instead; Paste's `resolvePasteText` fetches and validates it
// through the SAME `parseTransferPackage`. Below the bound the clipboard text
// is byte-identical to PR I's. The write-authority answer PR I asked for
// (caller sends bytes, never a path; server-owned cache dir, server-minted
// id, bounded size/count/lifetime) lives in lib/workbookTransferRef.ts and
// src/quantized/io/workbook_transfer_store.py. Every failure there — store
// offline on Copy; missing/expired/incomplete/incompatible on Paste — is a
// named refusal reported below like any other, never a partial paste.
//
// FAILURE-SAFE CLEANUP (frozen-scope item 5): every failure path below
// (empty/oversize workbook, unparseable clipboard text, wrong format/
// version) returns BEFORE `recordHistory`/`set` is ever called — the
// destination is provably byte-identical on any refusal, because nothing
// mutates until `pasteTransferPackage` has ALREADY produced the complete
// replacement arrays ("build fully, swap once"). A successful paste is
// exactly one `recordHistory` call immediately followed by exactly one
// `set()` call touching every affected array together, so undo restores the
// pre-paste project in one step.

import { clipboardHere } from "../lib/focusedDoc";

import type { BuildTransferResult } from "../lib/workbookTransfer";
import { moreActions } from "./moreActionsLazy";
import type { AppState } from "./useApp";
import { nextFigureId } from "./figureLifecycle";
import { toast } from "./toasts";

export type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
export type SliceGet = () => AppState;

/** `lib/workbookTransfer.ts` — the pure build/parse/paste core: the package
 *  envelope, the fresh-id rewrite and the lineage repair — is reached from
 *  NOTHING in the entry graph except the four actions below, and all four were
 *  already `async` (Copy and Duplicate await `resolvePendingDatasets`, Paste
 *  and the Paste-availability probe await the clipboard). Loading it on the
 *  first Copy/Paste/Duplicate of a session instead of at startup therefore
 *  changes no public signature: every action still returns the same `Promise`
 *  it did before, resolving after the same single `recordHistory` entry and
 *  the same one `set()`.
 *
 *  A chunk-load failure is reported through this slice's OWN `fail()` (status
 *  line + danger toast), exactly like every other refusal here, rather than
 *  surfacing as an unhandled rejection — and, like them, it returns before
 *  anything mutates, so the project is provably untouched. `canPasteWorkbook`
 *  answers `false` instead: its contract is already "false covers no bridge,
 *  not our format, and read denied alike", and a core that will not load
 *  cannot paste either. A failed load is not cached, so the next gesture
 *  retries. Measured: 912,461 -> 910,631 B eager.
 *
 *  Copy is the one action that does NOT simply `await` the core first — see
 *  `buildForCopy` below for why the clipboard write has to start before it.
 *
 *  Bundle diet slice 17: Paste and Duplicate load their bodies
 *  (store/workbookTransferRun.ts, which imports the core statically) instead
 *  of the bare core, so the id generators, the merge and the success report
 *  leave the eager bundle too. Same failure contract, same messages. */
type TransferRun = typeof import("./workbookTransferRun");
export type CopyBuilt = Extract<BuildTransferResult, { ok: true }>;

/** The Paste/Duplicate bodies, or null after reporting that `what` could not run. */
export async function transferRun(get: SliceGet, what: string): Promise<TransferRun | null> {
  try {
    return await import("./workbookTransferRun");
  } catch (e) {
    fail(get, `${what} failed: ${e instanceof Error ? e.message : "error"}`);
    return null;
  }
}

/** Every refusal in this slice reports the SAME way — the persistent status
 *  line AND a danger toast, one message built once. Nine sites open-coded some
 *  part of that: five repeated the pair (three of them building their message
 *  string TWICE — duplicated logic and duplicated bytes in an eager module),
 *  and four of Paste's refusals toasted WITHOUT touching the status line, so a
 *  refused paste left the previous action's success message standing on the
 *  status bar. All nine go through here now (store/workbookTransferRun.ts's
 *  bodies get it through their `TransferCtx`). */
export function fail(get: SliceGet, msg: string): void {
  get().setStatus(msg);
  toast(msg, "danger");
}

export interface WorkbookTransferSlice {
  /** Copy — build a versioned package for `workbookId` and write it to the
   *  system clipboard as plain JSON text. Resolves any not-yet-loaded
   *  ("pending") member first (the same precondition `.dwk` save enforces).
   *  Reports the exact refusal reason on failure (too large, no worksheets,
   *  clipboard unavailable); never partially copies. */
  copyWorkbookToClipboard: (workbookId: string) => Promise<void>;
  /** Is there a compatible workbook package on the clipboard right now?
   *  `false` covers "no bridge", "not our format", and "clipboard read
   *  denied" alike — a UI Paste command gates on this rather than guessing.
   *  Group F: a large-workbook DESCRIPTOR counts only while it is unexpired
   *  and of a supported version (checked locally, never fetched) — an
   *  expired one could only be refused, like an incompatible inline package.
   *  NOTE (2026-09-15): no production caller reads it yet. The shipped Paste
   *  command (`commands/workbookTransferCommands.ts`) is unconditionally
   *  enabled and there is no paste shortcut, so the "must not toast / must
   *  not flip a menu item falsely disabled" contract below is currently held
   *  only by this slice's own tests. It is stated as the contract a future
   *  gate must meet, not as a description of a live one. */
  canPasteWorkbook: () => Promise<boolean>;
  /** Paste — read the clipboard, validate the package, and land a fresh-id
   *  workbook + its members at `targetFolderId` (undefined = Library root).
   *  Leaves the project COMPLETELY untouched on any failure (bad/missing
   *  clipboard content, wrong format/version) — see this module's header.
   *  One history entry on success. */
  pasteWorkbookFromClipboard: (targetFolderId?: string) => Promise<void>;
  /** Duplicate — the same-project fast path (frozen-scope item 6): shares
   *  the identical build -> (JSON round trip) -> fresh-id-rewrite core as
   *  Copy/Paste, landing the duplicate in the SAME folder as the source
   *  workbook. Returns the new workbook's id, or `null` on refusal. */
  duplicateWorkbook: (workbookId: string) => Promise<string | null>;
}

export function createWorkbookTransferSlice(set: SliceSet, get: SliceGet): WorkbookTransferSlice {
  const ctx = { set, get, fail, figureId: nextFigureId };
  // Slice 39: the Paste-availability probe and Duplicate run from store/workbookTransferMoreRun.ts. Copy stays
  // here: its clipboard write must start inside the click's own task (see buildForCopy), so it cannot wait for a chunk.
  const lz = moreActions(set, get);
  return {
    // Actions only lazy chunks call (store/moreActionsLazy.ts). Only this slice's own: a whole
    // spread would overwrite the wrappers other slices put around their proxies.
    copyWorkbookToClipboard: lz.copyWorkbookToClipboard,

    canPasteWorkbook: lz.canPasteWorkbook,

    pasteWorkbookFromClipboard: async (targetFolderId) => {
      let text: string;
      try {
        const read = await clipboardHere()?.readText();
        if (typeof read !== "string") {
          fail(get, "paste workbook: clipboard unavailable");
          return;
        }
        text = read;
      } catch {
        fail(get, "paste workbook: clipboard read denied");
        return;
      }
      const run = await transferRun(get, "paste workbook");
      if (run) await run.pasteWorkbook(ctx, text, targetFolderId);
    },

    duplicateWorkbook: lz.duplicateWorkbook,
  };
}
