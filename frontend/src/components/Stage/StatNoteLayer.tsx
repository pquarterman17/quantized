// The notes and drawn shapes over a statistics plot (the focused stage's flat plot). The plot's own objects (`annotations`, `shapes` of the
// store, the very ones the X-Y plot and the Origin import fill) are drawn by the X-Y plot's note and shape plugins over a map of the
// painted plot (`statNoteFrame`, `statNoteHost`): select, move, resize, double-click for the popup, right-click for the menu, Delete,
// and undo are the X-Y plot's, and the popups are the same two. A category axis keeps each object on its slot (`lib/statNotePin`).
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { FIGURE_MARK_ID, FIGURE_NOTE_ID, noteConvRaw, noteOnAxis, pinAt, pinShift, placeOnAxis, readPin, shapeConvRaw, shapeOnAxis, shiftNote, shiftShape, statAxisMap, unshiftAll } from "../../lib/statNotePin";
import { STAR_TEXT } from "../../lib/statPageMarks";
import type { Annotation, Shape } from "../../lib/types";
import { useApp } from "../../store/useApp";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";
import { loadObjectMenus } from "./objectMenusLoader";
import { statFigureItems } from "./useStatFigureMenu";
import { commitDrawn, type DrawShapeKind } from "./useShapeDraw";
import { cssVar, type StatDrawData, type StatPainted } from "./statRender";
import { hasFrame, noteFrame, noteSizePx, type NoteFrame } from "./statNoteFrame";
import { keepInside } from "./statNoteKeepInside";
import { mountNoteHost } from "./statNoteHost";
import { barCaps, barOver, liftLetters, linesOver } from "./statNoteClearCap";
import { inkedNote, inkedShape } from "../../lib/statNoteInk";
import { useAnnotationEdit } from "./useAnnotationEdit";
import { useShapeEdit } from "./useShapeEdit";
import { pxRatioOf } from "../../lib/ownDocument";

interface Props {
  hostRef: RefObject<HTMLDivElement | null>;
  data: StatDrawData | null;
  painted: StatPainted | null;
  theme: string;
  /** Set when a click on an object ends: the stage must not read the same click as a slot pick. */
  onObjectTouched: () => void;
  /** A page panel's own objects: drawn where the page put them, not editable, no menu. Absent = the window's (the store's). */
  fixed?: { annotations: readonly Annotation[]; shapes: readonly Shape[]; /** The x range the objects were written on (the layer's own): drawn as the same share of the plot's width on the slot axis. */ xLim?: readonly [number, number] };
  /** Entries a right-click on the empty plot adds to its menu (the significance-bracket tool's, on a group). */
  extraMenuItems?: (clientX: number, clientY: number) => ContextMenuItem[];
}

const lookWith = (look: Annotation["look"] | Shape["look"], pin: string) => ({ ...look, pin });

/** A significance star or "ns" an Origin page anchors at its centre: the page marks' own (`originStatMarks.starSet`). */
const isStar = (a: Annotation): boolean => (a.corner === "tc" || a.corner === "bc") && STAR_TEXT.test(a.text.trim());

/** The page's own objects that were never pinned: they were written for the axis as the page drew it, which is the axis now. */
function adoptable(o: { id: string; anchor?: string; look?: { pin?: string } }, prefix: string): boolean {
  return o.id.startsWith(prefix) && o.anchor !== "page" && !o.look?.pin;
}

