// The imperative store reads and writes of the Figure Page window (components/workshops/figurepage): the session's undo steps
// and the actions on a panel's source. Kept here, beside the store, so the window's hooks stay selector-and-callback code
// (the getState()-in-render ratchet in architecture.test.ts counts files under components/).

import type { PanelSource } from "../lib/figurepageActions";
import type { PageSession } from "./pageDocuments";
import { useApp } from "./useApp";

/** Every step the window records starts with this, so a text field's shortcut can tell its own steps from the project's. */
export const PAGE_STEP_PREFIX = "figure page: ";

export const readPageSession = (): PageSession | null => useApp.getState().pageSession;
export const writePageSession = (session: PageSession | null): void => useApp.getState().setPageSession(session);

/** Record one undo step BEFORE the edit it names (`key` folds consecutive edits of one field into one step). */
export function recordPageStep(label: string, key: string | null, current: PageSession): void {
  const s = useApp.getState();
  if (!s.pageSession) s.setPageSession(current); // an edit before the mount effect has run: the step must hold the session
  if (key) s.recordHistoryCoalesced(PAGE_STEP_PREFIX + label, `page:${current.key}:${key}`);
  else s.recordHistory(PAGE_STEP_PREFIX + label);
}

/** The window closed: no session, and its steps leave both stacks (with the page gone they would pop and change nothing visible). */
export function closePageSession(): void {
  const key = useApp.getState().pageSession?.key;
  const ours = (e: { label: string; snapshot: { pageSession: PageSession | null } }): boolean =>
    e.label.startsWith(PAGE_STEP_PREFIX) && e.snapshot.pageSession?.key === key;
  useApp.setState((st) => ({
    pageSession: null,
    ...(key ? { history: st.history.filter((e) => !ours(e)), future: st.future.filter((e) => !ours(e)) } : {}),
  }));
}

/** Undo or redo the top step when it is the window's own; false (and nothing done) otherwise. */
export function stepPageHistory(redo: boolean): boolean {
  const s = useApp.getState();
  const top = redo ? s.future[s.future.length - 1] : s.history[s.history.length - 1];
  if (!top?.label.startsWith(PAGE_STEP_PREFIX)) return false;
  if (redo) s.redo();
  else s.undo();
  return true;
}

export const endPageRun = (): void => useApp.getState().endHistoryRun();

/** A page window with a plot in front starts with it as panel 1, unless a saved page is about to replace the grid. */
export const pageSeedPending = (): boolean => useApp.getState().pageDocSeed !== null;

// ── actions on a panel's source ─────────────────────────────────────────────

/** Open the figure for editing, or focus/restore the window. */
export function openPanelSource(source: PanelSource): void {
  const s = useApp.getState();
  if (source.kind === "figure") {
    s.openEditableFigure(source.id);
    return;
  }
  if (source.kind === "window") {
    const win = s.plotWindows.find((w) => w.id === source.id);
    if (!win) return;
    if (win.winState === "minimized") s.restoreWindow(win.id);
    else s.focusWindow(win.id);
  }
}

export const saveWindowAsFigure = (windowId: string): void => {
  useApp.getState().saveFigure(windowId);
};

const figureName = (id: string): string | undefined => useApp.getState().editableFigures.find((f) => f.id === id)?.name;

/** Promote a legacy Publication figure to an editable copy: the new source for the slot, or null. */
export function promotePanelDoc(sourceId: string, sourceName: string): PanelSource | null {
  const id = useApp.getState().promoteLegacyFigureDoc(sourceId);
  return id ? { kind: "figure", id, name: figureName(id) ?? `${sourceName} (editable copy)` } : null;
}

/** Duplicate an editable figure for this page: the copy as a source, or null. */
export function duplicatePanelFigure(source: PanelSource): PanelSource | null {
  const id = useApp.getState().duplicateEditableFigure(source.id);
  return id ? { kind: "figure", id, name: figureName(id) ?? `${source.name} copy` } : null;
}
