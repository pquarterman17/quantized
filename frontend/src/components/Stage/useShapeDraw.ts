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
// opens the box to type it in, at the click: you asked for a text box, you
// get a cursor ready to type.

import { useEffect, useMemo } from "react";

import { useEscapeSurface } from "../../lib/escapeStack";
import { listenEachDocument } from "../../lib/focusedDoc";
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

/** Where the armed text-box tool was pressed, in client pixels: the text is typed there. */
let pressAt: { x: number; y: number } | undefined;

/** A finished draw gesture. Auto-return to pointer (MAIN #27 spec): clears the mode AND flips the toolbar tool to "pointer" so the
 *  just-placed object is immediately selected + directly manipulable, not left stranded under whatever tool was active before drawing.
 *  `pin` is the category slot a statistics plot stands the object on (`lib/statNotePin`); the caller has already moved x into stored units. */
export function commitDrawn(
  kind: DrawShapeKind, x1: number, y1: number, x2: number, y2: number,
  extra?: Partial<Pick<Shape, "x3" | "y3" | "length" | "orient" | "pts">>, pin?: string,
): void {
  const st = useApp.getState();
  st.setDrawShapeKind(null);
  st.setPlotTool("pointer");
  const look = pin ? { pin } : undefined;
  if (kind === "textbox") {
    // Bug 4 fix: create the annotation ONLY after the text resolves non-BLANK (B3: the guarded pattern AnnotationsCard.tsx already uses),
    // so cancelling leaves no orphaned blank dot. Shared with PlotContextMenu's "Add text here…" (B4) via createAnnotationFromDialog; the
    // tool flip is part of the draw-commit gesture itself (B1's ruling), so `flipToPointer` is omitted. The helper loads with the object
    // menus (bundle diet slice 30), warmed once the text-box tool is armed. A statistics plot sizes the note itself (`pin`).
    const size = look ? {} : { size: textBoxSizeFor(st.plotTemplate) };
    withObjectMenus((m) => void m.createAnnotationFromDialog({ x: x1, y: y1, title: "Text box", at: pressAt, frame: DEFAULT_TEXTBOX_FRAME, ...size, ...(look ? { look } : {}) }));
    return;
  }
  st.setSelectedShapeId(st.addShape({ kind, x1, y1, x2, y2, ...extra, ...(look ? { look } : {}) }));
}

/** `block` says why the stage on screen takes no Insert tool (`shapeToolBlock`), read AFTER each render (it closes over
 *  values the caller derives later), or null. */
export function useShapeDraw(block: (kind: DrawShapeKind) => string | null = () => null): ShapeDrawResult {
  const drawShapeKind = useApp((s) => s.drawShapeKind);
  const setDrawShapeKind = useApp((s) => s.setDrawShapeKind);

  // Status-line hint while a mode is active — and ONLY while it is: when the
  // mode ends (a shape committed, Esc, another tool) the hint is withdrawn,
  // unless something has replaced it meanwhile (figures audit #15: "drag to
  // draw an arrow" stayed in the status bar after the arrow was drawn).
  useEffect(() => {
    if (!drawShapeKind || block(drawShapeKind)) return; // a refused tool has no hint: the gate below says why
    const hint = `${drawShapeKind === "textbox" ? "click to place a text box" : DRAW_HINTS[drawShapeKind] ? `drag to ${DRAW_HINTS[drawShapeKind]}` : "click its points, or drag freehand (a double-click or Enter ends it)"} — Esc cancels`;
    useApp.getState().setStatus(hint);
    return () => {
      if (useApp.getState().status === hint) useApp.getState().setStatus("");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `block` is a fresh closure each render, read on arming
  }, [drawShapeKind]);

  // Pass 30 U3: refuse an Insert tool on a stage that cannot take it (a multi-panel page, Stat, Polar...), with the
  // reason on the status line. After EVERY render: the stage can change under an armed tool (a window switch).
  useEffect(() => {
    const why = drawShapeKind ? block(drawShapeKind) : null;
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

  // A placed text box is typed through ./objectMenus: warm it
  // while the tool is armed, so the placement finds it loaded.
  useEffect(() => {
    if (drawShapeKind !== "textbox") return;
    preloadObjectMenus();
    pressAt = undefined;
    return listenEachDocument("pointerdown", (e) => void (pressAt = { x: (e as PointerEvent).clientX, y: (e as PointerEvent).clientY }), true);
  }, [drawShapeKind]);

  const shapeDraw = useMemo<NonNullable<BuildOptsArgs["shapeDraw"]> | null>(
    () => (drawShapeKind ? { drawKind: drawShapeKind, onDrawCommit: commitDrawn } : null),
    [drawShapeKind],
  );

  return { shapeDraw };
}
