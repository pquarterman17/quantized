// The annotation geometry, split out of lib/uplotOverlays.ts (bundle diet
// slice 32, `plans/BUNDLE_HEADROOM.md`): where an annotation's dot and label
// land on the canvas, the page/data anchor conversions, the font helpers and
// the text-box frame defaults. Only the annotation drawing and editing chunk
// (lib/uplotAnnotations.ts), the shape editor (lib/uplotShapes.ts) and the
// Inspector's annotation card reach any of it, so none of it belongs in the
// entry chunk. `clampAnnotationSize` (the store's `updateAnnotation` clamps with
// it) stays in lib/uplotOverlays.ts.
import type uPlot from "uplot";
import { canvasToOverCss } from "./annotationHit";
import { canvasToView } from "./uplotTurnView";
import { spanAst } from "./richSpans";
import { richLines } from "./richSpansEdit";
import { richLabelAst, type RichNode } from "./richtext";
import { measureRich } from "./richtextCanvas";
import { cornerRows, type CornerRow } from "./annotationCorner";
import { crowds, distinctNotes, partNote, sameNote } from "./noteApart";
import { readNoteLook } from "./objectLookRead";
import { noteRatio } from "./originTextSize";
import { cornerFrac, notePivot, noteRotation } from "./noteRotate";
import { offsetLayout } from "./noteOffset";
import { annotationFont, annotationRichFont, fontFamily, fontPx } from "./annotationFont";
import { keepInFrame, startsIn, settleBox, type Box } from "./noteKeepInFrame";
import { OVER_LIFT, annotationLabelX, labelOver } from "./annotationSide";
import type { Annotation, Shape } from "./types";

export { annotationFont, annotationRichFont, fontFamily, fontPx };
export { annotationLabelX, clampAnnotationLabelX } from "./annotationSide";

/** Clamp a fraction to [0, 1] — the shared clamp every page-anchor helper
 *  below uses (same convention as `plotview.ts`'s `legendXYOrNull`). */
