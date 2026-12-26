// Actions of `./workbookTransfer` that only lazy chunks call, moved verbatim (bundle diet slice 46).
// store/moreActionsLazy.ts is their eager proxy; callers import store/moreActionsReady.
import { copyTextAsync } from "../lib/clipboard";
import { plural } from "../lib/plural";
import { toast } from "./toasts";
import { type CopyBuilt, fail } from "./workbookTransfer";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** Copy's half of the seam, as a promise the caller STARTS INSIDE the click's
 *  own task and hands, still pending, to `copyTextAsync`.
 *
 *  `copyTextAsync` (lib/clipboard.ts) wraps it in a `Promise<Blob>` and hands
 *  that to `ClipboardItem`, so `navigator.clipboard.write` is reached with
 *  ZERO awaits after the gesture while the chunk fetch and the package build
 *  are still in flight.
 *  Awaiting the core first — the first cut of this seam did — spends the
 *  transient user activation the Clipboard API requires, and the copy then
 *  fails reporting "clipboard unavailable", which is not what went wrong.
 *  It is the same rule that kept `lib/openWorkspaceCommand.ts` out of the
 *  bundle diet: its `openFilePicker()` must run in the click's own task too.
 *
 *  Rejects with the COMPLETE user-facing message so the caller reports it
 *  verbatim — both wordings Copy has always used are unchanged. */
async function buildForCopy(
  workbookId: string,
  name: string,
  get: SliceGet,
): Promise<CopyBuilt> {
  let core: typeof import("../lib/workbookTransfer");
  try {
    core = await import("../lib/workbookTransfer");
  } catch (e) {
    throw new Error(`copy "${name}" failed: ${e instanceof Error ? e.message : "error"}`);
  }
  const built = await core.buildCopyText(workbookId, get());
  if (!built.ok) throw new Error(`copy "${name}" unavailable: ${built.reason}`);
  return built;
}

export type WorkbookTransferLaterRun = Pick<AppState, "copyWorkbookToClipboard">;

export function createWorkbookTransferLaterRun(_set: SliceSet, get: SliceGet): WorkbookTransferLaterRun {
  return {
    copyWorkbookToClipboard: async (workbookId) => {
      const workbook = get().workbooks.find((w) => w.id === workbookId);
      const name = workbook?.name ?? "workbook";
      const hasPending = get().datasets.some((d) => d.workbookId === workbookId && d.pending);
      if (hasPending) {
        get().setStatus(`resolving worksheets before copying "${name}"…`);
        try {
          await get().resolvePendingDatasets();
        } catch (e) {
          fail(get, `copy "${name}" failed — couldn't load every worksheet: ${e instanceof Error ? e.message : "error"}`);
          return;
        }
      }
      // Start the build and the clipboard write TOGETHER, the write first —
      // see `buildForCopy` above. A refusal from the build is reported in
      // preference to the write's own `false`, because it is the specific
      // reason; "clipboard unavailable" is only ever the fallback wording.
      const build = buildForCopy(workbookId, name, get);
      const wrote = await copyTextAsync(build.then((b) => b.text));
      let built: CopyBuilt;
      try {
        built = await build;
      } catch (e) {
        fail(get, e instanceof Error ? e.message : `copy "${name}" failed: error`);
        return;
      }
      if (!wrote) {
        // A package already stored for a descriptor that never reached the
        // clipboard is unreachable: drop it now rather than let it hold
        // transfer-store room until it expires (Group F).
        void built.discard?.();
        fail(get, `copy "${name}" failed: clipboard unavailable`);
        return;
      }
      const n = built.pkg.datasets.length;
      get().setStatus(`copied "${name}" (${n} worksheet${plural(n)})${built.note ?? ""}`);
      toast(`copied "${name}"`, "ok");
    },
  };
}
