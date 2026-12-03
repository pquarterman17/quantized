// What the Delete key and Edit > Delete act on: ONE resolver, so the key and the menu can never
// disagree (pass 30 W1: Delete with a note selected on the plot removed the whole DATASET and left
// the note). The rule, in order:
//   1. worksheet cells selected in the sheet the user last worked in -> clear them (the sheet's own op);
//   2. a plot object the user SEES selected (Pointer tool, still on the page) -> that object, unless the
//      user last worked in the Library, where the Library's selection is the one in front of them;
//   3. the Library's selected (else active) datasets.
// A text field never gets here (useGlobalShortcuts skips editing targets).
// What each plot object does: a note or shape is deleted (undoable); a curve, the legend or an axis has
// NO delete, so the key says so and removes nothing (it is never read as "delete the dataset").
// This module is lazy (loaded by the key via lib/originKeys and by the Edit command list), so the
// eager bundle carries only the one call that reaches it.

import { usePlotSelection } from "../store/plotSelection";
import { requestDatasetRemoval } from "./datasetRemoval";
import { sheetBlockOps } from "./editTargets";
import type { StoreGet } from "./exportActive";
import { onLoadFailure, runLazy } from "./runLazy";

export type DeleteTarget =
  | { kind: "cells" }
  | { kind: "note"; id: string }
  | { kind: "shape"; id: string }
  | { kind: "refused"; what: string }
  | { kind: "datasets"; ids: string[] }
  | { kind: "none" };

type State = ReturnType<StoreGet>;

const LIBRARY = ".qzk-library";
/** Menus, palettes and dialogs run commands; touching one is not "moving to another surface". */
const TRANSIENT = '[role="menu"],[role="menubar"],[role="dialog"],[role="listbox"],[role="combobox"]';

/** True once the user's last pointer-down or focus (outside a menu) was inside the Library. Starts false. */
let libraryLast = false;
function note(ev: Event): void {
  const t = ev.target;
  if (t instanceof Element && !t.closest(TRANSIENT)) libraryLast = t.closest(LIBRARY) !== null;
}
if (typeof document !== "undefined") {
  for (const type of ["pointerdown", "focusin"]) document.addEventListener(type, note, true);
}

/** Is the keyboard focus (or, when a menu holds it, the last surface worked in) in the Library? */
function inLibrary(): boolean {
  const a = document.activeElement;
  if (a instanceof Element && !a.closest(TRANSIENT) && a !== document.body) return a.closest(LIBRARY) !== null;
  return libraryLast;
}

export function deleteTarget(s: State): DeleteTarget {
  if (sheetBlockOps()) return { kind: "cells" };
  const ids = s.selectedIds.length ? s.selectedIds : s.activeId ? [s.activeId] : [];
  if (s.plotTool === "pointer" && !inLibrary()) {
    if (s.selectedAnnotationId && s.annotations.some((a) => a.id === s.selectedAnnotationId)) return { kind: "note", id: s.selectedAnnotationId };
    if (s.selectedShapeId && s.shapes.some((x) => x.id === s.selectedShapeId)) return { kind: "shape", id: s.selectedShapeId };
    const { sel, onCanvas } = usePlotSelection.getState();
    if (sel && onCanvas) return { kind: "refused", what: sel.kind === "series" ? "a curve" : sel.kind === "legend" ? "the legend" : "an axis" };
  }
  return ids.length ? { kind: "datasets", ids } : { kind: "none" };
}

const refusal = (what: string) => `${what[0].toUpperCase()}${what.slice(1)} is selected: it cannot be deleted. Nothing was removed (hide it from the Inspector instead)`;

export function deleteLabel(t: DeleteTarget): string {
  if (t.kind === "cells") return "Clear selected cells";
  if (t.kind === "note" || t.kind === "shape") return `Delete selected ${t.kind}`;
  if (t.kind === "refused") return `Delete ${t.what} (not available)`;
  if (t.kind === "none") return "Delete";
  return t.ids.length === 1 ? "Delete 1 dataset" : `Delete ${t.ids.length} datasets`;
}

export function deleteDisabledReason(t: DeleteTarget): string | undefined {
  if (t.kind === "refused") return refusal(t.what);
  return t.kind === "none" ? "Nothing selected to delete" : undefined;
}

/** Run the Delete the user asked for. */
export function deleteSelection(s: State): void {
  const t = deleteTarget(s);
  if (t.kind === "cells") return sheetBlockOps()?.clearBlock();
  if (t.kind === "note" || t.kind === "shape") {
    void runLazy("Loading…", () => import("../components/Stage/annotationShapeActions")).then((m) => {
      if (t.kind === "note") m.annotationDeleteAction.run({ id: t.id, conv: null });
      else m.shapeDeleteAction.run({ id: t.id, conv: null });
    }, onLoadFailure);
    return;
  }
  if (t.kind === "refused") return s.setStatus(refusal(t.what));
  if (t.kind === "datasets") requestDatasetRemoval(t.ids);
}
