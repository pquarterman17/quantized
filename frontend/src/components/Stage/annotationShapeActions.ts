// GUI_INTERACTION #8 residual: the annotation & shape OBJECT menus' fixed
// actions as context-action registry entries (lib/contextActions), so the
// right-click object menus (useAnnotationEdit / useShapeEdit), the ⌘K
// palette (lib/paletteContextActions) and the selection mini-toolbar
// (SelectionMiniToolbar) all run the SAME definitions. The parameterized
// pickers (Frame presets, stroke/fill swatches, opacity/width steps) stay
// hand-built in the hooks — pickers don't fit the registry's {id,label,run}
// shape (the same call made for plotMenu's colour/marker pickers when the
// registry first landed).
//
// The `conv` field on both targets is the canvas plugin's precomputed
// anchor conversion (data↔page coordinates for the pin toggle). Only a live
// right-click on the canvas can supply it — the plugin owns the uPlot
// instance the conversion needs. Palette / mini-toolbar callers pass
// `conv: null` and the pin toggle hides itself there.

import { clampAnnotationSize, MAX_ANNOTATION_SIZE, MIN_ANNOTATION_SIZE } from "../../lib/uplotOverlays";
import type { ShapeAnchorConversion } from "../../lib/uplotShapes";
import type { ContextAction } from "../../lib/contextActions";
import { resolveTemplate } from "../../lib/plotTemplates";
import type { Annotation } from "../../lib/types";
import { parseScaleBarInput, scalebarEnd, scalebarGeometry } from "../../lib/annotationMeasure";
import { isMeasureKind } from "../../lib/shapeMeasureFields";
import { useApp } from "../../store/useApp";
import { askParams } from "../overlays/ParamDialog";
import { askAnnotationText } from "../../store/annotationTextDialog";
import { openFigureDialog } from "../../store/figureDialogs";
import { typeNewText, type NewText, type TypeAt } from "../../store/inPlaceNewText";
import { toast } from "../../store/toasts";
import { asOneEditStep } from "../../store/undoStep";

/** The corner-handle drag's step size for the object menu's Size +/− entries
 *  (a discrete click, unlike the drag's continuous px-to-size mapping). */
export const MENU_SIZE_STEP = 2;
/** The base annotation font size (uplotOpts' default tick px) — used only as
 *  the STARTING point for a "Size +/-" click on an annotation that has no
 *  explicit `size` yet. */
export const DEFAULT_ANNOTATION_SIZE = 12;

// ── annotation registry ─────────────────────────────────────────────────

export interface AnnotationConv {
  toPage: { x: number; y: number };
  toData: { x: number; y: number };
}

export interface AnnotationActionTarget {
  id: string;
  conv: AnnotationConv | null;
}

const getAnnotation = (id: string) => useApp.getState().annotations.find((x) => x.id === id);

/** MAIN #25: RichLabelInput-backed text editor (Ω palette, `$...$` syntax).
 *  Exported so `useAnnotationEdit`'s canvas bridge (double-click a label)
 *  keeps calling the same editor the registry entry runs. */
export function editAnnotationText(id: string): void {
  const a = getAnnotation(id);
  // The editor is one line (an <input> drops line breaks), so a note with lines is edited with each break shown as
  // a typed `\n` and read back as a break: Done on an untouched note never flattens it.
  const lines = !!a && (!!a.corner || /[\r\n]/.test(a.text));
  const initial = lines ? a.text.replace(/\r?\n/g, "\\n") : (a?.text ?? "");
  void askAnnotationText("Edit annotation text", initial).then((v) => {
    if (v != null) useApp.getState().updateAnnotation(id, { text: lines ? v.replace(/\\n/g, "\n") : v });
  });
}

function bumpAnnotationSize(id: string, delta: number): void {
  const a = getAnnotation(id);
  useApp
    .getState()
    .updateAnnotation(id, { size: clampAnnotationSize((a?.size ?? DEFAULT_ANNOTATION_SIZE) + delta) });
}

