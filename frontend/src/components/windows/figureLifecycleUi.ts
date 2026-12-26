import { displayedWindowTitle } from "../../lib/plotview";
import { editableFigureHasUnsavedEdits, figurePublicationDirty, styledWindowCloseNeedsConfirm } from "../../store/figureUnsavedEdits";
import { useApp } from "../../store/useApp";
import { askKeepOrDiscard } from "../../store/confirmDialog";
import { askConfirm } from "../overlays/ConfirmDialog";

/** Closing the Export figure window (its Cancel button and the window's ×).
 *  A draft with changes is never history-tracked (it only becomes real on
 *  Apply), so it is never dropped without asking: Keep applies it, Discard
 *  throws it away, Cancel stays in the window. `canKeep` false (Apply is
 *  refused for this draft) leaves only Discard or stay. */
export async function cancelPublicationPreview(canKeep = false): Promise<void> {
  const session = useApp.getState().figurePublicationSession;
  if (figurePublicationDirty(session)) {
    if (canKeep) {
      const answer = await askKeepOrDiscard(
        session?.target === "window" ? "Keep these changes on the graph?" : "Keep these changes in the figure?",
        "They were made in the export window and have not been applied yet.",
      );
      if (answer === null) return;
      // A refused Apply says why and leaves the window, with its draft, open.
      if (answer === "keep" && !useApp.getState().applyFigurePublicationEdit()) return;
    } else if (!(await askConfirm(
      "Discard export changes?",
      "Changes made in the figure export window will be lost.",
      "Discard changes",
      true,
    ))) return;
  }
  useApp.getState().cancelFigurePublicationEdit();
}

export async function saveFigureAs(windowId: string): Promise<void> {
  const state = useApp.getState();
  const window = state.plotWindows.find((candidate) => candidate.id === windowId);
  if (!window || window.kind !== "plot") return;
  const { askParams } = await import("../overlays/ParamDialog");
  const params = await askParams("Save figure as", [
    { key: "name", label: "Name", type: "text", default: window.title || "Untitled graph" },
  ], { confirmLabel: "Save" });
  if (params) state.saveFigureAs(windowId, String(params.name));
}

/** SAVED figures with unsaved edits get an explicit discard gate on every UI
 *  close path, and so does a window the user styled but never saved (figures
 *  audit #15). A default window closes plainly — it holds nothing to lose. */
export async function closeFigureWindow(windowId: string): Promise<void> {
  const state = useApp.getState();
  const window = state.plotWindows.find((candidate) => candidate.id === windowId);
  if (!window) return;
  if (window.kind === "plot" && state.plotWindows.filter((candidate) => candidate.kind === "plot").length <= 1) {
    state.closeWindow(windowId);
    return;
  }
  if (
    window.kind === "plot" &&
    editableFigureHasUnsavedEdits(state, window) &&
    !(await askConfirm(
      `Close "${window.title || "Untitled graph"}" without saving?`,
      "Changes to this editable figure will be lost. Use Save first to keep them.",
      "Close without saving",
      true,
    ))
  ) return;
  if (
    styledWindowCloseNeedsConfirm(state, window) &&
    !(await askConfirm(
      `Close "${displayedWindowTitle(window, state.datasets)}"?`,
      "This graph's styling (titles, error bars, axes, annotations) is not saved as a figure. Edit ▸ Undo restores the window; Save first to keep it in the Library.",
      "Close window",
      true,
    ))
  ) return;
  useApp.getState().closeWindow(windowId);
}
