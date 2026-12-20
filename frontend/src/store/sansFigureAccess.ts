// The store reads and the one write the small-angle window's "Open as figure" / "Add to report" make, kept
// here so the window's component files hold no imperative store snapshot (architecture.test.ts's
// getState()-in-render ratchet): the figure already made over a worksheet, the options a report figure is
// rendered with, and adding an editable figure as one undo step.

import type { FigureDocument } from "../lib/figureDocument";
import type { Dataset } from "../lib/types";
import { useApp } from "./useApp";

export function figureOver(datasetId: string): FigureDocument | undefined {
  return useApp.getState().editableFigures.find((f) => f.bindings.datasetId === datasetId);
}

export const editableFigureNames = (): string[] => useApp.getState().editableFigures.map((f) => f.name);

export const datasetById = (id: string): Dataset | undefined => useApp.getState().datasets.find((d) => d.id === id);

export function reportRenderOptions(): { defaultTrace: ReturnType<typeof useApp.getState>["defaultTrace"]; defaultLineWidth: number; staleFits: ReturnType<typeof useApp.getState>["staleFits"] } {
  const s = useApp.getState();
  return { defaultTrace: s.defaultTrace, defaultLineWidth: s.defaultLineWidth, staleFits: s.staleFits };
}

export function addEditableFigure(doc: FigureDocument, undoLabel: string): void {
  useApp.getState().recordHistory(undoLabel);
  useApp.setState((cur) => ({ editableFigures: [...cur.editableFigures, doc] }));
}
