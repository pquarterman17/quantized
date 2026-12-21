// The note popup's draft (plan item 56, P62 to P65) and what Apply writes: pure functions between an `Annotation` and the
// strings its fields hold, so the popup can be tested without rendering it. Sizes are typed in points; the store keeps CSS px
// (`size`, `frame.pad`) as it always did, and the line width in points (`look.bw`).
import { readNoteLook } from "../../../../lib/objectLookRead";
import { richLines, splitNoteSource } from "../../../../lib/richSpansEdit";
import type { Annotation } from "../../../../lib/types";

export const DEFAULT_NOTE_PT = 9; // the plot's note size, 12 px
const PX_PER_PT = 4 / 3;
const r2 = (n: number): number => Math.round(n * 100) / 100;
export const ptOfPx = (px: number): string => String(r2(px * 0.75));
export const pxOfPt = (pt: number): number => r2(pt * PX_PER_PT);
const num = (s: string): number | undefined => (s.trim() !== "" && Number.isFinite(Number(s)) ? Number(s) : undefined);

/** "Line" (no background) is a clear colour, not "none": an invalid canvas colour is ignored, and v0.46.0 would then fill the
 *  box with the text colour; a clear one draws no background there too. The export reads it as no background. */
export const CLEAR = "#00000000";

export type FrameKind = "none" | "line" | "fill";

export interface NoteDraft {
  text: string;
  sizePt: string;
  family: string;
  bold: boolean;
  italic: boolean;
  /** Absent = the plot's own text colour. */
  color: string | undefined;
  /** Degrees, counter-clockwise. */
  rot: string;
  frame: FrameKind;
  frameColor: string | undefined;
  widthPt: string;
  padPt: string;
  /** Absent = the plot's background. */
  bg: string | undefined;
  /** Percent. */
  opacity: string;
  pin: "data" | "page";
}

/** A note with lines (an imported text box) is typed with each break shown as `\n` and read back as a break. */
export const noteHasLines = (a: Pick<Annotation, "corner" | "text">): boolean => !!a.corner || /[\r\n]/.test(a.text);

export function draftFromNote(a: Annotation): NoteDraft {
  const f = a.frame;
  const look = readNoteLook(a.look) ?? {};
  const source = richLines(look.rich, a.text) ? look.rich! : a.text; // the text with its span tags while the tagged source is this text
  return {
    text: noteHasLines(a) ? source.replace(/\r?\n/g, "\\n") : source,
    sizePt: a.size ? ptOfPx(a.size) : look.pt && !look.fw ? String(look.pt) : String(DEFAULT_NOTE_PT),
    family: look.family ?? "",
    bold: !!look.b,
    italic: !!look.i,
    color: look.color,
    rot: String(look.rot ?? 0),
    frame: !f ? "none" : f.fill === CLEAR || f.fill === "none" ? "line" : "fill",
    frameColor: f?.stroke,
    widthPt: look.bw === undefined ? "0.75" : String(look.bw),
    padPt: ptOfPx(f?.pad ?? 4),
    bg: f?.fill && f.fill !== "none" && f.fill !== CLEAR ? f.fill : undefined,
    opacity: String(Math.round((f?.opacity ?? 1) * 100)),
    pin: a.anchor === "page" ? "page" : "data",
  };
}

const FRAME_KEYS: (keyof NoteDraft)[] = ["frame", "frameColor", "widthPt", "padPt", "bg", "opacity"];
const LOOK_KEYS: (keyof NoteDraft)[] = ["family", "bold", "italic", "color", "rot"];

/** What Apply writes: only the parts the user touched (an untouched popup writes nothing, and a field the popup shows as a default is
 *  not turned into a stored value). `conv` is the data<->page conversion of the note's current place; without it the pin is not changed. */
export function notePatch(
  a: Annotation,
  d: NoteDraft,
  touched: ReadonlySet<keyof NoteDraft>,
  conv?: { toPage: { x: number; y: number }; toData: { x: number; y: number } },
): Partial<Pick<Annotation, "x" | "y" | "text" | "size" | "anchor" | "frame" | "look">> {
  const out: Partial<Pick<Annotation, "x" | "y" | "text" | "size" | "anchor" | "frame" | "look">> = {};
  // The plain text goes to `text`, the span tags (colour / size / font / underline of a part) to `look.rich` beside it.
  const typed = touched.has("text") ? splitNoteSource(noteHasLines(a) ? d.text.replace(/\\n/g, "\n") : d.text) : null;
  if (typed) out.text = typed.text;
  const pt = num(d.sizePt);
  if (touched.has("sizePt") && pt !== undefined && pt > 0) out.size = Math.round(pt * PX_PER_PT);
  const touchedFrame = FRAME_KEYS.some((k) => touched.has(k));
  const hadRich = readNoteLook(a.look)?.rich !== undefined;
  if (LOOK_KEYS.some((k) => touched.has(k)) || touchedFrame || (typed && (typed.rich !== undefined || hadRich))) {
    const look: NonNullable<Annotation["look"]> = { ...readNoteLook(a.look) };
    if (typed) { if (typed.rich) look.rich = typed.rich; else delete look.rich; }
    if (touched.has("family")) { if (d.family) look.family = d.family; else delete look.family; }
    if (touched.has("bold")) { if (d.bold) look.b = true; else delete look.b; }
    if (touched.has("italic")) { if (d.italic) look.i = true; else delete look.i; }
    if (touched.has("color")) { if (d.color) look.color = d.color; else delete look.color; }
    if (touched.has("rot")) {
      const deg = num(d.rot);
      if (deg) look.rot = deg; else delete look.rot;
    }
    if (touchedFrame) {
      const w = num(d.widthPt);
      if (d.frame === "none") delete look.bw;
      else if (w !== undefined && w >= 0) look.bw = w;
      if (d.frame === "none") out.frame = undefined;
      else {
        const frame: NonNullable<Annotation["frame"]> = { ...a.frame };
        const padPt = num(d.padPt);
        if (padPt !== undefined && padPt >= 0) frame.pad = pxOfPt(padPt);
        if (d.frameColor) frame.stroke = d.frameColor; else delete frame.stroke;
        if (d.frame === "line") frame.fill = CLEAR;
        else if (d.bg) frame.fill = d.bg;
        else delete frame.fill;
        const pct = num(d.opacity);
        if (pct !== undefined && pct >= 0 && pct <= 100 && pct !== 100) frame.opacity = pct / 100; else delete frame.opacity;
        out.frame = frame;
      }
    }
    out.look = Object.keys(look).length ? look : undefined;
  }
  if (touched.has("pin") && conv && d.pin !== (a.anchor === "page" ? "page" : "data")) {
    Object.assign(out, d.pin === "page" ? { anchor: "page" as const, ...conv.toPage } : { anchor: "data" as const, ...conv.toData });
  }
  return out;
}
