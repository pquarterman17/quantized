// Persisted multi-panel Figure Page library (FIGURE_AUTHORING_WORKFLOW_PLAN
// F3.1/F3.3) — the versioned PageDocument collection round-tripped through
// .dwk (lib/workspace.ts) and autosave, mirroring editableFigures
// (store/figureLifecycle.ts)'s slice shape. F3.1 only owned the persisted
// collection itself; F3.3 adds the actual lifecycle actions (Save, Save As,
// rename, duplicate, delete, reopen) — the Figure Page workshop's session
// state is plain React state (components/workshops/figurepage/useFigurePage.ts),
// not a store slice, so "reopen" works the same way opening a legacy FigureDoc
// into the figure builder does: seed a value here (`pageDocSeed`) and let the
// workshop's own effect consume it once.
import type { PageSlot } from "../lib/figurepageActions";
import type { PageDocument } from "../lib/pageDocument";
import { moreActions } from "./moreActionsLazy";
import type { AppState } from "./useApp";

let pageSequence = 0;
export const nextPageDocumentId = (): string => `page-${Date.now().toString(36)}-${++pageSequence}`;

/** The open Figure Page session: the draft (grid, output, layout) and the slots, held here so the app's undo
 *  history carries every edit as its own step. `key` names one session (a fresh one per open or reopen): an undo
 *  restores the session only while the live one has the same key, so a step from a closed session never reaches
 *  into the next one. Null while no page window is open. */
export interface PageSession {
  key: string;
  draft: PageDocument;
  slots: PageSlot[];
}

export interface PageDocumentSlice {
  pages: PageDocument[];
  pageSession: PageSession | null;
  setPageSession: (session: PageSession | null) => void;
  /** One-shot seed for reopening a saved page into the Figure Page workshop —
   *  consumed and cleared by useFigurePage.ts's effect, mirroring
   *  `figureDocSeed`/`clearFigureDocSeed`'s pattern for the figure builder. */
  pageDocSeed: PageDocument | null;
  clearPageDocSeed: () => void;
  /** Open a saved page for editing: seeds `pageDocSeed` and raises the
   *  workshop window. Always overwrites any in-progress session the same way
   *  `figureDocSeed`'s consuming effect already does for the figure builder —
   *  not a new confirmation surface (F3.3's close-confirm gate covers the
   *  distinct "closing the window" discard path, not "switching pages"). */
  openPageDocument: (id: string) => boolean;
  /** Upsert `document` into `pages` by id — the FIRST save for a fresh
   *  session (its id was never in `pages`) inserts; every later save updates
   *  in place, exactly like `saveFigure`. Stamps `modifiedAt` now. */
  savePage: (document: PageDocument) => string;
  /** Always creates a NEW id (like `saveFigureAs`) — the session that called
   *  this should rebind its local draft to the returned id so its NEXT plain
   *  Save updates the new entry instead of creating another one. */
  savePageAs: (document: PageDocument, name: string) => string | null;
  renamePageDocument: (id: string, name: string) => void;
  duplicatePageDocument: (id: string) => string | null;
  deletePageDocument: (id: string) => void;
}

type SliceSet = (partial: Partial<AppState> | ((state: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export function createPageDocumentsSlice(set: SliceSet, get: SliceGet): PageDocumentSlice {
  // Slice 39: save, save as, rename, duplicate and delete only lazy chunks call; they run from store/pageDocumentsRun.ts.
  const lz = moreActions(set, get);
  return {
    pages: [],
    pageSession: null,
    setPageSession: (pageSession) => set({ pageSession }),
    pageDocSeed: null,
    clearPageDocSeed: () => set({ pageDocSeed: null }),
    openPageDocument: (id) => {
      const document = get().pages.find((candidate) => candidate.id === id);
      if (!document) return false;
      set({ pageDocSeed: structuredClone(document), figurePageOpen: true });
      return true;
    },
    savePage: lz.savePage,
    savePageAs: lz.savePageAs,
    renamePageDocument: lz.renamePageDocument,
    duplicatePageDocument: lz.duplicatePageDocument,
    deletePageDocument: lz.deletePageDocument,
  };
}
