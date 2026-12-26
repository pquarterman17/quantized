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
import { requestDatasetRemoval, requestLibraryDelete } from "./datasetRemoval";
import { sheetBlockOps } from "./editTargets";
import type { StoreGet } from "./exportActive";
import { onLoadFailure, runLazy } from "./runLazy";
import { isElement } from "./ownDocument";
import { watchDocuments, focusedDoc } from "./focusedDoc";

export type DeleteTarget =
  | { kind: "cells" }
  | { kind: "note"; id: string }
  | { kind: "shape"; id: string }
  | { kind: "refused"; what: string; hint: string }
  | { kind: "datasets"; ids: string[] }
  | { kind: "container"; item: "folder" | "workbook"; id: string }
  | { kind: "none" };

type State = ReturnType<StoreGet>;

const LIBRARY = ".qzk-library,.qzk-library-workspace";
/** Menus, palettes and dialogs run commands; touching one is not "moving to another surface". */
const TRANSIENT = '[role="menu"],[role="menubar"],[role="dialog"],[role="listbox"],[role="combobox"]';

/** True once the user's last pointer-down or focus (outside a menu) was inside the Library. Starts false. */
let libraryLast = false;
function note(ev: Event): void {
  const t = ev.target;
  if (isElement(t) && !t.closest(TRANSIENT)) libraryLast = t.closest(LIBRARY) !== null;
}
if (typeof document !== "undefined") {
  watchDocuments((doc, added) => {
    for (const type of ["pointerdown", "focusin"]) {
      if (added) doc.addEventListener(type, note, true);
      else doc.removeEventListener(type, note, true);
    }
  });
}

/** Is the keyboard focus (or, when a menu holds it, the last surface worked in) in the Library? */
function inLibrary(): boolean {
  const doc = focusedDoc(); // the window the user is working in
  const a = doc.activeElement;
  if (isElement(a) && !a.closest(TRANSIENT) && a !== doc.body) return a.closest(LIBRARY) !== null;
  return libraryLast;
}

/** `foreign`: the key was pressed on a control outside the Library, so it is not about the Library. */
export function deleteTarget(s: State, foreign = false): DeleteTarget {
  if (sheetBlockOps()) return { kind: "cells" };
  const ids = s.selectedIds.length ? s.selectedIds : s.activeId ? [s.activeId] : [];
  if (!inLibrary()) {
    const noteId = s.selectedAnnotationId && s.annotations.some((a) => a.id === s.selectedAnnotationId) ? s.selectedAnnotationId : null;
    const shapeId = !noteId && s.selectedShapeId && s.shapes.some((x) => x.id === s.selectedShapeId) ? s.selectedShapeId : null;
    if (s.plotTool === "pointer") {
      if (noteId) return { kind: "note", id: noteId };
      if (shapeId) return { kind: "shape", id: shapeId };
      const { sel, onCanvas } = usePlotSelection.getState();
      if (sel && onCanvas) return { kind: "refused", what: sel.kind === "series" ? "a curve" : sel.kind === "legend" ? "the legend" : "an axis", hint: "it cannot be deleted; hide it from the Format panel instead" };
    } else if (noteId || shapeId) {
      // The selection is not drawn while another tool is active, so it is not what the user sees: never read as "the dataset".
      return { kind: "refused", what: noteId ? "a note" : "a shape", hint: "the Pointer tool is not active; switch to it to delete it" };
    }
  }
  if (foreign) return { kind: "none" };
  // A folder, workbook or result selected in the Library is what Delete is about, never the plotted dataset behind it.
  const sel = s.librarySelection;
  if (sel) return sel.kind === "folder" || sel.kind === "workbook" ? { kind: "container", item: sel.kind, id: sel.id } : { kind: "none" };
  return ids.length ? { kind: "datasets", ids } : { kind: "none" };
}

const refusal = (what: string, hint: string) => `${what[0].toUpperCase()}${what.slice(1)} is selected: nothing was removed (${hint})`;

export function deleteLabel(t: DeleteTarget): string {
  if (t.kind === "cells") return "Clear selected cells";
  if (t.kind === "note" || t.kind === "shape") return `Delete selected ${t.kind}`;
  if (t.kind === "refused") return `Delete ${t.what} (not available)`;
  if (t.kind === "none") return "Delete";
  if (t.kind === "container") return `Delete ${t.item}`;
  return t.ids.length === 1 ? "Delete 1 dataset" : `Delete ${t.ids.length} datasets`;
}

export function deleteDisabledReason(t: DeleteTarget): string | undefined {
  if (t.kind === "refused") return refusal(t.what, t.hint);
  return t.kind === "none" ? "Nothing selected to delete" : undefined;
}

/** Where the user sees a plot object or cells selected: a graph or worksheet, and the Format panel, which names
 *  the selected object. */
const SHOWS_SELECTION = "[data-work-surface],.qzk-inspector";

/** The Delete KEY (UX-022). It acts only where the user can see what it would remove: in the
 *  Library, or on a graph / worksheet / the Format panel for the object or cells selected there (never a
 *  dataset). With focus anywhere else, <body> included, it removes nothing. Edit > Delete is unchanged. */
export function deleteByKey(s: State, foreign = false): void {
  const a = focusedDoc().activeElement;
  if (a?.closest(LIBRARY)) return deleteSelection(s, foreign);
  if (a?.closest(SHOWS_SELECTION) && deleteTarget(s, true).kind !== "none") return deleteSelection(s, true);
  s.setStatus("Delete: nothing was removed (select items in the Library, or an object on the graph)");
}

/** Run the Delete the user asked for. */
export function deleteSelection(s: State, foreign = false): void {
  const t = deleteTarget(s, foreign);
  if (t.kind === "cells") return sheetBlockOps()?.clearBlock();
  if (t.kind === "note" || t.kind === "shape") {
    void runLazy("Loading…", () => import("../components/Stage/annotationShapeActions")).then((m) => {
      if (t.kind === "note") m.annotationDeleteAction.run({ id: t.id, conv: null });
      else m.shapeDeleteAction.run({ id: t.id, conv: null });
    }, onLoadFailure);
    return;
  }
  if (t.kind === "refused") return s.setStatus(refusal(t.what, t.hint));
  if (t.kind === "datasets") requestDatasetRemoval(t.ids);
  if (t.kind === "container") requestLibraryDelete({ kind: t.item, id: t.id });
}
