// The bodies of the five saved-graph writers (bundle diet slice 39,
// `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the entry chunk: update in
// place, save as, duplicate, rename and delete. Only the Graph Builder workshop
// calls them, and it reads the ids they return, so its chunk holds back for the
// bodies (store/moreActionsReady.ts via lib/plotSpecFigure.ts).
// store/moreActionsLazy.ts is the eager proxy; store/graphBuilder.ts keeps the
// state, the interface and the doc comments.
import type { GraphBuilderSlice } from "./graphBuilder";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

let _specSeq = 0;

export type GraphBuilderRun = Pick<
  GraphBuilderSlice,
  "savePlotSpec" | "saveAsPlotSpec" | "duplicatePlotSpec" | "renamePlotSpec" | "deletePlotSpec"
>;

export function createGraphBuilderRun(set: SliceSet, get: SliceGet): GraphBuilderRun {
  return {
    savePlotSpec: (spec) => {
      const id = get().activePlotSpecId;
      if (!id) return null;
      if (!get().savedPlotSpecs.some((p) => p.id === id)) return null;
      get().recordHistory("Update graph specification");
      const now = new Date().toISOString();
      set((s) => ({
        savedPlotSpecs: s.savedPlotSpecs.map((p) => (p.id === id ? { ...p, spec, modifiedAt: now } : p)),
      }));
      return id;
    },
    saveAsPlotSpec: (name, spec) => {
      get().recordHistory("Save graph specification");
      const id = `pspec-${Date.now().toString(36)}-${++_specSeq}`;
      const now = new Date().toISOString();
      const nm = name.trim() || "Untitled graph";
      set((s) => ({
        savedPlotSpecs: [...s.savedPlotSpecs, { id, name: nm, createdAt: now, modifiedAt: now, spec }],
        activePlotSpecId: id,
      }));
      return id;
    },
    duplicatePlotSpec: (id) => {
      const src = get().savedPlotSpecs.find((p) => p.id === id);
      if (!src) return null;
      get().recordHistory("Duplicate graph specification");
      const newId = `pspec-${Date.now().toString(36)}-${++_specSeq}`;
      const now = new Date().toISOString();
      const names = new Set(get().savedPlotSpecs.map((p) => p.name));
      let name = `${src.name} copy`;
      let n = 2;
      while (names.has(name)) name = `${src.name} copy ${n++}`;
      set((s) => ({
        savedPlotSpecs: [
          ...s.savedPlotSpecs,
          { id: newId, name, createdAt: now, modifiedAt: now, spec: src.spec },
        ],
        activePlotSpecId: newId,
      }));
      return newId;
    },
    renamePlotSpec: (id, name) => {
      const nm = name.trim();
      if (!nm) return;
      const src = get().savedPlotSpecs.find((p) => p.id === id);
      if (!src || src.name === nm) return;
      get().recordHistory("Rename graph specification");
      set((s) => ({
        savedPlotSpecs: s.savedPlotSpecs.map((p) => (p.id === id ? { ...p, name: nm } : p)),
      }));
    },
    deletePlotSpec: (id) => {
      if (!get().savedPlotSpecs.some((p) => p.id === id)) return;
      get().recordHistory("Delete graph specification");
      set((s) => ({
        savedPlotSpecs: s.savedPlotSpecs.filter((p) => p.id !== id),
        activePlotSpecId: s.activePlotSpecId === id ? null : s.activePlotSpecId,
      }));
    },
  };
}