export interface CreateAnnotationFromDialogOptions {
  /** Data-coordinate placement (already converted by the caller — see
   *  PlotContextMenu's hitTest / useShapeDraw's onDrawCommit args). */
  x: number;
  y: number;
  /** Dialog header (e.g. "Add text", "Text box"); the name of the box typed in. */
  title: string;
  /** Where the click was, in client pixels: the text is typed there, in place. Absent (a caller with no place on
   *  the screen): the dialog asks. */
  at?: TypeAt;
  /** Seed text for the dialog. Defaults to "" — every current call site
   *  creates fresh, unlike the "Edit text…" entry above. */
  initial?: string;
  /** Optional frame patch applied to the new annotation right after create
   *  (the "Text box" tool's default backing rect — PlotContextMenu's plain
   *  "Add text here…" entry passes none, so the label rides with no
   *  frame). */
  frame?: Annotation["frame"];
  /** Font size patch for the new annotation (text boxes default to the
   *  axis-title size rather than the small tick-label size). */
  size?: number;
  /** The new note's `look` (a statistics plot's slot pin, `lib/statNotePin.ts`). */
  look?: Annotation["look"];
  /** Flip the active plot tool to "pointer" once the annotation is created,
   *  so it is immediately selected + directly manipulable (MAIN #27).
   *  Applied ONLY on a successful, non-blank create — never on cancel, and
   *  never on a blank "Done" (the B3 empty-text guard below runs first).
   *  Omit when the caller already flips the tool as part of the gesture
   *  itself — useShapeDraw's draw-commit flips to pointer synchronously
   *  BEFORE the dialog even opens, so it must NOT also flip here. */
  flipToPointer?: boolean;
}

/** Ask for the text (typed in place at `at`, else in the shared dialog), then create the annotation from
 *  its DATA position — the ONE place PlotContextMenu's "Add text here…" and
 *  useShapeDraw's "Text box" commit both create a manually-placed
 *  annotation, so the dialog -> guard -> create -> select sequence (and its
 *  bug fixes: B1's tool-flip timing, B3's blank-text guard) lives once.
 *
 *  Resolves the new annotation's id, or null when the dialog was cancelled
 *  or committed blank (matching AnnotationsCard.tsx's `text.trim()` guard —
 *  a blank "Done" creates nothing, same as Cancel: no annotation, no undo
 *  entry, no tool flip). */
export function createAnnotationFromDialog(opts: CreateAnnotationFromDialogOptions): Promise<string | null> {
  const { x, y, title, at, initial = "", frame, size, look, flipToPointer } = opts;
  const byDialog = (): Promise<NewText> => askAnnotationText(title, initial).then((text) => ({ text, more: false }));
  const graph = () => [useApp.getState().focusedWindowId, useApp.getState().activeId].join("|");
  const on = graph();
  // More… on an empty box: the dialog, which has the symbol palette.
  const asked = at ? typeNewText(at, title, { size, more: true, multiline: true }).then((r) => (r.more && !r.text ? byDialog() : r)) : byDialog();
  return asked.then(async ({ text: v, more }) => {
    const text = v?.trim() ?? "";
    if (!text) return null;
    const s = useApp.getState();
    if (at && graph() !== on) { // the box is not modal: a point of one graph means nothing on another
      toast(`“${text}” was not added: another graph came to the front.`, "info");
      return null;
    }
    // Plain text / text boxes carry no anchor dot (peak and point labels,
    // created elsewhere, keep it). One batch so create + patch is ONE undo step.
    const id = await s.withHistoryBatch("add annotation", async (token) => {
      const made = s.addAnnotation(x, y, text, token);
      s.updateAnnotation(made, { dot: false, ...(frame ? { frame } : {}), ...(size ? { size } : {}), ...(look ? { look } : {}) }, token);
      return made;
    });
    s.setSelectedAnnotationId(id);
    if (flipToPointer) s.setPlotTool("pointer");
    if (more) openFigureDialog({ kind: "note", id });
    return id;
  });
}

/** A fresh text box's default frame — a faint solid-ish backing so it reads
 *  as "a box", not a bare label, the instant it lands (MAIN #27's flyout
 *  discoverability requirement). */
const DEFAULT_TEXTBOX_FRAME = { opacity: 0.9 };

/** A fresh text box's font size: the active template's axis-title size (its
 *  tick px + 2, see `uplotOpts.buildOpts`' `titlePx`), not the small
 *  tick-label default. Screen px; the view->override mappers convert to pt. */
export const textBoxSizeFor = (template: string): number => resolveTemplate(template).fontSize + 2;

/** The text-box tool's click (useShapeDraw): type the text there, then create it (Bug 4: never an orphaned blank dot after a
 *  cancel). The tool flip is part of the draw gesture itself (B1's ruling), so `flipToPointer` is omitted. A statistics plot
 *  sizes the note itself (`pin`, the category slot it stands on). */
