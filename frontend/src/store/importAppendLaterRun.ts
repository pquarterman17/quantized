// Actions of `./importAppend` that only lazy chunks call, moved verbatim (bundle diet slice 46).
// store/moreActionsLazy.ts is their eager proxy; callers import store/moreActionsReady.
import { uploadFile } from "../lib/api";
import { toast } from "./toasts";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type ImportAppendLaterRun = Pick<AppState, "importFilesAppended">;

export function createImportAppendLaterRun(_set: SliceSet, get: SliceGet): ImportAppendLaterRun {
  return {
    importFilesAppended: async (files, opts) => {
      if (files.length < 2) {
        toast("append needs ≥2 files — use Import data… for one", "danger");
        return;
      }
      get().setStatus(`importing ${files.length} files to append…`);
      let body: typeof import("./importAppendRun");
      try {
        body = await import("./importAppendRun");
      } catch (e) {
        toast(`append import failed to load: ${e instanceof Error ? e.message : "error"} — importing separately instead`, "danger");
        await get().importFiles(files, { bypassGuard: true });
        return;
      }
      await body.runImportFilesAppended(get, files, uploadFile, opts);
    },
  };
}
