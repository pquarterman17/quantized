// The bodies of five Figure Page library actions that only lazy chunks call (bundle
// diet slice 39, `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the entry
// chunk: save, save as, rename, duplicate and delete. store/moreActionsLazy.ts is
// the eager proxy; store/pageDocuments.ts keeps the interface and the doc comments.
import type { PageDocument } from "../lib/pageDocument";
import { nextPageDocumentId, type PageDocumentSlice } from "./pageDocuments";
import { byteSize } from "./trash";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type PageDocumentsRun = Pick<
  PageDocumentSlice,
  "savePage" | "savePageAs" | "renamePageDocument" | "duplicatePageDocument" | "deletePageDocument"
>;

export function createPageDocumentsRun(set: SliceSet, get: SliceGet): PageDocumentsRun {
  return {
    savePage: (document) => {
      const saved: PageDocument = { ...document, modifiedAt: new Date().toISOString() };
      get().recordHistory("save figure page");
      set((state) => ({
        pages: state.pages.some((p) => p.id === saved.id)
          ? state.pages.map((p) => (p.id === saved.id ? saved : p))
          : [...state.pages, saved],
        status: `figure page "${saved.name}" saved`,
      }));
      return saved.id;
    },
    savePageAs: (document, name) => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const now = new Date().toISOString();
      const saved: PageDocument = { ...document, id: nextPageDocumentId(), name: trimmed, createdAt: now, modifiedAt: now };
      get().recordHistory("save figure page as");
      set((state) => ({
        pages: [...state.pages, saved],
        status: `figure page "${trimmed}" saved as a new document`,
      }));
      return saved.id;
    },
    renamePageDocument: (id, name) => {
      const trimmed = name.trim();
      if (!trimmed || !get().pages.some((p) => p.id === id && p.name !== trimmed)) return; // no-op: no undo step
      get().recordHistory("rename figure page");
      set((state) => ({
        pages: state.pages.map((p) =>
          p.id === id ? { ...p, name: trimmed, modifiedAt: new Date().toISOString() } : p,
        ),
      }));
    },
    duplicatePageDocument: (id) => {
      const source = get().pages.find((candidate) => candidate.id === id);
      if (!source) return null;
      const now = new Date().toISOString();
      const copy: PageDocument = {
        ...structuredClone(source),
        id: nextPageDocumentId(),
        name: `${source.name} copy`,
        createdAt: now,
        modifiedAt: now,
      };
      get().recordHistory("duplicate figure page");
      set((state) => ({ pages: [...state.pages, copy] }));
      return copy.id;
    },
    deletePageDocument: (id) => {
      const page = get().pages.find((p) => p.id === id);
      if (!page) return;
      get().recordHistory("delete figure page");
      // P3.7: Trash capture, same two-call convention as removeDatasets.
      get().sendEntriesToTrash([{ kind: "page", at: Date.now(), bytes: byteSize(page), page }]);
      set((state) => ({
        pages: state.pages.filter((p) => p.id !== id),
        status: "figure page deleted (Undo to restore)",
      }));
    },
  };
}