export function placeTextBox(x: number, y: number, at?: TypeAt, pin?: string): void {
  const own = pin ? { look: { pin } } : { size: textBoxSizeFor(useApp.getState().plotTemplate) };
  void createAnnotationFromDialog({ x, y, title: "Text box", at, frame: DEFAULT_TEXTBOX_FRAME, ...own });
}

/** Copy an annotation in place, with its look (anchor dot, frame, size, anchor,
 *  y2 axis, group) kept, as ONE undo step. Returns the new id. */
export function duplicateAnnotation(a: Annotation): string {
  return asOneEditStep(useApp.getState, "duplicate annotation", () => {
    const s = useApp.getState();
    const id = s.addAnnotation(a.x, a.y, a.text);
    const patch: Parameters<typeof s.updateAnnotation>[1] = {};
    if (a.dot !== undefined) patch.dot = a.dot;
    if (a.corner) patch.corner = /^(tc|bc|cc|tr|bl|br)$/.test(a.corner as string) ? a.corner : true;
    if (a.frame) patch.frame = { ...a.frame };
    if (a.size) patch.size = a.size;
    if (a.look) patch.look = { ...a.look }; // colour, font, rotation: a copy looks like its original
    if (a.anchor) patch.anchor = a.anchor;
    if (a.axis !== undefined) patch.axis = a.axis; // a y2-pinned label stays on y2
    if (a.groupId) patch.groupId = a.groupId;
    if (Object.keys(patch).length) s.updateAnnotation(id, patch);
    return id;
  });
}

export const annotationEditActions: ContextAction<AnnotationActionTarget>[] = [
  { id: "annotation.editText", label: "Edit text…", run: (t) => editAnnotationText(t.id) },
  // Audit 6 M: the anchor dot is opt-out per label (absent = shown).
  {
    id: "annotation.dotToggle",
    label: "Show anchor dot",
    // A corner note (an imported Origin text box) has no dot to show.
    hidden: (t) => !!getAnnotation(t.id)?.corner,
    checked: (t) => getAnnotation(t.id)?.dot !== false,
    // Re-enabling REMOVES the key (absent = shown): a stored `dot: true` would mean the
    // same but is not what a v0.34 file or the forward-compat gate expects.
    run: (t) => useApp.getState().updateAnnotation(t.id, { dot: getAnnotation(t.id)?.dot === false ? undefined : false }),
  },
  // MAIN #21: flip between "data" (moves with zoom/pan) and "page"
  // (canvas-fraction, resize-stable) anchoring, converting x/y IN PLACE from
  // the plugin's precomputed `conv` so the label doesn't jump on the toggle.
  {
    id: "annotation.pinToggle",
    label: "Pin to page", // a check: off = pinned to the data, following zoom
    checked: (t) => getAnnotation(t.id)?.anchor === "page",
    hidden: (t) => t.conv == null,
    run: (t) => {
      const a = getAnnotation(t.id);
      const conv = t.conv;
      if (!a || !conv) return;
      if (a.anchor === "page") {
        useApp.getState().updateAnnotation(t.id, { anchor: "data", x: conv.toData.x, y: conv.toData.y });
      } else {
        useApp.getState().updateAnnotation(t.id, { anchor: "page", x: conv.toPage.x, y: conv.toPage.y });
      }
    },
  },
];

export const annotationSizeActions: ContextAction<AnnotationActionTarget>[] = [
  {
    id: "annotation.sizeUp",
    label: "Size +",
    enabled: (t) => (getAnnotation(t.id)?.size ?? DEFAULT_ANNOTATION_SIZE) < MAX_ANNOTATION_SIZE,
    run: (t) => bumpAnnotationSize(t.id, MENU_SIZE_STEP),
  },
  {
    id: "annotation.sizeDown",
    label: "Size −",
    enabled: (t) => (getAnnotation(t.id)?.size ?? DEFAULT_ANNOTATION_SIZE) > MIN_ANNOTATION_SIZE,
    run: (t) => bumpAnnotationSize(t.id, -MENU_SIZE_STEP),
  },
];

export const annotationDeleteAction: ContextAction<AnnotationActionTarget> = {
  id: "annotation.delete",
  label: "Delete",
  danger: true, // red, but NO confirm — cheap to recreate (see ContextAction.danger)
  run: (t) => {
    const s = useApp.getState();
    s.removeAnnotation(t.id, true);
    s.setSelectedAnnotationId(null);
  },
};

