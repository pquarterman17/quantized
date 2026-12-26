// Editable FigureDocument lifecycle. These are the canonical, reopenable plot
// documents; legacy FigureDoc objects remain the Publication Preview model.
import type { FigureDocument } from "../lib/figureDocument";
import { displayedWindowTitle } from "../lib/plotview";
import type { AppState } from "./useApp";
import { figureLifecycleProxy } from "./figureLifecycleLazy";
import { liveWindowDocument } from "./liveWindowDocument";
import { withPlotWindowDocument } from "./windowDocuments";

// Re-exported so every existing importer (figureLifecycle.test.ts,
// canonicalSession.ts, ...) is untouched -- see liveWindowDocument.ts's doc
// for why the definition itself moved to a dependency-free module.
export { liveWindowDocument } from "./liveWindowDocument";

let figureSequence = 0;
// Exported (nextDatasetId/store/idSeq.ts precedent) so a sibling slice minting a
// FRESH editable-figure id -- store/quickPlotAction.ts's quickPlotDataset --
// shares the exact same id scheme instead of inventing a second one.
export const nextFigureId = (): string => `figure-${Date.now().toString(36)}-${++figureSequence}`;

type SliceSet = (partial: Partial<AppState> | ((state: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

// `editableFigureHasUnsavedEdits` and `figurePublicationDirty` (the close
// and discard confirms) live in store/figureUnsavedEdits.ts: only the lazy
// window chrome calls them (bundle diet slice 24). Not re-exported.

export function pruneEditableFigureRefs(
  documents: readonly FigureDocument[],
  removed: ReadonlySet<string>,
): FigureDocument[] {
  return documents.map((document) =>
    document.bindings.datasetId && removed.has(document.bindings.datasetId)
      ? { ...document, bindings: { ...document.bindings, datasetId: null } }
      : document,
  );
}

/** A transient Publication Preview edit: never persisted or history-tracked
 * until Apply updates its target or creates its detached editable document. */
export interface FigurePublicationSession {
  /** `window` updates a verified focused facade; `library` updates a saved
   *  Library entry (`editableFigures`) in place, syncing any open window
   *  showing the same document the same way `saveFigure`/`renameEditableFigure`
   *  already do; `new-editable` saves a detached canonical draft only when
   *  the user explicitly applies it. */
  target: "window" | "library" | "new-editable";
  windowId: string | null;
  baseline: FigureDocument;
  draft: FigureDocument;
  /** Output fields the opener already chose: Preferences ▸ Export leaves them. */
  chosen?: string[];
  /** Set when applyFigurePublicationEdit rejects a `window`-target session
   *  because the live document drifted from `baseline` (edited on Stage, or
   *  its window's binding changed, since the preview began). The session
   *  deliberately survives the rejection (nothing to discard, the draft is
   *  still intact) but Apply is a dead end until the user Cancels and
   *  reopens — never cleared by further edits, only by a fresh session. */
  staleBaseline?: true;
  /** The draft as last exported from this session (UX-H): closing right after
   *  an export asks nothing (store/figureUnsavedEdits.figurePublicationDirty). */
  exported?: FigureDocument;
}

export interface FigureLifecycleSlice {
  editableFigures: FigureDocument[];
  figurePublicationSession: FigurePublicationSession | null;
  beginFigurePublicationEdit: (windowId?: string) => boolean;
  beginDetachedFigurePublicationEdit: (document: FigureDocument) => boolean;
  /** Open a SAVED Library figure directly in Publication Preview -- no window
   * required -- so Apply can replace that same entry in place. */
  beginFigurePublicationEditForFigure: (figureId: string) => boolean;
  replaceFigurePublicationDraft: (draft: FigureDocument) => void;
  patchFigurePublicationDraft: (patch: (draft: FigureDocument) => FigureDocument) => void;
  presetPublicationFormat: (format: "pdf" | "svg" | "png") => void;
  applyFigurePublicationEdit: () => boolean;
  cancelFigurePublicationEdit: () => void;
  /** Explicitly promote one legacy Publication Preview figure into a new
   * canonical editable copy. The legacy source is never changed. */
  promoteLegacyFigureDoc: (legacyFigureId: string) => string | null;
  saveFigure: (windowId: string) => string | null;
  saveFigureAs: (windowId: string, name: string) => string | null;
  openEditableFigure: (documentId: string) => string | null;
  renameEditableFigure: (documentId: string, name: string) => void;
  duplicateEditableFigure: (documentId: string) => string | null;
  deleteEditableFigure: (documentId: string) => void;
}

export function createFigureLifecycleSlice(set: SliceSet, get: SliceGet): FigureLifecycleSlice {
  return {
    editableFigures: [],
    figurePublicationSession: null,
    replaceFigurePublicationDraft: (draft) => set((state) =>
      state.figurePublicationSession
        ? { figurePublicationSession: { ...state.figurePublicationSession, draft: structuredClone(draft) } }
        : {},
    ),
    patchFigurePublicationDraft: (patch) => set((state) => {
      const session = state.figurePublicationSession;
      if (!session) return {};
      const draft = patch(structuredClone(session.draft));
      return { figurePublicationSession: { ...session, draft: structuredClone(draft) } };
    }),
    cancelFigurePublicationEdit: () => set({ figurePublicationSession: null, figureBuilderOpen: false }),
    saveFigure: (windowId) => {
      const state = get();
      const window = state.plotWindows.find((candidate) => candidate.id === windowId);
      const live = window && liveWindowDocument(state, window);
      if (!window || !live) return null;
      // A window's `title` is "" until someone renames it -- the default main
      // window never gets one, since it is created at store init before any
      // dataset exists. The TITLE BAR resolves that sentinel through
      // `displayedWindowTitle` (explicit title -> bound dataset's name ->
      // "Untitled graph"), so a user looking at a window labelled
      // "two-channel.csv" and choosing Save Editable Figure used to get a
      // figure named "" -- a nameless Library row, a bare glyph in the Figure
      // Page's panel-source list, and the status line `figure "" saved`.
      // Resolve the same name the user is looking at. Only fills a BLANK
      // name, so an explicit title (and `saveFigureAs`'s dialog name) is
      // never overridden.
      const document = live.name.trim()
        ? live
        : { ...live, name: displayedWindowTitle(window, state.datasets) };
      state.recordHistory("save figure");
      set((current) => ({
        editableFigures: current.editableFigures.some((saved) => saved.id === document.id)
          ? current.editableFigures.map((saved) => saved.id === document.id ? document : saved)
          : [...current.editableFigures, document],
        plotWindows: current.plotWindows.map((candidate) =>
          candidate.id === windowId ? withPlotWindowDocument(candidate, document) : candidate,
        ),
        status: `figure "${document.name}" saved`,
      }));
      return document.id;
    },
    ...figureLifecycleProxy(set, get),
  };
}

// `SESSION_BUSY_MSG`, `editableFigureDirty` live in ./figureLifecycleDirty.ts: no eager module uses them.
export * from "./figureLifecycleDirty";
