// The bodies of eight report and figure-document actions that only lazy chunks call (bundle diet
// slice 40, `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the entry chunk: remove / rename a
// report, add / remove / rename / duplicate a figure document, and open one as a draft or by id.
// store/moreActionsLazy.ts is the eager proxy; store/reportsFigureDocs.ts keeps the interface and
// the doc comments.
import { docRenderable, type FigureDoc } from "../lib/figuredoc";
import { nextFigureDocId } from "./idSeq";
import type { ReportsFigureDocsSlice } from "./reportsFigureDocs";
import { toast } from "./toasts";
import { removeFigureDocWithTrash, removeReportWithTrash } from "./trashFigures";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type ReportsFigureDocsRun = Pick<
  ReportsFigureDocsSlice,
  | "removeReport"
  | "renameReport"
  | "addFigureDoc"
  | "removeFigureDoc"
  | "renameFigureDoc"
  | "duplicateFigureDoc"
  | "openFigureDraft"
  | "openFigureDoc"
>;

export function createReportsFigureDocsRun(set: SliceSet, get: SliceGet): ReportsFigureDocsRun {
  return {
    removeReport: (id) => removeReportWithTrash(get, set, id),
    renameReport: (id, name) => {
      const r0 = get().reports.find((r) => r.id === id);
      if (!r0 || r0.name === name) return; // no-op: no undo step
      get().recordHistory("rename report");
      set((s) => ({
        reports: s.reports.map((r) => (r.id === id ? { ...r, name } : r)),
      }));
    },
    addFigureDoc: (doc) => (get().recordHistory("save figure"), set((s) => ({
      figureDocs: [...s.figureDocs, doc], status: `figure "${doc.name}" saved`,
    }))),
    removeFigureDoc: (id) => removeFigureDocWithTrash(get, set, id),
    renameFigureDoc: (id, name) => {
      const f0 = get().figureDocs.find((f) => f.id === id);
      if (!f0 || f0.name === name) return; // no-op: no undo step
      get().recordHistory("rename figure");
      set((s) => ({ figureDocs: s.figureDocs.map((f) => (f.id === id ? { ...f, name } : f)) }));
    },
    duplicateFigureDoc: (id) => {
      if (!get().figureDocs.some((f) => f.id === id)) return;
      get().recordHistory("duplicate figure");
      set((s) => {
        const src = s.figureDocs.find((f) => f.id === id);
        if (!src) return {};
        const copy: FigureDoc = {
          ...src,
          id: nextFigureDocId(),
          name: `${src.name} copy`,
        };
        return { figureDocs: [...s.figureDocs, copy] };
      });
    },
    openFigureDraft: (doc) => {
      if (get().figurePublicationSession) { toast("finish or cancel the current Publication Preview first", "danger"); set({ status: "finish or cancel the current Publication Preview first" }); return; } if (!doc || !docRenderable(doc, new Set(get().datasets.map((dataset) => dataset.id)))) return;
      if (doc.live && doc.datasetId) get().setActive(doc.datasetId);
      set({ figureDocSeed: doc, figureBuilderOpen: true });
    },
    openFigureDoc: (id) => {
      const doc = get().figureDocs.find((f) => f.id === id);
      if (doc) get().openFigureDraft(doc);
    },
  };
}