/** Every annotation action, flat — palette / mini-toolbar consumers. */
export const annotationActions: ContextAction<AnnotationActionTarget>[] = [
  ...annotationEditActions,
  ...annotationSizeActions,
  annotationDeleteAction,
];

// ── shape registry ──────────────────────────────────────────────────────

export interface ShapeConv {
  toPage: ShapeAnchorConversion;
  toData: ShapeAnchorConversion;
}

export interface ShapeActionTarget {
  id: string;
  conv: ShapeConv | null;
}

const getShape = (id: string) => useApp.getState().shapes.find((x) => x.id === id);

const isKind = (t: ShapeActionTarget, kind: string) => getShape(t.id)?.kind === kind;

/** The measurement shapes' own menu entries: the slope triangle, an angle's arc, and a scale bar's
 *  length (typed with an optional unit, "200 nm") and direction. Each is one undo step. */
export const measureShapeActions: ContextAction<ShapeActionTarget>[] = [
  {
    id: "shape.slopeTriangle",
    label: "Slope triangle",
    hidden: (t) => !isKind(t, "slope"),
    checked: (t) => !!getShape(t.id)?.triangle,
    run: (t) => useApp.getState().updateShape(t.id, { triangle: getShape(t.id)?.triangle ? undefined : true }),
  },
  {
    id: "shape.angleArc",
    label: "Angle arc",
    hidden: (t) => !isKind(t, "angle"),
    checked: (t) => !!getShape(t.id)?.arc,
    run: (t) => useApp.getState().updateShape(t.id, { arc: getShape(t.id)?.arc ? undefined : true }),
  },
  {
    id: "shape.scaleBarLength",
    label: "Set length…",
    hidden: (t) => !isKind(t, "scalebar"),
    run: (t) => {
      const s = getShape(t.id);
      if (!s) return;
      const g = scalebarGeometry(s);
      void askParams("Scale bar length", [
        { key: "len", label: "Length in data units, with an optional unit", type: "text", default: s.text ?? String(g.length) },
      ], { confirmLabel: "Set" }).then((v) => {
        const parsed = parseScaleBarInput(String(v?.len ?? ""));
        if (!parsed) return;
        const [x2, y2] = scalebarEnd(s.x1, s.y1, g.orient, parsed.length);
        useApp.getState().updateShape(t.id, { length: parsed.length, x2, y2, text: parsed.text });
      });
    },
  },
  {
    id: "shape.scaleBarVertical",
    label: "Vertical",
    hidden: (t) => !isKind(t, "scalebar"),
    checked: (t) => getShape(t.id)?.orient === "v",
    run: (t) => {
      const s = getShape(t.id);
      if (!s) return;
      const g = scalebarGeometry(s);
      const orient: "h" | "v" = g.orient === "v" ? "h" : "v";
      const [x2, y2] = scalebarEnd(s.x1, s.y1, orient, g.length);
      useApp.getState().updateShape(t.id, { orient, length: g.length, x2, y2 });
    },
  },
];

export const shapeToggleActions: ContextAction<ShapeActionTarget>[] = [
  ...measureShapeActions,
  {
    id: "shape.dashed",
    label: "Dashed",
    checked: (t) => !!getShape(t.id)?.dash,
    run: (t) => useApp.getState().updateShape(t.id, { dash: !getShape(t.id)?.dash }),
  },
  // MAIN #27: same data↔page anchor flip as the annotation entry, converting
  // BOTH endpoints in place.
  {
    id: "shape.pinToggle",
    label: "Pin to page",
    checked: (t) => getShape(t.id)?.anchor === "page",
    hidden: (t) => t.conv == null || isMeasureKind(getShape(t.id)?.kind ?? ""), // measurements read data units
    run: (t) => {
      const s = getShape(t.id);
      const conv = t.conv;
      if (!s || !conv) return;
      if (s.anchor === "page") {
        useApp.getState().updateShape(t.id, { anchor: "data", ...conv.toData });
      } else {
        useApp.getState().updateShape(t.id, { anchor: "page", ...conv.toPage });
      }
    },
  },
];

export const shapeDeleteAction: ContextAction<ShapeActionTarget> = {
  id: "shape.delete",
  label: "Delete",
  danger: true,
  run: (t) => {
    const s = useApp.getState();
    s.removeShape(t.id, true);
    s.setSelectedShapeId(null);
  },
};

/** Every shape action, flat — palette / mini-toolbar consumers. */
export const shapeActions: ContextAction<ShapeActionTarget>[] = [...shapeToggleActions, shapeDeleteAction];
