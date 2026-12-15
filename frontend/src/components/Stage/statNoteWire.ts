// The notes and drawn shapes of a statistics plot on the export request (`stat_notes`, `calc/figure_stat_notes.py`). The plot is laid
// out once more on a detached canvas to get the map the screen uses (`statNoteFrame`): the figure therefore reads the same axes, the
// same slot keys and the same pins as the layer over the stage (`StatNoteLayer`), and a note whose category is not on the axis is left
// out of both. The axes the canvas drew are sent too (`stat_axes.domain`), so that the figure spans exactly the screen's axis.
import { liveViewOverrides } from "../../lib/figureViewOverrides";
import { readNoteLook } from "../../lib/objectLookRead";
import type { StatAxisSide, StatAxisView } from "../../lib/statAxisView";
import { noteOnAxis, placeOnAxis, shapeOnAxis, shiftNote, shiftShape, statAxisMap } from "../../lib/statNotePin";
import type { Annotation, Shape } from "../../lib/types";
import { barCaps, barOver, linesOver } from "./statNoteClearCap";
import { hasFrame, noteFrame, noteSizePx } from "./statNoteFrame";
import { draw, type StatDrawData } from "./statRender";

/** An axis the page set nothing on (`lib/statAxisView`). */
const NEUTRAL: StatAxisSide = { lim: null, reversed: false, scale: "linear", step: null, minor: 0, fmt: null, title: "", titleStyle: "", grid: null };

type OverrideView = ReturnType<Parameters<typeof liveViewOverrides>[0]>;

/** The notes and shapes as the X-Y plot's figure puts them on the wire: its own mapping (`viewOverrides`), over a view that holds nothing else. */
function wire(annotations: readonly Annotation[], shapes: readonly Shape[]): { annotations: object[]; shapes: object[] } {
  const view = {
    legendTitle: "", showLegend: false, legendPos: "auto", annotations, shapes, refLines: [], regionShades: [], xLim: null, yLim: null, y2Lim: null,
    showGrid: false, showAxisBox: true, xScale: "linear", yScale: "linear", xReversed: false, exchangeXY: false, insetMode: false,
  } as unknown as OverrideView;
  const out = liveViewOverrides(() => view);
  return { annotations: out?.annotations ?? [], shapes: out?.shapes ?? [] };
}

export interface StatNoteExport {
  notes: { annotations: object[]; shapes: object[] };
  /** The view with the drawn domains of the axes the notes stand in, whether or not the page set any axis settings. */
  axes: StatAxisView;
}

/** The note's size as a fraction of the plot's width, when the screen draws it at a size of its own (an imported note's point size over Origin's
 *  frame width, or a size the user dragged); the figure draws it at the same fraction of ITS plot (`calc.figure_stat_notes`). A plain note sends none. */
function sizeFrac(a: Annotation, plotW: number, tick: number): { size_frac?: number; size_title?: number } {
  if (plotW <= 0) return {};
  if (a.size) return { size_frac: a.size / plotW };
  const own = noteSizePx(a, 1); // an imported note is sized against the axis title: the figure takes the same share of ITS title size
  if (own) return { size_title: own };
  const look = readNoteLook(a.look);
  return look?.pt && look.fw ? { size_frac: Math.max(tick, (look.pt * plotW) / look.fw) / plotW } : {};
}

/** Null when there is nothing to draw, or the plot has no map (`noteFrame`). */
export function statNoteExport(
  data: StatDrawData | null, annotations: readonly Annotation[], shapes: readonly Shape[], axes: StatAxisView | undefined, raw = false, xLim?: readonly [number, number],
): StatNoteExport | null {
  if (!data || (!annotations.length && !shapes.length) || typeof document === "undefined") return null;
  const host = document.createElement("div");
  const painted = draw(document.createElement("canvas"), host, data);
  const frame = noteFrame(data, painted);
  if (!painted || !hasFrame(frame)) return null;
  // the categorical bar figure counts its slots from 0, every other figure from 1 (`calc.figure_categorical`)
  const zero = data.mode === "bar" ? -1 : 0;
  // a page panel's objects stand where the page put them (`raw`); the focused window's follow their category slots
  // (written on the layer's own x axis where it groups its boxes within one category: the same share of the plot's width on the slot axis, as the screen's `StatNoteLayer`)
  const onAxis = raw && frame.keys && xLim ? statAxisMap(xLim, [frame.xVal(frame.rect.x), frame.xVal(frame.rect.x + frame.rect.w)]) : null;
  const place = <T extends Annotation | Shape>(list: readonly T[], shift: (o: T, by: number) => T, map: (o: T, at: (x: number) => number) => T) =>
    raw ? (onAxis ? list.map((o) => map(o, onAxis)) : [...list]) : placeOnAxis(list, frame.keys, shift, frame.xs).drawn;
  const notes = place(annotations, shiftNote, noteOnAxis).map((a) => (zero && a.anchor !== "page" ? shiftNote(a, zero) : a));
  const marks = place(shapes, shiftShape, shapeOnAxis).map((s) => (zero && s.anchor !== "page" ? shiftShape(s, zero) : s));
  if (!notes.length && !marks.length) return null;
  const base = axes ?? { x: NEUTRAL, y: NEUTRAL, frame: null, tickPx: null, titlePx: null };
  const side = (which: "x" | "y") => {
    const a = painted.axes[which];
    return a && !base[which].domain ? { ...base[which], domain: a.domain } : base[which];
  };
  const finite = notes.filter((a) => Number.isFinite(a.x) && Number.isFinite(a.y)); // `viewOverrides` leaves the others out; the sizes stay aligned
  const w = wire(finite, marks);
  // a letter over a bar stays clear of that bar's cap: the figure raises it in points (`calc.figure_stat_note_lift`), the screen in px (`liftLetters`)
  const caps = barCaps(data, marks.map((s) => (zero && s.anchor !== "page" ? shiftShape(s, -zero) : s))); // the lines in the notes' own slot units
  const clear = (a: Annotation): { clear_cap?: number; clear_at?: number; clear_over?: number[]; clear_rise?: number } => {
    const at = zero && a.anchor !== "page" ? { ...a, x: a.x - zero } : a;
    const bar = barOver(at, caps);
    return bar === null ? {} : { clear_cap: bar.top, clear_at: (bar.lo + bar.hi) / 2, clear_over: linesOver(at, caps, bar), ...(bar.rise ? { clear_rise: bar.rise } : {}) };
  };
  return { notes: { ...w, annotations: w.annotations.map((a, i) => ({ ...a, ...sizeFrac(finite[i]!, painted.rect.w, frame.tick), ...clear(finite[i]!) })) }, axes: { ...base, x: side("x"), y: side("y") } };
}
