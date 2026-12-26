// Actions of `./datasetMeta` that only lazy chunks call, moved verbatim (bundle diet slice 46).
// store/moreActionsLazy.ts is their eager proxy; callers import store/moreActionsReady.

import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type DatasetMetaLaterRun = Pick<AppState, "batchEditDatasetMetadata">;

export function createDatasetMetaLaterRun(set: SliceSet, get: SliceGet): DatasetMetaLaterRun {
  return {
    batchEditDatasetMetadata: (ids, patch) => {
      const idSet = new Set(ids);
      const addTags = [...new Set((patch.addTags ?? []).map((t) => t.trim()).filter(Boolean))];
      const removeTags = new Set((patch.removeTags ?? []).map((t) => t.trim()).filter(Boolean));
      const touchesNotes = patch.notes !== undefined;
      const touchesGroup = patch.group !== undefined;
      if (idSet.size === 0 || (!touchesNotes && !touchesGroup && addTags.length === 0 && removeTags.size === 0)) {
        return 0;
      }
      // adversarial-review P2: `ids` is the selection at the moment the
      // caller opened its edit dialog — by the time it confirms, every
      // named dataset may already be gone (deleted/trashed mid-dialog). Bail
      // BEFORE recordHistory in that case too, exactly like the empty-patch
      // guard above — a zero-effect batch edit must never leave a phantom
      // undo entry.
      const liveCount = get().datasets.filter((d) => idSet.has(d.id)).length;
      if (liveCount === 0) return 0;
      get().recordHistory("batch edit metadata"); // ONE entry for the whole selection (L0.56)
      set((s) => ({
        datasets: s.datasets.map((d) => {
          if (!idSet.has(d.id)) return d;
          let next = d;
          if (touchesNotes) next = { ...next, notes: patch.notes!.trim() ? patch.notes : undefined };
          if (touchesGroup) next = { ...next, group: patch.group!.trim() ? patch.group!.trim() : undefined };
          if (addTags.length > 0 || removeTags.size > 0) {
            const merged = [...(next.tags ?? [])];
            for (const t of addTags) if (!merged.includes(t)) merged.push(t);
            const filtered = merged.filter((t) => !removeTags.has(t));
            next = { ...next, tags: filtered.length ? filtered : undefined };
          }
          return next;
        }),
      }));
      return liveCount;
    },
  };
}
