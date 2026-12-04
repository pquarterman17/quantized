// The shapes slice (MAIN #27 — drawing shapes on plots): owns BOTH the
// `shapes` array itself (a `PlotView` field — see `lib/plotview.ts`, swapped
// per-window by the focused-window facade exactly like `annotations`) and
// the transient draw/select tool state, composed into the ONE useApp store
// instance the same way `./pointerTool` is (read that file's header first —
// same "kept tiny so it doesn't grow useApp.ts past its store-size ratchet
// pin" reasoning; useApp.ts is near its OWN pin, so this feature's state
// lives here instead of inline in useApp.ts's big field list). Unlike
// pointerTool.ts (which only adds the annotation EDIT actions — the
// `annotations` array itself lives directly on useApp.ts), this slice owns
// the whole `shapes` array + its actions, since there was no pre-existing
// home for it.
//
// `drawShapeKind`/`selectedShapeId` are transient tool state (like
// `selectedAnnotationId`) — NOT PlotView fields and NOT undo-recorded, NOT
// reset on window/dataset focus switch (ids come from idSeq's
// `nextPlotObjectId`, never reused, so a stale id simply matches nothing). The
// persistent `shapes` array itself participates in edit history.

import type { Annotation, Shape } from "../lib/types";
import { nextPlotObjectId } from "./idSeq";
import type { AppState } from "./useApp";

export interface ShapesSlice {
  /** Drawn shapes (MAIN #27). A `PlotView` field — swapped per-window,
   *  persists via `.dwk` (see `lib/plotview.ts`'s `sanitizeShapes`). */
  shapes: Shape[];
  /** Non-null while the shape-drawing MODE is active (dock flyout / Insert
   *  menu pick): the plot shows a crosshair + status hint, and a drag on
   *  the canvas creates a shape of this kind. `"textbox"` is not a `Shape`
   *  kind — it's handled by `useShapeDraw`, which creates an ANNOTATION
   *  with a default frame instead (MAIN #27's "one text system" decision).
   *  Cleared automatically once a shape/text-box is placed (auto-return to
   *  the pointer tool) or on Escape. */
  drawShapeKind: Shape["kind"] | "textbox" | null;
  setDrawShapeKind: (kind: Shape["kind"] | "textbox" | null) => void;
  /** The shape selected in pointer mode (click-select / drag-move /
   *  handle-reshape target); null = nothing selected. Transient, not
   *  window-scoped — see the module doc above. */
  selectedShapeId: string | null;
  setSelectedShapeId: (id: string | null) => void;
  /** Add a new shape (drag-to-draw commit); returns its id so a caller
   *  (e.g. immediately opening the object menu) can reference it. */
  addShape: (shape: Omit<Shape, "id">) => string;
  /** Commit a shape edit (drag-move, handle-drag reshape, right-click style
   *  change, pin to page/data) ONCE — the refLine/annotation "plugin-local
   *  live preview, store commits on release" pattern. No-op for an unknown
   *  id. */
  updateShape: (id: string, patch: Partial<Omit<Shape, "id">>) => void;
  removeShape: (id: string) => void;
  /** Inspector "Shapes" card bulk action. */
  clearShapes: () => void;
  /** Commit a cross-type Object Manager bulk edit as one undo step. */
  editPlotObjects: (
    label: string,
    annotations: Readonly<Record<string, Partial<Omit<Annotation, "id">>>>,
    shapes: Readonly<Record<string, Partial<Omit<Shape, "id">>>>,
  ) => void;
}

/** A many-point shape keeps `x1`..`y2` as its first and last point: an edit of the ends (a coordinate field) moves them in `pts` too. */
function syncEnds(sh: Shape, patch: Partial<Shape>): Shape {
  if (!sh.pts || patch.pts || !("x1" in patch || "y1" in patch || "x2" in patch || "y2" in patch)) return sh;
  const pts = sh.pts.map((p) => [...p] as [number, number]);
  pts[0] = [sh.x1, sh.y1];
  pts[pts.length - 1] = [sh.x2, sh.y2];
  return { ...sh, pts };
}

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** The word an undo label uses for a shape: an arrow is "arrow" (UX audit 8
 *  #9: "Undid add shape" for an arrow told the user nothing). */
const SHAPE_NOUN: Partial<Record<Shape["kind"], string>> = { rect: "rectangle" };

export function createShapesSlice(set: SliceSet, get: SliceGet): ShapesSlice {
  const noun = (id: string): string => {
    const kind = get().shapes.find((sh) => sh.id === id)?.kind;
    return kind ? (SHAPE_NOUN[kind] ?? kind) : "shape";
  };
  return {
    shapes: [],
    drawShapeKind: null,
    setDrawShapeKind: (drawShapeKind) => set({ drawShapeKind }),
    selectedShapeId: null,
    setSelectedShapeId: (selectedShapeId) => set({ selectedShapeId }),
    addShape: (shape) => {
      const id = nextPlotObjectId("shape");
      get().recordHistory(`add ${SHAPE_NOUN[shape.kind] ?? shape.kind}`);
      set((s) => ({ shapes: [...s.shapes, { ...shape, id }] }));
      return id;
    },
    updateShape: (id, patch) => {
      get().recordHistory(`edit ${noun(id)}`);
      set((s) => ({ shapes: s.shapes.map((sh) => (sh.id === id ? syncEnds({ ...sh, ...patch }, patch) : sh)) }));
    },
    removeShape: (id) => {
      get().recordHistory(`delete ${noun(id)}`);
      set((s) => ({ shapes: s.shapes.filter((sh) => sh.id !== id) }));
    },
    clearShapes: () => {
      get().recordHistory("clear shapes");
      set({ shapes: [], selectedShapeId: null });
    },
    editPlotObjects: (label, annotationPatches, shapePatches) => {
      if (!Object.keys(annotationPatches).length && !Object.keys(shapePatches).length) return;
      get().recordHistory(label);
      set((s) => ({
        annotations: s.annotations.map((a) =>
          annotationPatches[a.id] ? { ...a, ...annotationPatches[a.id] } : a,
        ),
        shapes: s.shapes.map((shape) =>
          shapePatches[shape.id] ? { ...shape, ...shapePatches[shape.id] } : shape,
        ),
      }));
    },
  };
}