export default function StatNoteLayer({ hostRef, data, painted, theme, onObjectTouched, fixed, extraMenuItems }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const storeNotes = useApp((s) => s.annotations);
  const storeShapes = useApp((s) => s.shapes);
  const xLim = useApp((s) => s.xLim);
  const frameOrWhy = noteFrame(data, painted);
  const frame: NoteFrame | null = hasFrame(frameOrWhy) ? frameOrWhy : null;
  const why = hasFrame(frameOrWhy) ? "" : frameOrWhy.why;
  // a page panel's objects were written on its layer's x axis, which is not the slot axis where the layer groups its boxes within one category
  const [axLo, axHi] = frame?.keys ? [frame.xVal(frame.rect.x), frame.xVal(frame.rect.x + frame.rect.w)] : [NaN, NaN];
  const [limLo, limHi] = fixed?.xLim ?? [NaN, NaN];
  const onAxis = useMemo(() => statAxisMap([limLo, limHi], [axLo, axHi]), [limLo, limHi, axLo, axHi]);
  // the page's significance stars are the stage's page marks (`statPageMarks`), drawn there where their boxes are proven: never also as notes
  const annotations = useMemo(() => {
    const own = (fixed?.annotations ?? storeNotes).filter((a) => !isStar(a)) as Annotation[];
    return onAxis ? own.map((a) => noteOnAxis(a, onAxis)) : own;
  }, [fixed?.annotations, storeNotes, onAxis]);
  const shapes = useMemo(() => {
    const own = (fixed?.shapes ?? storeShapes) as Shape[];
    return onAxis ? own.map((s) => shapeOnAxis(s, onAxis)) : own;
  }, [fixed?.shapes, storeShapes, onAxis]);
  const tool = useApp((s) => s.plotTool);
  const armed = useApp((s) => s.drawShapeKind);
  const updateAnnotation = useApp((s) => s.updateAnnotation);
  const updateShape = useApp((s) => s.updateShape);
  const selA = useApp((s) => s.selectedAnnotationId);
  const selS = useApp((s) => s.selectedShapeId);
  const aEdit = useAnnotationEdit(tool);
  const sEdit = useShapeEdit(tool);
  const [here, setHere] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const [hiddenCount, setHiddenCount] = useState(0);
  const live = useRef({ annotations, shapes }); // the objects as of this render, for the gesture callbacks
  live.current = { annotations, shapes };
  const touched = useRef(onObjectTouched);
  touched.current = onObjectTouched;

  // The page's own objects take their slots the first time the axis is drawn (not an edit: no undo step)
  useEffect(() => {
    if (!frame?.keys || fixed) return;
    const keys = frame.keys;
    // written for the layer's own x range (`xLim`), which is 0.5 to N + 0.5 only where the layer has one box per category: on any other range
    // (violins grouped within one category: 0.5 to 1.5) the object keeps its share of the plot's width on the slot axis, as a panel's do (`statAxisMap`)
    const at = xLim ? statAxisMap([xLim[0] ?? NaN, xLim[1] ?? NaN], [0.5, keys.length + 0.5]) : null;
    // outside the axis (a panel letter) and a text box centred on the axis (a typed axis title, `corner` "cc") belong to no slot
    // on another range the keys are not settled yet at the first frame (the labels load after it), so such an object stands on no slot: it keeps its share of the width
    const fix = (x: number, corner?: unknown): string => (corner === "cc" ? `0|mid:${keys.length}` : at || x < 0.5 || x > keys.length + 0.5 ? "0|-" : pinAt(x, keys, frame.xs));
    const notes = annotations.some((a) => adoptable(a, FIGURE_NOTE_ID));
    const marks = shapes.some((s) => adoptable(s, FIGURE_MARK_ID));
    if (!notes && !marks) return;
    useApp.setState((s) => ({
      annotations: notes ? s.annotations.map((a) => { if (!adoptable(a, FIGURE_NOTE_ID)) return a; const m = at ? noteOnAxis(a, at) : a; return { ...m, look: lookWith(m.look, fix(m.x, m.corner)) }; }) : s.annotations,
      shapes: marks ? s.shapes.map((o) => { if (!adoptable(o, FIGURE_MARK_ID)) return o; const m = at ? shapeOnAxis(o, at) : o; return { ...m, look: lookWith(m.look, fix(m.x1)) }; }) : s.shapes,
    }));
  }, [frame, annotations, shapes, xLim, fixed]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas || !frame || !painted) {
      canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
      setHiddenCount(0);
      return;
    }
    const keys = frame.keys;
    const notes = placeOnAxis(annotations, fixed ? null : keys, shiftNote, frame?.xs);
    const marks = placeOnAxis(shapes, fixed ? null : keys, shiftShape, frame?.xs);
    const caps = barCaps(data, marks.drawn);
    setHiddenCount(notes.hidden + marks.hidden);
    const shiftOf = (o: Annotation | Shape): number => (keys ? pinShift(o, keys, frame?.xs) ?? 0 : 0);
    // a moved object stands on the slot where its first point now is (a page-fixed one, outside the axis, keeps its place)
    const repin = (o: Annotation | Shape | undefined, drawnX: number): { pin: string; by: number } | null => {
      if (!keys || !o || o.anchor === "page" || readPin(o.look)?.at === 0) return null;
      const pin = pinAt(drawnX, keys, frame?.xs);
      return { pin, by: pinShift({ id: "", anchor: "data", look: { pin } }, keys, frame?.xs) ?? 0 };
    };
    const rawBy = (id: string, kind: "n" | "s"): number => {
      const o = kind === "n" ? live.current.annotations.find((n) => n.id === id) : live.current.shapes.find((n) => n.id === id);
      return o ? shiftOf(o) : 0;
    };
    const a = fixed ? null : aEdit.bridge;
    const s = fixed ? null : sEdit.bridge;
    const dpr = pxRatioOf(canvas);
    const stale = new AbortController();
    // an armed Insert tool: the gesture lands on the slot under its first point, stored in the even layout's units like "Add note here"
    const commit = (kind: DrawShapeKind, x1: number, y1: number, x2: number, y2: number, extra?: Parameters<typeof commitDrawn>[5]) => {
      touched.current();
      // a gesture starts inside the plot (over the axes, the captions and the titles nothing is drawn); the far end stays inside it too
      const r = frame.rect;
      if (frame.xPx(x1) < r.x || frame.xPx(x1) > r.x + r.w || frame.yPx(y1) < r.y || frame.yPx(y1) > r.y + r.h) return;
      const [cx, cy] = [(px: number) => Math.min(r.x + r.w, Math.max(r.x, px)), (py: number) => Math.min(r.y + r.h, Math.max(r.y, py))];
      if (kind !== "textbox" && !extra?.pts) { x2 = frame.xVal(cx(frame.xPx(x2))); y2 = frame.yVal(cy(frame.yPx(y2))); }
      const pin = keys ? pinAt(x1, keys, frame.xs) : undefined;
      const by = pin && keys ? pinShift({ id: "", anchor: "data", look: { pin } }, keys, frame.xs) ?? 0 : 0;
      const q = unshiftAll({ x1, x2, ...(extra?.x3 !== undefined ? { x3: extra.x3 } : {}), ...(extra?.pts ? { pts: extra.pts } : {}) }, by);
      commitDrawn(kind, q.x1, y1, q.x2, y2, { ...extra, ...(q.x3 !== undefined ? { x3: q.x3 } : {}), ...(q.pts ? { pts: q.pts } : {}) }, pin);
    };
    // letters over a bar clear the bar's cap by a gap in points (`statNoteClearCap`); the stack of letters over one bar keeps its order
    const inkC = cssVar("--text", "#e6e6e6");
    const inked = notes.drawn.map((n0) => { const n = inkedNote(n0, theme === "dark", inkC); return { n, size: n.size ?? noteSizePx(n, frame.tick) }; });
    const over = inked.map(({ n, size }) => (size ? barOver(n, caps) : null));
    const { ys } = liftLetters(frame, inked.flatMap(({ n, size }, i) => (over[i] ? [{ y: n.y, bar: over[i]!, sizePx: size!, others: linesOver(n, caps, over[i]!) }] : [])), frame.yVal(frame.rect.y));
    let k = 0;
    const lifted = inked.map(({ n, size }, i) => ({ n: over[i] ? { ...n, y: ys[k++]! } : n, size }));
    const mount = mountNoteHost({
      signal: stale.signal,
      ...(armed && !fixed ? { draw: { kind: armed, commit } } : {}),
      host, canvas, frame, w: painted.w, h: painted.h, dpr,
      ink: cssVar("--text", "#e6e6e6"), paper: cssVar("--axes-bg", "#fff"), accent: cssVar("--accent", "#8b5cf6"),
      annotations: lifted.map(({ n, size }) => {
        const m = size ? { ...n, size: size * dpr } : n;
        return keepInside(m, frame, painted.h, size ?? frame.title);
      }), shapes: marks.drawn.map((o) => inkedShape(o, theme === "dark", cssVar("--text", "#e6e6e6"))), // a size is in CSS px; the overlay draws in device px
      selectedAnnotation: selA, selectedShape: selS,
      annotationEdit: a && {
        ...a,
        onSelect: (id) => { if (id !== null) touched.current(); a.onSelect?.(id); },
        onMove: (id, x, y) => {
          const o = live.current.annotations.find((n) => n.id === id);
          const rp = repin(o, x);
          if (rp && o) updateAnnotation(id, { x: x - rp.by, y, look: { ...o.look, pin: rp.pin } });
          else a.onMove?.(id, x - (o ? shiftOf(o) : 0), y);
        },
        onResize: (id, size) => a.onResize?.(id, size / dpr),
        // "Pin to page / data" and the popup convert through the DRAWN place; the stored x is that place less the slot's move
        onEditText: (id, conv, at) => a.onEditText?.(id, conv && noteConvRaw(conv, rawBy(id, "n")), at),
        onContextMenu: (id, cx, cy, conv) => a.onContextMenu?.(id, cx, cy, noteConvRaw(conv, rawBy(id, "n"))),
      },
      shapeEdit: s && {
        ...s,
        onSelect: (id) => { if (id !== null) touched.current(); s.onSelect?.(id); },
        onMove: (id, x1, y1, x2, y2, arm) => {
          const o = live.current.shapes.find((n) => n.id === id);
          const rp = repin(o, x1);
          if (rp && o) {
            updateShape(id, { x1: x1 - rp.by, y1, x2: x2 - rp.by, y2, ...(arm ? { x3: (arm as { x3: number }).x3 - rp.by, y3: (arm as { y3: number }).y3 } : {}), look: { ...o.look, pin: rp.pin } });
            return;
          }
          const by = o ? shiftOf(o) : 0;
          s.onMove?.(id, x1 - by, y1, x2 - by, y2, arm && { ...arm, x3: (arm as { x3: number }).x3 - by } as typeof arm);
        },
        onOpen: (id, conv) => s.onOpen?.(id, shapeConvRaw(conv, rawBy(id, "s"))),
        onContextMenu: (id, cx, cy, conv) => s.onContextMenu?.(id, cx, cy, shapeConvRaw(conv, rawBy(id, "s"))),
        onReshape: (id, patch) => {
          const o = live.current.shapes.find((n) => n.id === id);
          s.onReshape?.(id, unshiftAll(patch, o ? shiftOf(o) : 0));
        },
      },
    });
    return () => {
      stale.abort();
      void mount.then((m) => m?.dispose());
    };
  }, [hostRef, frame, painted, data, annotations, shapes, aEdit.bridge, sEdit.bridge, selA, selS, theme, fixed, armed, updateAnnotation, updateShape]);

  // right-click on the empty plot: "Add note here"
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !frame || tool !== "pointer" || fixed) return;
    const onMenu = (e: MouseEvent) => {
      const b = host.getBoundingClientRect();
      const [x, y] = [e.clientX - b.left, e.clientY - b.top];
      const r = frame.rect;
      if (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) return;
      e.preventDefault();
      setHere({ x: e.clientX, y: e.clientY, dx: frame.xVal(x), dy: frame.yVal(y) });
    };
    host.addEventListener("contextmenu", onMenu);
    return () => host.removeEventListener("contextmenu", onMenu);
  }, [hostRef, frame, tool, fixed]);

  const line = why && (annotations.length > 0 || shapes.length > 0) ? why
    : hiddenCount > 0 ? `${hiddenCount} note${hiddenCount === 1 ? "" : "s"} or shape${hiddenCount === 1 ? "" : "s"} not drawn: the category they were written for is not on the axis` : "";

  const addHere = () => {
    if (!here || !frame) return;
    const look = frame.keys ? { pin: pinAt(here.dx, frame.keys, frame.xs) } : undefined;
    const by = look && frame.keys ? pinShift({ id: "", anchor: "data", look }, frame.keys, frame.xs) ?? 0 : 0; // boxes at their own places: stored in the even layout's units
    void loadObjectMenus().then((m) => m.createAnnotationFromDialog({ x: here.dx - by, y: here.dy, title: "Add note", at: { x: here.x, y: here.y }, flipToPointer: true, ...(look ? { look } : {}) }));
  };

  return (
    <>
      {(annotations.length > 0 || shapes.length > 0 || (armed && !fixed)) && ( // a plot with no objects keeps the one canvas it always had (until a tool is armed)
        <canvas ref={canvasRef} data-testid="stat-note-canvas" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
      )}
      {line && <div data-testid="stat-notes-note" role="note" style={{ position: "absolute", left: 16, bottom: 2, fontSize: 10, fontStyle: "italic", color: "var(--text-dim)", pointerEvents: "none" }}>{line}</div>}
      {aEdit.menu && <ContextMenu x={aEdit.menu.x} y={aEdit.menu.y} items={aEdit.menu.items} help={{ label: "annotations", query: "text box" }} onClose={aEdit.closeMenu} />}
      {sEdit.menu && <ContextMenu x={sEdit.menu.x} y={sEdit.menu.y} items={sEdit.menu.items} help={{ label: "shapes", query: "draw a" }} onClose={sEdit.closeMenu} />}
      {here && (
        <ContextMenu
          x={here.x}
          y={here.y}
          items={[{ label: "Add note here…", run: addHere }, ...(extraMenuItems?.(here.x, here.y) ?? []), { separator: true }, ...statFigureItems(data !== null)]}
          help={{ label: "annotations", query: "text box" }}
          onClose={() => setHere(null)}
        />
      )}
    </>
  );
}
