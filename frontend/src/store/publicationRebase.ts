// UX-H review item 3: re-base an open Publication preview session onto the
// live plot when that is lossless. Store-side (not in the view hook that
// triggers it, components/workshops/figurebuilder/useLiveRebase.ts) because
// it needs the whole store to derive the window's live document.
//
// A window-target session snapshots the plot when it opens. When the plot
// changes behind the view and the draft holds no figure edits of its own
// (only output choices: format / preset / DPI), the session simply follows
// the live plot, keeping those output choices. With real preview edits there
// is no safe merge, so nothing changes here and Export stays disabled with
// the reason (useFigureBuilder.canExport).

import { figureRevision } from "../lib/figureRevision";
import { figurePublicationEdited } from "./figureUnsavedEdits";
import { liveWindowDocument } from "./liveWindowDocument";
import { useApp, type AppState } from "./useApp";

/** A `library` session whose saved figure no longer equals the session's baseline (Apply then undo, a rename or
 *  re-save elsewhere). The `window` target has `selectSessionExportStale`; this is the library target's answer. */
export function selectLibrarySessionMoved(state: AppState): boolean {
  const session = state.figurePublicationSession;
  if (!session || session.target !== "library") return false;
  const saved = state.editableFigures.find((candidate) => candidate.id === session.draft.id);
  return session.staleBaseline === true || (saved !== undefined && JSON.stringify(saved) !== JSON.stringify(session.baseline));
}

export function rebaseFigurePublicationOnLive(): void {
  const state = useApp.getState();
  const session = state.figurePublicationSession;
  if (!session || (session.target !== "window" && session.target !== "library") || figurePublicationEdited(session)) return;
  const window = state.plotWindows.find((candidate) => candidate.id === session.windowId);
  const live = session.target === "library"
    ? (state.editableFigures.find((candidate) => candidate.id === session.draft.id) ?? null)
    : window ? liveWindowDocument(state, window) : null;
  if (!live) return;
  const { format, stylePreset, dpi } = session.draft.output;
  const draft = { ...structuredClone(live), output: { ...live.output, format, stylePreset, dpi } };
  useApp.setState({
    figurePublicationSession: {
      ...session,
      baseline: structuredClone(live),
      draft,
      exported: undefined,
      staleBaseline: undefined, // a fresh baseline: Apply works again
    },
  });
  // Never refresh silently: say that the preview moved and which revision Export now writes.
  state.setStatus(`preview refreshed: the graph changed, so Export now writes revision ${figureRevision(draft)}`);
}
