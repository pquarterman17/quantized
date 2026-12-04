// Drag-to-draw a new shape / place a text box (MAIN #27) — wires the store's
// `drawShapeKind` mode to `lib/uplotShapes`' `shapesPlugin` draw bridge.
// Extracted out of PlotStage the same way `useAnnotationEdit` is (keep
// PlotStage under its line ceiling).
//
// "Text box" is NOT a `Shape` kind (MAIN #27's "one text system" decision —
// it rides the annotation's own anchor/size/drag, just with a frame): the
// plugin still captures the CLICK on this same gesture path (so it doesn't
// fall through to whatever tool is active), but this hook is what actually
// creates an ANNOTATION with a default frame at that point AND immediately
// opens the text dialog — discoverability: you asked for a text box, you
// get a cursor ready to type.

import { useEffect, useMemo } from "react";

import { useEscapeSurface } from "../../lib/escapeStack";
import type { BuildOptsArgs } from "../../lib/uplotOpts";
import type { Shape } from "../../lib/types";
import { resolveTemplate } from "../../lib/plotTemplates";
import { useApp } from "../../store/useApp";
import { preloadObjectMenus, withObjectMenus } from "./objectMenusLoader";
import { refusalMessage } from "./shapeToolGate";

export { shapeToolBlock } from "./shapeToolGate";

export type DrawShapeKind = Shape["kind"] | "textbox";

/** The status-line hint for each drawing mode (the house's transient-hint
 *  convention — see PlotToolbar's tool tooltips for the sibling pattern). */
const DRAW_HINTS: Partial<Record<DrawShapeKind, string>> = {
  arrow: "draw an arrow",
  line: "draw a line",
  rect: "draw a rectangle",
  ellipse: "draw an ellipse",
  angle: "draw its first arm, then move the second",
  scalebar: "draw a scale bar",
  polyline: "click its points (a double-click or Enter ends it)",
  polygon: "click its corners (a double-click or Enter closes it)",
  curve: "click the points the curve passes through (a double-click or Enter ends it)",
  freehand: "draw freehand",
};

/** A fresh text box's default frame — a faint solid-ish backing so it reads
 *  as "a box", not a bare label, the instant it lands (MAIN #27's flyout
 *  discoverability requirement). */
const DEFAULT_TEXTBOX_FRAME = { opacity: 0.9 };

/** A fresh text box's font size: the active template's axis-title size (its
 *  tick px + 2, see `uplotOpts.buildOpts`' `titlePx`), not the small
 *  tick-label default. Screen px; the view->override mappers convert to pt. */
export const textBoxSizeFor = (template: string): number => resolveTemplate(template).fontSize + 2;

export interface ShapeDrawResult {
  /** Pass straight through to <PlotViewport shapeDraw={...}>; null when no
   *  drawing mode is active. */
  shapeDraw: NonNullable<BuildOptsArgs["shapeDraw"]> | null;
}

/** `block` says why the stage on screen takes no Insert tool (`shapeToolBlock`), read AFTER each render (it closes over
 *  values the caller derives later), or null. */
