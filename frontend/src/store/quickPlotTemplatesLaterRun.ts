// Actions of `./quickPlotTemplates` that only lazy chunks call, moved verbatim (bundle diet slice 46).
// store/moreActionsLazy.ts is their eager proxy; callers import store/moreActionsReady.
import { dedupeWindowTitle } from "../lib/plotview";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type QuickPlotTemplatesLaterRun = Pick<AppState, "renameQuickPlotTemplate" | "deleteQuickPlotTemplate">;

export function createQuickPlotTemplatesLaterRun(set: SliceSet, get: SliceGet): QuickPlotTemplatesLaterRun {
  return {
    renameQuickPlotTemplate: (id, name) => {
      const nm = name.trim();
      if (!nm) return;
      const templates = get().quickPlotTemplates;
      const src = templates.find((t) => t.id === id);
      if (!src || src.name === nm) return;
      // Review-round P3(2): the SAME dedupeWindowTitle discipline
      // `saveQuickPlotTemplate` uses -- renaming to a name another template
      // already holds never collides two rows under one label, it dedupes
      // ("Name" -> "Name (2)") instead. Excludes THIS template's own current
      // name from the collision set (renaming "T" to "T" is the no-op above,
      // not a self-collision).
      const otherNames = templates.filter((t) => t.id !== id).map((t) => t.name);
      const dedupedName = dedupeWindowTitle(nm, otherNames);
      get().recordHistory("Rename Quick Plot Template");
      const now = new Date().toISOString();
      set((s) => ({
        quickPlotTemplates: s.quickPlotTemplates.map((t) => (t.id === id ? { ...t, name: dedupedName, modifiedAt: now } : t)),
      }));
    },
    deleteQuickPlotTemplate: (id) => {
      if (!get().quickPlotTemplates.some((t) => t.id === id)) return;
      get().recordHistory("Delete Quick Plot Template");
      set((s) => ({ quickPlotTemplates: s.quickPlotTemplates.filter((t) => t.id !== id) }));
    },
  };
}
