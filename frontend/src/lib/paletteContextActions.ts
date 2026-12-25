// GUI_INTERACTION #8's "Command Palette reuses the SAME entries" consumer:
// bridges the context-action registry (this file's own `contextActions` +
// `Stage/annotationShapeActions`) into the ⌘K Command Palette, so the active
// dataset / selected annotation / selected shape's actions are reachable
// without a mouse. Read at CALL time (palette-open, see CommandPalette.tsx's
// own effect) — non-reactive by design, the same snapshot discipline that
// module already uses for `menuCommands`.
//
// Two dataset actions normally open a Library row's own inline editor
// (Rename…/Add tag…) — there is no such row focused from the palette, so
// here they fall back to the modal `ParamDialog` (`askParams`) instead.
//
// Deliberately NOT covered yet:
//  - Folder actions: the store has no "active folder" concept today, so
//    there is no target to build.
//  - Worksheet column/row actions: their `ColumnMenuContext`/`RowMenuContext`
//    only exist inside a MOUNTED `WorksheetPane` (see worksheetMenuModel.ts),
//    not at the store level — nothing to read from `useApp.getState()` here.
// Both are future work for whenever those selections gain a store-level home.

import "../store/moreActionsWarm";
import {
  annotationActions,
  shapeActions,
  type AnnotationActionTarget,
  type ShapeActionTarget,
} from "../components/Stage/annotationShapeActions";
import { askParams } from "../components/overlays/ParamDialog";
import type { Action } from "../store/commands";
import { useApp } from "../store/useApp";
import { resolveLabel, runContextAction, type ContextAction, type DatasetActionTarget } from "./contextActions";
import { datasetActions } from "./datasetContextActions";
import { withQuickPlot } from "./quickPlotActions";

// Moved verbatim from lib/contextActions.ts (bundle diet slice 22): this
// bridge is its only caller, and it is already lazy.
/** One registry action → one ⌘K palette `Action`, or null when the entry
 *  doesn't apply: hidden/disabled entries are OMITTED (the palette has no
 *  greyed rows — a command you can't run shouldn't be findable). The same
 *  `runContextAction` routing means destructive entries keep their confirm
 *  step when launched from the palette. */
export function actionPaletteEntry<T>(
  a: ContextAction<T>,
  t: T,
  group: string,
  idPrefix: string,
): Action | null {
  if (a.hidden?.(t)) return null;
  if (a.enabled && !a.enabled(t)) return null;
  return {
    id: `${idPrefix}.${a.id}`,
    group,
    label: resolveLabel(a, t),
    danger: a.destructive || a.danger || undefined,
    run: () => runContextAction(a, t),
  };
}

function renameDatasetDialog(id: string, name: string): void {
  void askParams(`Rename "${name}"`, [{ key: "name", label: "Name", type: "text", default: name }], { confirmLabel: "Rename" }).then(
    (result) => {
      const next = result && String(result.name).trim();
      if (next) useApp.getState().renameDataset(id, next);
    },
  );
}

function addDatasetTagDialog(id: string, name: string): void {
  void askParams(`Add tag to "${name}"`, [{ key: "tag", label: "Tag", type: "text", default: "" }], { confirmLabel: "Add tag" }).then(
    (result) => {
      const tag = result && String(result.tag).trim();
      if (tag) useApp.getState().addDatasetTag(id, tag);
    },
  );
}

export function contextPaletteActions(): Action[] {
  const s = useApp.getState();
  const out: Action[] = [];

  const active = s.datasets.find((d) => d.id === s.activeId);
  if (active) {
    const idx = s.datasets.findIndex((d) => d.id === active.id);
    const target: DatasetActionTarget = {
      dataset: active,
      active: true,
      selected: s.selectedIds.includes(active.id),
      selectedIds: s.selectedIds,
      canMoveUp: idx > 0,
      canMoveDown: idx >= 0 && idx < s.datasets.length - 1,
      onRename: () => renameDatasetDialog(active.id, active.name),
      onAddTag: () => addDatasetTagDialog(active.id, active.name),
    };
    const group = `Active dataset — ${active.name}`;
    // withQuickPlot (review fix #3): datasetActions is the flat "every
    // dataset action" list, and this loop is its ONLY real consumer outside
    // its own definition -- the actual palette/flat-list assembly seam,
    // since contextActions.ts itself has no line-budget room to fold Quick
    // Plot in directly. actionPaletteEntry already omits a disabled/hidden
    // entry (the palette convention: no greyed rows), so an unrecognized
    // active dataset's Quick Plot is naturally absent, no extra filtering.
    for (const a of withQuickPlot(datasetActions)) {
      // These two act on the whole selection, so they are offered for one even when the active dataset is not in it.
      const bulk = a.id === "dataset.separate" || a.id === "dataset.applyCorrectionsSelected";
      const entry = actionPaletteEntry(a, bulk && s.selectedIds.length > 1 ? { ...target, selected: true } : target, group, "ctx.dataset");
      if (entry) out.push(entry);
    }
  }

  const annId = s.selectedAnnotationId;
  if (annId && s.annotations.some((a) => a.id === annId)) {
    const target: AnnotationActionTarget = { id: annId, conv: null };
    for (const a of annotationActions) {
      const entry = actionPaletteEntry(a, target, "Selected annotation", "ctx.annotation");
      if (entry) out.push(entry);
    }
  }

  const shapeId = s.selectedShapeId;
  if (shapeId && s.shapes.some((x) => x.id === shapeId)) {
    const target: ShapeActionTarget = { id: shapeId, conv: null };
    for (const a of shapeActions) {
      const entry = actionPaletteEntry(a, target, "Selected shape", "ctx.shape");
      if (entry) out.push(entry);
    }
  }

  return out;
}