export function useShapeDraw(block: () => string | null = () => null): ShapeDrawResult {
  const drawShapeKind = useApp((s) => s.drawShapeKind);
  const setDrawShapeKind = useApp((s) => s.setDrawShapeKind);
  const addShape = useApp((s) => s.addShape);
  const setSelectedShapeId = useApp((s) => s.setSelectedShapeId);
  const setPlotTool = useApp((s) => s.setPlotTool);

  // Status-line hint while a mode is active — and ONLY while it is: when the
  // mode ends (a shape committed, Esc, another tool) the hint is withdrawn,
  // unless something has replaced it meanwhile (figures audit #15: "drag to
  // draw an arrow" stayed in the status bar after the arrow was drawn).
  useEffect(() => {
    if (!drawShapeKind || block()) return; // a refused tool has no hint: the gate below says why
    const hint = `${drawShapeKind === "textbox" ? "click to place a text box" : (drawShapeKind === "polyline" || drawShapeKind === "polygon" || drawShapeKind === "curve") ? DRAW_HINTS[drawShapeKind] : `drag to ${DRAW_HINTS[drawShapeKind] ?? `read a ${drawShapeKind}`}`} — Esc cancels`;
    useApp.getState().setStatus(hint);
    return () => {
      if (useApp.getState().status === hint) useApp.getState().setStatus("");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `block` is a fresh closure each render, read on arming
  }, [drawShapeKind]);

  // Pass 30 U3: refuse an Insert tool on a stage that cannot take it (a multi-panel page, Stat, Polar...), with the
  // reason on the status line. After EVERY render: the stage can change under an armed tool (a window switch).
  useEffect(() => {
    const why = drawShapeKind ? block() : null;
    if (drawShapeKind && why) {
      setDrawShapeKind(null);
      useApp.getState().setStatus(refusalMessage(drawShapeKind, why));
    }
  });

  // Escape cancels the mode (mirrors useAnnotationEdit's Escape-deselect —
  // registered only while a mode IS active). Round 4: this was a bare
  // window-keydown listener that did not `preventDefault`, so it fired
  // alongside whatever else claimed the key; an armed draw mode is Stage
  // selection state, so it belongs in the `selection` layer.
  useEscapeSurface(
    "selection",
    () => {
      setDrawShapeKind(null);
      return true;
    },
    Boolean(drawShapeKind),
  );

  // A placed text box opens its text dialog through ./objectMenus: warm it
  // while the tool is armed, so the placement finds it loaded.
  useEffect(() => {
    if (drawShapeKind === "textbox") preloadObjectMenus();
  }, [drawShapeKind]);

  const shapeDraw = useMemo<NonNullable<BuildOptsArgs["shapeDraw"]> | null>(() => {
    if (!drawShapeKind) return null;
    return {
      drawKind: drawShapeKind,
      // Auto-return to pointer (MAIN #27 spec): clears the mode AND flips
      // the toolbar tool to "pointer" so the just-placed object is
      // immediately selected + directly manipulable (select/drag/resize),
      // not left stranded under whatever tool was active before drawing.
      onDrawCommit: (kind, x1, y1, x2, y2, extra) => {
        setDrawShapeKind(null);
        setPlotTool("pointer");
        if (kind === "textbox") {
          // Bug 4 fix: create the annotation ONLY after the dialog resolves
          // non-BLANK (B3: matches the guarded pattern AnnotationsCard.tsx
          // already uses — gate addAnnotation on non-empty TRIMMED text, not
          // just non-null, so an empty "Done" is treated the same as
          // Cancel). The previous synchronous addAnnotation(x1,y1,"")
          // committed a REAL annotation before the dialog even opened, so
          // cancelling left an orphaned blank dot behind (drawn
          // unconditionally, listed in AnnotationsCard, and persisted to
          // .dwk). Shared with PlotContextMenu's "Add text here…" (B4) via
          // createAnnotationFromDialog — `flipToPointer` is omitted here
          // because the tool was ALREADY flipped to "pointer" above,
          // synchronously, as part of the draw-commit gesture itself (B1's
          // ruling: unlike a right-click's cancellable menu pick, committing
          // a drag-drawn text box IS the commit — the tool flip isn't
          // conditioned on the dialog outcome).
          // The dialog helper loads with the object menus (bundle diet slice
          // 30), warmed below once the text-box tool is armed.
          const size = textBoxSizeFor(useApp.getState().plotTemplate);
          withObjectMenus((m) => void m.createAnnotationFromDialog({ x: x1, y: y1, title: "Text box", frame: DEFAULT_TEXTBOX_FRAME, size }));
          return;
        }
        const id = addShape({ kind, x1, y1, x2, y2, ...extra });
        setSelectedShapeId(id);
      },
      // a finished polyline, polygon, curve or freehand stroke (lib/uplotPolyShapes): one shape, one undo step
      onDrawPoly: (kind, pts) => {
        setDrawShapeKind(null);
        setPlotTool("pointer");
        setSelectedShapeId(addShape({ kind, x1: pts[0]![0], y1: pts[0]![1], x2: pts[pts.length - 1]![0], y2: pts[pts.length - 1]![1], pts }));
      },
    };
  }, [drawShapeKind, addShape, setSelectedShapeId, setPlotTool, setDrawShapeKind]);

  return { shapeDraw };
}