function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** PAGE-anchor conversion (MAIN #21): a CANVAS pixel -> the fraction
 *  `Annotation.anchor:"page"` stores, clamped into [0, 1] so an off-canvas
 *  or margin-placed dot still converts to a valid page position. Degenerate
 *  (zero/negative) canvas dims return `{0, 0}` rather than dividing by zero.
 *  Pure — the exact inverse of `pageXYToCanvasPx` below (see
 *  `uplotOverlays.test.ts`'s round-trip test), which is what makes the
 *  data<->page toggle (`annotationAnchorConversions`) safe to compute
 *  without a live canvas. */
export function canvasPxToPageXY(
  px: number,
  py: number,
  canvasW: number,
  canvasH: number,
): { x: number; y: number } {
  if (canvasW <= 0 || canvasH <= 0) return { x: 0, y: 0 };
  return { x: clamp01(px / canvasW), y: clamp01(py / canvasH) };
}

/** The inverse of `canvasPxToPageXY`: a page fraction -> its CANVAS pixel —
 *  `annotationLayout`'s page branch and the toggle conversion both use this
 *  same one implementation so draw and hit-test never disagree (the same
 *  "one geometry source" discipline this file's header describes). */
export function pageXYToCanvasPx(
  page: { x: number; y: number },
  canvasW: number,
  canvasH: number,
): { x: number; y: number } {
  return { x: page.x * canvasW, y: page.y * canvasH };
}

/** A page anchor's canvas pixel as the layout frame `u` has it: unchanged upright, through the view when `u` is the
 *  upright view of a turned plot. The one place a page-anchored annotation or shape meets the turn. */
export function pageViewPx(u: Pick<uPlot, "bbox"> & Partial<Pick<uPlot, "scales">>, p: { x: number; y: number }): { x: number; y: number } {
  return u.scales?.x?.ori === 1 ? canvasToView(u, p.x, p.y) : p;
}

/** Data (X on the X scale, Y on `yKey`) at a plot-area CSS point. X runs up the side of a turned plot, so it is read
 *  from the vertical offset there and Y from the horizontal one. */
export function overCssToData(u: Pick<uPlot, "posToVal"> & Partial<Pick<uPlot, "scales">>, css: { x: number; y: number }, yKey = "y"): { x: number; y: number } {
  const turned = u.scales?.x?.ori === 1;
  return { x: u.posToVal(turned ? css.y : css.x, "x"), y: u.posToVal(turned ? css.x : css.y, yKey) };
}

/** A data-anchored value that has no place on a LOG axis: zero or negative. uPlot clamps such a value to the axis edge, which
 *  stacked every note and line of an Origin page on the frame (XPS `Br_3d`, log Y); the object is not drawn instead (and is back
 *  when the scale goes back). A value merely outside the view keeps its place, off the plot, as on a linear axis. */
export function offLogScale(u: Partial<Pick<uPlot, "scales">>, key: string, v: number): boolean {
  return (u.scales?.[key]?.distr as number | undefined) === 3 && !(v > 0); // uPlot's log distribution
}

/** Whether any data-anchored point of a shape is off a log axis (`offLogScale`). */
export function shapeOffLog(
  u: Partial<Pick<uPlot, "scales">>,
  s: Pick<Shape, "x1" | "y1" | "x2" | "y2" | "x3" | "y3">,
): boolean {
  const ys: [number, number | undefined][] = [[s.y1, s.x1], [s.y2, s.x2], [s.y3 ?? 1, s.x3]];
  return ys.some(([y, x]) => offLogScale(u, "y", y) || (x !== undefined && offLogScale(u, "x", x)));
}

/** Clamp a page-anchor fraction so its CANVAS pixel stays `pad` px inside the
 *  canvas edges — the page-anchor analogue of the interactive plugin's
 *  `clampToCanvas` (data-anchor pad), expressed directly in fraction space so
 *  it needs no live uPlot instance. Degenerate (zero/negative) canvas dims
 *  skip the clamp (return the fraction unchanged) rather than dividing by
 *  zero — matching `canvasPxToPageXY`'s same-case fallback. */
export function clampPageXY(
  x: number,
  y: number,
  canvasW: number,
  canvasH: number,
  pad = 6,
): { x: number; y: number } {
  if (canvasW <= 0 || canvasH <= 0) return { x, y };
  const loX = pad / canvasW;
  const hiX = 1 - loX;
  const loY = pad / canvasH;
  const hiY = 1 - loY;
  return { x: Math.min(hiX, Math.max(loX, x)), y: Math.min(hiY, Math.max(loY, y)) };
}

/** Clamp a DATA-space (x, y) so the CANVAS pixel it resolves to stays `pad`
 *  px inside the canvas edges — the data-anchor analogue of `clampPageXY`
 *  above (which clamps PAGE fractions). Bug-hunt Bug 3: an unclamped
 *  data-anchor drag could commit off-canvas coords that become unreachable
 *  by a later click — only the Inspector's Shapes/Annotations-card delete
 *  could recover it. Originally a private closure inside annotationPlugin's
 *  `ready` hook (the dragged-dot commit); lifted to a shared top-level
 *  export so `uplotShapes.ts`'s data-anchor shape body-move AND
 *  handle-reshape drags reuse the SAME ONE clamp rather than reimplementing
 *  it. Degenerate (zero/negative) canvas dims skip the clamp (return x/y
 *  unchanged), matching `clampPageXY`'s same-case fallback. */
/** The part of a DOMRect the clamp reads. */
export type RectLike = { left: number; top: number; width: number };

export function clampToCanvas(
  u: Pick<uPlot, "valToPos" | "posToVal" | "ctx" | "root" | "over"> & Partial<Pick<uPlot, "scales">>,
  x: number,
  y: number,
  pad = 6,
  rects?: { root: RectLike; over: RectLike },
): { x: number; y: number } {
  const cw = u.ctx.canvas?.width ?? 0;
  const chh = u.ctx.canvas?.height ?? 0;
  if (cw <= 0 || chh <= 0) return { x, y };
  // A drag passes the rects it read at mousedown: selecting the object rebuilds the plot, which detaches this
  // instance, and a detached element reads as an all-zero rect (the plot-area offset would drop out).
  const rootRect = rects?.root ?? u.root.getBoundingClientRect();
  const overRect = rects?.over ?? u.over.getBoundingClientRect();
  const s = rootRect.width > 0 ? cw / rootRect.width : 1;
  // Each value is clamped along ITS scale's own canvas axis: X runs up the side of a turned plot (uPlot's `ori` 1).
  const one = (v: number, key: "x" | "y"): number => {
    const up = (u.scales?.[key]?.ori ?? (key === "x" ? 0 : 1)) === 1;
    const pos = Math.min(Math.max(u.valToPos(v, key, true), pad), (up ? chh : cw) - pad);
    return u.posToVal(pos / s - (up ? overRect.top - rootRect.top : overRect.left - rootRect.left), key);
  };
  return { x: one(x, "x"), y: one(y, "y") };
}

/** One annotation's on-canvas geometry — the SINGLE geometry implementation
 *  shared by the plain draw pass and the pointer-mode hit-test/selection
 *  outline (see `annotationHit.ts`'s header for why that matters). `tx`/`ty`
 *  are the exact `fillText` anchor point/baseline; `align` is the
 *  `ctx.textAlign` it was computed for. Null for a non-finite (x, y)
 *  annotation (skip, same as the draw loop always did). Mutates
 *  `u.ctx.font` (needed for `measureText`) — callers that also draw must
 *  re-read/re-set it afterward if they relied on a specific prior value. */
export interface AnnotationLayout {
  px: number;
  py: number;
  tx: number;
  ty: number;
  textWidth: number;
  align: "left" | "right";
  lineHeight: number;
  /** Parsed rich-text AST when `a.text` is valid `$...$` markup (GOTO #5
   *  syntax reused for annotations, MAIN #25); null for plain text OR
   *  invalid markup — the literal-fallback contract, same as titles/axis
   *  labels. `textWidth` above is ALWAYS measured against this same parse
   *  (via `measureRich` when rich, `ctx.measureText` when not), so the hit
   *  box and the draw pass can never disagree about what's "rich" or how
   *  wide it renders — raw `$...$` markup is longer than its rendered
   *  glyphs, so measuring the raw string would overhang the hit box. */
  rich: RichNode[] | null;
  /** A corner note (`Annotation.corner`): its measured lines. `px`/`py` is the box's top-left corner, `tx`/`ty` the
   *  first line's text origin and bottom baseline; absent for every other annotation. */
  rows?: CornerRow[];
  /** The font px this note is drawn at when it is not `a.size` (an imported note's own size, `noteLookPx`). */
  size?: number;
  /** The note's rotation in degrees (`Annotation.look.rot`, lib/noteRotate.ts); absent = upright. */
  rot?: number;
  pivot?: { x: number; y: number };
}

/** RUNTIME ONLY, never stored (so not a field of `Annotation`): the page's band scale on the copy of a note handed to one panel's plot
 *  (`lib/panelTextScale.ts`). A note with no size then draws at its base size times it, and an Origin note's floor shrinks the same way. */
export const bandScaleOf = (a: Annotation): number | undefined => (a as { bandScale?: number }).bandScale;

/** An imported Origin note's font px: FIXED (owner 2026-12-15, `lib/originTextSize.ts`), the plot's own note size times the note's ratio to Origin's tick
 *  size as stored (a 30 pt note beside 32 pt ticks is 30/32 of the plot's tick size), clamped; never a share of Origin's page. `undefined` for any other
 *  note, and for one whose size the user set (`a.size`). The page's band scale shrinks it as it shrinks the page's other text. */
export function noteLookPx(a: Annotation, baseFont: string): number | undefined {
  const ratio = noteRatio(readNoteLook(a.look));
  return a.size || ratio === undefined ? undefined : fontPx(baseFont) * (bandScaleOf(a) ?? 1) * ratio;
}

/** `l` with the note's rotation and the point it turns about (lib/noteRotate.ts) when it has one. */
const withRot = (l0: AnnotationLayout, a: Annotation, u: Partial<Pick<uPlot, "scales">>): AnnotationLayout => {
  const l = offsetLayout(l0, a); // a note whose text stands off its dot (lib/noteOffset.ts)
  const rot = noteRotation({ look: readNoteLook(a.look) }, u.scales?.x?.ori === 1);
  return rot ? { ...l, rot, pivot: notePivot(a.corner, annotationBox(l)) } : l;
};

type NotePlot = Pick<uPlot, "valToPos" | "ctx" | "bbox" | "scales">;

/** An imported corner note that crosses its plot frame, drawn moved back inside it (smaller only when it is larger than the frame): drawing only.
 *  `peers` (the plot's notes) and the panel's legend are what the moved note must not land on: it then goes beside them, or stays where Origin put
 *  it. The notes settle in list order, each clear of where the earlier ones stand NOW: two that leave one legend for the same side do not meet. */
export function annotationLayout(u: NotePlot, a: Annotation, baseFont: string, given?: readonly Annotation[]): AnnotationLayout | null {
  // `a` may be a copy of its peer (dragged, resized, scaled): it is found by id, as it is now
  const peers = given?.map((p) => (p.id === a.id ? a : p));
  const alone = settledLayout(u, a, baseFont);
  const raw = peers && a.id.startsWith("figann-") ? rawLayout(u, a, baseFont) : null;
  if (!peers || !alone || !raw) return alone;
  const fits = (l: AnnotationLayout, r: AnnotationLayout): boolean => r.px === l.px && r.py === l.py && r.size === l.size;
  if (fits(alone, raw) && !readNoteLook(a.look)?.pulled && !boxCrowds(u, a, alone, peers, baseFont)) return alone; // it fits its frame
  const notes = distinctNotes(peers);
  const at = notes.findIndex((p) => sameNote(p, a));
  if (at < 0) return alone; // not among its peers: nothing to stand beside
  const legends = legendBoxes(u);
  const free = notes.map((p) => settledLayout(u, p, baseFont));
  const boxes = free.map(boxOf);
  // the notes that stand where Origin put them; a pulled or crowding one among them makes room for the rest
  const rest = notes.map((p, i) => { const r = rawLayout(u, p, baseFont); return !!free[i] && !!r && fits(free[i], r); });
  const others = (n: number, of: (i: number) => boolean): Box[] => boxes.filter((b, i): b is Box => !!b && i !== n && of(i));
  const place = (n: number): AnnotationLayout | null => {
    const obstacles = [...others(n, () => true), ...legends];
    const l = settledLayout(u, notes[n], baseFont, obstacles);
    if (!l?.rows || !rest[n] || l.rot) return l;
    const box = annotationBox(l), met = others(n, (i) => rest[i]);
    if (!startsIn(box, u.bbox, l.size ?? 12)) return l; // off the frame: Origin's place, or out of view
    if (!readNoteLook(notes[n].look)?.pulled && !met.some((o) => crowds(box, o, l.size ?? fontPx(baseFont)))) return l;
    const move = partNote(box, u.bbox, met, obstacles);
    return move ? { ...l, px: l.px + move.dx, py: l.py + move.dy, tx: l.tx + move.dx, ty: l.ty + move.dy } : l;
  };
  for (let i = 0; i < at; i++) boxes[i] = boxOf(place(i));
  return place(at);
}

const boxOf = (l: AnnotationLayout | null): Box | null => (l?.rows ? annotationBox(l) : null);

/** `a`, laid out as `l`, runs a sliver into another imported note of the plot. */
const boxCrowds = (u: NotePlot, a: Annotation, l: AnnotationLayout, peers: readonly Annotation[], baseFont: string): boolean =>
  !!l.rows && distinctNotes(peers).some((p) => {
    if (sameNote(p, a)) return false;
    const o = boxOf(settledLayout(u, p, baseFont));
    return !!o && crowds(annotationBox(l), o, l.size ?? fontPx(baseFont));
  });

/** `annotationLayout` of one note among `obstacles` (none: only its frame counts). */
function settledLayout(u: NotePlot, a: Annotation, baseFont: string, obstacles?: readonly Box[]): AnnotationLayout | null {
  const l = rawLayout(u, a, baseFont);
  if (!l?.rows || !a.id.startsWith("figann-") || l.rot || a.corner === "cc" || a.size) return l;
  const px = l.size ?? fontPx(baseFont);
  const fit = keepInFrame(annotationBox(l), u.bbox, px);
  if (!fit) return l;
  const small = fit.k < 1 ? rawLayout(u, { ...a, size: Math.max(px * fit.k, 6) }, baseFont) : null;
  const moved = small ? shiftLayout(small, u.bbox) : { ...l, px: l.px + fit.dx, py: l.py + fit.dy, tx: l.tx + fit.dx, ty: l.ty + fit.dy };
  if (!obstacles) return moved;
  const box = annotationBox(moved);
  const at = settleBox(box, u.bbox, obstacles);
  if (!at) return l; // no place clear of the others: where Origin put it
  const dx = at.left - box.left, dy = at.top - box.top;
  return dx || dy ? { ...moved, px: moved.px + dx, py: moved.py + dy, tx: moved.tx + dx, ty: moved.ty + dy } : moved;
}

/** The legends (DOM) that stand over the plot area of `u`, in canvas px. */
function legendBoxes(u: NotePlot): Box[] {
  const out: Box[] = [];
  const root = (u as Partial<uPlot>).root;
  const over = (u as Partial<uPlot>).over;
  if (root && over) {
    const o = over.getBoundingClientRect();
    const k = o.width > 0 ? u.bbox.width / o.width : 1;
    // every legend standing over this plot area, also one of the panel laid over it (an inset layer)
    root.parentElement?.parentElement?.querySelectorAll(".qzk-spatial-legend").forEach((legend) => {
      const r = legend.getBoundingClientRect();
      if (r.width > 0 && r.right > o.left && r.left < o.right && r.bottom > o.top && r.top < o.bottom) out.push({ left: u.bbox.left + (r.left - o.left) * k, top: u.bbox.top + (r.top - o.top) * k, width: r.width * k, height: r.height * k });
    });
  }
  return out;
}

function shiftLayout(l: AnnotationLayout, frame: { left: number; top: number; width: number; height: number }): AnnotationLayout {
  const fit = keepInFrame(annotationBox(l), frame, l.size ?? 12);
  return fit ? { ...l, px: l.px + fit.dx, py: l.py + fit.dy, tx: l.tx + fit.dx, ty: l.ty + fit.dy } : l;
}

function rawLayout(
  u: Pick<uPlot, "valToPos" | "ctx" | "bbox" | "scales">,
  a: Annotation,
  baseFont: string,
): AnnotationLayout | null {
  if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) return null;
  // Label clamping bounds are the whole CANVAS, not the axes bbox: a dragged
  // annotation may legitimately live in the margins (Origin's model — owner
  // report 2026-07-11: dragging the "700 mT" label outside the axes box made
  // it vanish). Fall back to the bbox for stub contexts without a canvas —
  // also the PAGE anchor's own frame (MAIN #21: x/y are canvas fractions),
  // so it's computed unconditionally, not just inside the label-clamp step.
  const canvasW = u.ctx.canvas?.width ?? u.bbox.left + u.bbox.width;
  const canvasH = u.ctx.canvas?.height ?? u.bbox.top + u.bbox.height;
  // PAGE anchor (MAIN #21, Origin's page-text model): x/y are canvas
  // fractions, resize-stable — same one conversion `pageXYToCanvasPx` the
  // toggle-conversion helper below inverts, so draw/hit-test/toggle can
  // never disagree. DATA anchor (absent/"data", back-compat): x/y run
  // through valToPos exactly as before this field existed.
  const hasY2 = u.scales.y2 != null;
  const yScale = a.axis === 1 && hasY2 ? "y2" : "y";
  if (a.anchor !== "page" && (offLogScale(u, "x", a.x) || offLogScale(u, yScale, a.y))) return null;
  // A page anchor stays where it is on the page when the plot turns: `u` is the upright view then, so the canvas pixel goes through it.
  const { x: px, y: py } =
    a.anchor === "page"
      ? pageViewPx(u, pageXYToCanvasPx({ x: a.x, y: a.y }, canvasW, canvasH))
      : { x: u.valToPos(a.x, "x", true), y: u.valToPos(a.y, yScale, true) };
  const look = readNoteLook(a.look); // a damaged key is absent (lib/objectLookRead.ts)
  const size = a.size ?? noteLookPx(a, baseFont) ?? (bandScaleOf(a) ? fontPx(baseFont) * bandScaleOf(a)! : undefined);
  const font = annotationFont(baseFont, size, look);
  u.ctx.font = font;
  if (a.corner && a.text) {
    // A plain text box: the corner is the text's top-left, lines kept, never moved off the point (no label flip).
    const rows = cornerRows(u.ctx, a.text, annotationRichFont(baseFont, size, look), richLines(look?.rich, a.text));
    const lineHeight = fontPx(font) * 1.3;
    const textWidth = Math.max(...rows.map((r) => r.width));
    // F-365: a centre anchor names the box's top-centre ("tc") or bottom-centre ("bc") point; the box is moved to match.
    const [h, v] = cornerFrac(a.corner);
    const left = px - textWidth * h;
    const top = py - lineHeight * rows.length * v; // "cc" (F-665): the box's centre; "bl" "tr" "br" (F-1001): Origin's anchors 3, 7, 9
    return withRot({ px: left, py: top, tx: left, ty: top + lineHeight, textWidth, align: "left", lineHeight, rich: null, rows, size }, a, u);
  }
  // MAIN #25: `a.text` gets the SAME `$...$` micro-syntax as titles/axis
  // labels (GOTO #5) — richLabelAst is the one gate (hasMarkup fast-path +
  // parse + validate) every rich surface uses, so invalid markup falls back
  // to null (plain-text measurement/draw) exactly like the canvas/DOM/export
  // renderers already do.
  const spans = richLines(look?.rich, a.text);
  const rich = a.text ? (spans?.length === 1 ? spanAst(spans[0]) : richLabelAst(a.text)) : null;
  const textWidth = !a.text
    ? 0
    : rich
      ? measureRich(u.ctx, rich, annotationRichFont(baseFont, size, look))
      : u.ctx.measureText(a.text).width;
  const dotted = a.anchor !== "page" && a.dot !== false;
  const side = annotationLabelX(px, textWidth, 6, canvasW, dotted ? [u.bbox.left, u.bbox.left + u.bbox.width] : null);
  const { x: tx, align } = side;
  const lineHeight = fontPx(font) * 1.3;
  const ty = Math.max(py - 2 - (dotted && labelOver(px, side, textWidth, 6) ? OVER_LIFT : 0), lineHeight);
  return withRot({ px, py, tx, ty, textWidth, align, lineHeight, rich, size }, a, u);
}

/** The label's bounding box (canvas pixels), derived from its layout — used
 *  for the pointer-mode rect hit-test and the selection outline. Zero
 *  width/height for an empty-text annotation (the dot-only case). */
export function annotationBox(l: AnnotationLayout): { left: number; top: number; width: number; height: number } {
  return {
    left: l.align === "left" ? l.tx : l.tx - l.textWidth,
    top: l.ty - l.lineHeight,
    width: l.textWidth,
    height: l.lineHeight * (l.rows?.length ?? 1),
  };
}

/** Draw text annotations (a small dot + label) pinned at data coordinates,
 *  clipped to the plot area so off-screen labels don't bleed into the axes.
 *  A mark tagged `axis: 1` (an Origin double-Y apply's upper-layer marks —
 *  see `originFigureAnnotations`) plots against the SECONDARY (y2) scale
 *  instead of the primary one, but only when this plot actually has a y2
 *  scale — a y2-tagged mark surviving onto a single-axis plot (e.g. after
 *  y2Keys was cleared) falls back to the primary scale rather than reading
 *  `u.scales.y2` as undefined.
 *
 *  `ctx.textAlign` is set explicitly on every draw (never left implicit):
 *  uPlot's own axis-label pass (`setFontStyle` in uPlot.esm.js) writes
 *  `textAlign`/`textBaseline` straight onto the shared canvas context with no
 *  save/restore, and never resets them before firing "draw" hooks — so
 *  whichever axis it drew LAST (typically the left Y-axis, which right-
 *  aligns its tick labels) leaves `textAlign: "right"` resident. An unset
 *  `textAlign` here silently inherited that, so `fillText(text, px + 6, …)`
 *  anchored the label's RIGHT edge at `px + 6` instead of its left — the
 *  label was drawn BEHIND its dot (extending leftward), not after it. For any
 *  mark sitting near a panel's left edge (Origin authors habitually pin these
 *  little curve labels bottom-left, and a multi-panel spread's per-layer
 *  marks are typically that same near-the-axis position in every panel) the
 *  label then ran into the y-axis title/tick-label gutter in a single plot,
 *  or clean off the edge of its own (separately canvased) panel in a
 *  multi-panel spread — invisible, not merely crowded. Confirmed against the
 *  live-COM oracle render of PNR.opj's `1p5mT`/`700mT` figures (Book15/
 *  Book14): the decoded mark position already matches where Origin itself
 *  puts the label (bottom-left, deliberately overlapping its own tick-label
 *  row) — the position was never wrong, only which direction the text grew
 *  from it.
 *
 *  MAIN #18 (pointer tool direct manipulation): `opts.interactive` composes
 *  select/drag-move/corner-handle-resize/double-click-edit/right-click-menu
 *  INTO this same plugin, rather than a second plugin that also draws — the
 *  drawing and the dragging must share ONE live-override, or the dragged
 *  annotation's dot+label (drawn here) and its selection outline (also drawn
 *  here) would read from two different positions mid-gesture. Same
 *  capture-phase-mousedown-beats-box-zoom + commit-once-on-release pattern as
 *  `refLinePlugin` above and `uplotAnchors.ts`'s anchorEditPlugin (read that
 *  file's header for the full reasoning) — the difference from refLinePlugin
 *  is annotations need BOTH a point hit-test (the dot) and a rect hit-test
 *  (the label extents), so the actual hit-testing lives in `annotationHit.ts`. */
export interface AnnotationEditOpts {
  /** Non-null id draws a selection outline + resize handle for that ONE
   *  annotation. */
  selectedId?: string | null;
  /** Wires the mouse handlers below; false/absent keeps this plugin exactly
   *  as before (every non-pointer tool — plain draw, no listeners). */
  interactive?: boolean;
  /** Selection outline + resize-handle colour — the design-token accent, not
   *  the plain annotation ink colour, so a selected object visibly stands
   *  out (defaults to `color` when omitted). */
  selectColor?: string;
  /** A text box's default fill: the plot background token (`axesBg`). */
  paperColor?: string;
  /** The plot's background is dark: imported black follows the ink (`lib/statNoteInk`; the screen only). */
  dark?: boolean;
  onSelect?: (id: string | null) => void;
  onMove?: (id: string, x: number, y: number) => void;
  onResize?: (id: string, size: number) => void;
  /** A double-click on a note: types it in place, or (`at.alt`) opens its popup. `conv` is the data<->page conversion of its current place (see onContextMenu); `at.box` is where the note is drawn, in client px. */
  onEditText?: (id: string, conv?: { toPage: { x: number; y: number }; toData: { x: number; y: number } }, at?: { box: { left: number; top: number; width: number; height: number }; alt: boolean }) => void;
  /** `conv` (MAIN #21) is the hit annotation's data<->page anchor conversion,
   *  precomputed at menu-open time from its CURRENT on-canvas position (see
   *  `annotationAnchorConversions`) — the menu builder (React side) has no
   *  live uPlot instance of its own, so it can't compute this itself. Staled
   *  by any pan/zoom, but the menu already closes on scroll/zoom, so that's
   *  never observable. */
  onContextMenu?: (
    id: string,
    clientX: number,
    clientY: number,
    conv: { toPage: { x: number; y: number }; toData: { x: number; y: number } },
  ) => void;
  /** Double-click on EMPTY canvas — reset the zoom through the store (clears
   *  committed axis limits, which uPlot's internal dblclick-autoscale can't). */
  onResetView?: () => void;
}

/** The data<->page anchor conversion for ONE annotation (MAIN #21), computed
 *  from its CURRENT on-canvas position regardless of its CURRENT anchor —
 *  `toPage` is what its coords would become on a data->page toggle (canvas
 *  px divided by canvas dims, `canvasPxToPageXY`); `toData` is the reverse
 *  (canvas px -> CSS px relative to `over` via `canvasToOverCss` ->
 *  `u.posToVal`, on the SAME y scale (`y`/`y2`) `annotationLayout` resolved
 *  `a.axis` against). The object-menu toggle (`useAnnotationEdit.openMenu`)
 *  picks whichever of the two matches the requested direction, so the
 *  label's on-screen position never jumps when the anchor flips. Exported
 *  for its own round-trip unit test (data -> page -> data lands back at the
 *  original coords within float tolerance). */
export function annotationAnchorConversions(
  u: Pick<uPlot, "ctx" | "posToVal" | "scales" | "root" | "over">,
  a: Annotation,
  layout: Pick<AnnotationLayout, "px" | "py">,
): { toPage: { x: number; y: number }; toData: { x: number; y: number } } {
  const canvasW = u.ctx.canvas?.width ?? 0;
  const canvasH = u.ctx.canvas?.height ?? 0;
  const toPage = canvasPxToPageXY(layout.px, layout.py, canvasW, canvasH);
  const rootRect = u.root.getBoundingClientRect();
  const overRect = u.over.getBoundingClientRect();
  const overCss = canvasToOverCss({ x: layout.px, y: layout.py }, { width: canvasW, height: canvasH }, rootRect, overRect);
  const hasY2 = u.scales.y2 != null;
  const yScale = a.axis === 1 && hasY2 ? "y2" : "y";
  const toData = overCssToData(u, overCss, yScale);
  return { toPage, toData };
}

/** Default frame padding (CSS px, every side) when `frame.pad` is absent —
 *  MAIN #27's "text box". */
export const DEFAULT_FRAME_PAD = 4;

export function resolveFrameOpacity(frame: NonNullable<Annotation["frame"]>): number {
  return frame.opacity ?? 1;
}
export function resolveFrameStroke(frame: NonNullable<Annotation["frame"]>, inkColor: string): string {
  return frame.stroke ?? inkColor;
}
/** Default fill = the plot's own PAPER (axes background token), behind ink
 *  text and an ink border — the export's white card with a black border on
 *  every theme. It used to default to the stroke (= the ink), so a dark
 *  canvas drew light text on a near-white box (audit #11). */
export function resolveFrameFill(frame: NonNullable<Annotation["frame"]>, paperColor: string): string {
  return frame.fill ?? paperColor;
}
