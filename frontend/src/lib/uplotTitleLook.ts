// What the canvas title drawing (`uplotRichLabels`) does for a title's look (`lib/titleLook.ts`): the band a turned or hidden axis
// title takes, the turned draw, the plot title's DOM style and its drag. A lazy module, split out of the plugin for its size.

import type uPlot from "uplot";

import { cssFamily } from "./annotationFont";
import { centredRoom } from "./axisTitleFit";
import type { RichNode } from "./richtext";
import { flatText, spanAst } from "./richSpans";
import { ASCENT_EM, DESCENT_EM, drawRich, measureRich, measureRichBox, type RichFont } from "./richtextCanvas";
import { onLoadFailure, runLazy } from "./runLazy";
import { defaultRot, lookOf } from "./titleLook";
import { turnedBox } from "./titleLookCss";
import type { AxisKey, AxisLabelStyle, AxisLabelStyles } from "./types";
import { ownerDoc } from "./ownDocument";

const KEYS: readonly AxisKey[] = ["x", "y", "y2"];

/** `family` of a title's font: its own family first, the plot's own behind it. */
export const familyOf = (own: string | undefined, plot: string): string => (own ? `${cssFamily(own)}, ${plot}` : plot);


/** The CSS weight of a title: regular as the export and Origin draw it, bold once "Bold" is ticked. */
export const weightOf = (st: AxisLabelStyle | undefined, plot: string): string => (st?.bold ? "700" : lookOf(st).family ? "400" : plot);

/** The angle a title is drawn at, degrees counter-clockwise: its own, else the axis'. */
export const rotOf = (axis: AxisKey, style: AxisLabelStyle | undefined): number => lookOf(style).rot ?? defaultRot(axis);

let probe: CanvasRenderingContext2D | null | undefined;
/** A canvas context only for measuring (the plot's own is not there before the first draw); null where there is no canvas. */
function measurer(): CanvasRenderingContext2D | null {
  if (probe === undefined) {
    try {
      probe = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    } catch {
      probe = null;
    }
  }
  return probe;
}

const TURNED_FLOOR = 0.45; // about 6 px of a 14 px title: small, but whole

/** Before uPlot lays out: a hidden title (nothing to draw in a band the plugin owns) gives its band back, and a title turned off
 *  its axis' own angle widens the band to what it takes. An axis nobody gave a look keeps uPlot's band as it was. */
export function fitTitleBands(opts: uPlot.Options, asts: (RichNode[] | null | undefined)[], styles: AxisLabelStyles, drawn: Partial<Record<AxisKey, boolean>>, font: Omit<RichFont, "px">, px: number): void {
  KEYS.forEach((key, i) => {
    const axis = opts.axes?.[i];
    if (!axis || !drawn[key]) return;
    const ast = asts[i];
    if (!ast?.length) {
      delete axis.label; // nothing is drawn here: the band goes to the plot
      return;
    }
    const st = styles[key];
    const look = lookOf(st);
    const side = Number(axis.side ?? (i === 0 ? 2 : 3));
    // A turned plot's titles run along lengths they were not written for, and a formatted one is not wrapped: it is made smaller to stay on the canvas.
    const long = opts.scales?.x?.ori === 1 && look.rot === undefined && st?.size === undefined && typeof axis.labelFont === "string";
    const ctx = look.rot === undefined && !look.rich && !long ? null : measurer();
    if (!ctx) return;
    const f: RichFont = { ...font, px: st?.size ?? px, family: familyOf(look.family, font.family), weight: weightOf(st, font.weight ?? "400"), italic: st?.italic };
    ctx.save();
    const m = measureRichBox(ctx, ast, f); // a run set larger than the title makes its line taller
    // the angle of the side it stands on, not the upright plot's
    const box = turnedBox(m.width, Math.max(f.px, m.ascent + m.descent), look.rot ?? (side % 2 === 0 ? 0 : 90));
    ctx.restore();
    if (long) {
      const flat = side % 2 === 0;
      const k = Math.max(TURNED_FLOOR, centredRoom(opts.axes ?? [], flat ? opts.width : opts.height, flat) / m.width);
      if (k < 1) axis.labelFont = String(axis.labelFont).replace(/([\d.]+)px/, (_s, v: string) => `${Math.floor(Number(v) * k * 10) / 10}px`);
    }
    if (look.rot === undefined && !look.rich) return;
    const need = (side % 2 === 0 ? box.h : box.w) - px;
    if (need > 0) axis.labelSize = (axis.labelSize ?? 30) + Math.ceil(need);
  });
}

export interface Turned { cx: number; cy: number; w: number; h: number }

/** Draw `ast` turned `deg` degrees about the centre of the band it takes (device px in, CSS px out for the grab box).
 *  `lpos` is the band's inner edge, `mid` the centre of the plot area along the axis. */
export function drawTurned(ctx: CanvasRenderingContext2D, ast: RichNode[], font: RichFont, color: string, deg: number, side: number, lpos: number, mid: [number, number], move: [number, number], pxr: number): Turned {
  const box = turnedBox(measureRich(ctx, ast, font), font.px, deg);
  const half = (side % 2 === 1 ? box.w : box.h) / 2;
  const cx = side % 2 === 1 ? lpos + (side === 3 ? -half : half) + move[0] * pxr : mid[0] + move[0] * pxr;
  const cy = side % 2 === 1 ? mid[1] + move[1] * pxr : lpos + (side === 0 ? -half : half) + move[1] * pxr;
  ctx.translate(cx, cy);
  ctx.rotate((-deg * Math.PI) / 180);
  drawRich(ctx, ast, 0, ((ASCENT_EM - DESCENT_EM) / 2) * font.px, font, color, "center");
  return { cx: cx / pxr, cy: cy / pxr, w: box.w / pxr, h: box.h / pxr };
}

/** The plot title's DOM element styled by its look: family, colour, alignment, dragged offset. `left` / `right` are the plot
 *  area's edges in CSS px (a left-aligned title starts at the plot, as the export's axes title does). */
export function styleTitleEl(el: HTMLElement, style: AxisLabelStyle | undefined, plotFamily: string, left: number, right: number, place: boolean): void {
  const look = place ? lookOf(style) : { ...lookOf(style), al: undefined, dx: undefined, dy: undefined }; // a panel grid's titles take the font look only (the export too)
  el.style.fontFamily = look.family ? familyOf(look.family, plotFamily) : "";
  el.style.fontWeight = style?.bold ? "700" : look.family ? "400" : "";
  el.style.color = look.color ?? "";
  el.style.textAlign = look.al === "l" ? "left" : look.al === "r" ? "right" : "";
  el.style.paddingLeft = look.al === "l" ? `${left}px` : "";
  el.style.paddingRight = look.al === "r" ? `${right}px` : "";
  el.style.transform = look.dx || look.dy ? `translate(${look.dx ?? 0}px, ${look.dy ?? 0}px)` : "";
}

const DRAG_MIN = 3; // px: a shorter move is a click

/** Pointer tool: drag the plot title (`.u-title`) with the left button. The title follows the pointer while dragged; on release
 *  the offset is written into the title's look in ONE undo step (`setTextFont`). */
export function enableTitleDrag(root: HTMLElement, getStyle: () => AxisLabelStyle | undefined): void {
  const el = root.querySelector<HTMLElement>(".u-title");
  if (!el) return;
  el.style.cursor = "move";
  el.addEventListener("mousedown", (e: MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const base = lookOf(getStyle());
    const at = (ev: MouseEvent): [number, number] => [(base.dx ?? 0) + ev.clientX - e.clientX, (base.dy ?? 0) + ev.clientY - e.clientY];
    const onMove = (ev: MouseEvent): void => {
      const [dx, dy] = at(ev);
      el.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const onUp = (ev: MouseEvent): void => {
      ownerDoc(el).removeEventListener("mousemove", onMove);
      ownerDoc(el).removeEventListener("mouseup", onUp);
      if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < DRAG_MIN) return;
      const [dx, dy] = at(ev);
      // Loaded at the drop: this module loads at app start, and a static link would pull the whole store into every plot's title drawing.
      void runLazy("Loading title drag…", () => import("../store/textFonts")).then(
        (m) => m.setTextFont("title", { look: { ...base, dx: Math.round(dx), dy: Math.round(dy) } }),
        onLoadFailure,
      );
    };
    ownerDoc(el).addEventListener("mousemove", onMove);
    ownerDoc(el).addEventListener("mouseup", onUp);
  });
}

/** The top X axis: at the top of the plot (Y2 is there on a turned one), or at the right of a turned plot. */
const isTopX = (a: uPlot.Axis): boolean => ((a.side as number | undefined) === 0 && a.scale !== "y2") || ((a.side as number | undefined) === 1 && a.scale === "x");

/** The top X axis' title: family, bold and italic of `styles.top` go to uPlot's own draw. A title with a colour of its own or an angle
 *  is drawn by `drawTopTitle` instead: its text is returned (uPlot's label is blanked, its band kept and widened to the turned box). */
export function styleTopTitle(opts: uPlot.Options, st: AxisLabelStyle | undefined, plotFamily: string, px: number): string | null {
  const axis = opts.axes?.find((a) => isTopX(a) && a.label);
  if (!axis || !st) return null;
  axis.labelFont = `${st.italic ? "italic " : ""}${weightOf(st, "400")} ${px}px ${familyOf(lookOf(st).family, plotFamily)}`;
  const look = lookOf(st);
  if (look.color === undefined && look.rot === undefined) return null;
  const text = typeof axis.label === "string" ? axis.label : null;
  if (!text) return null;
  axis.label = ""; // uPlot keeps the band (`label != null`) and draws nothing in it
  const right = (axis.side as number) === 1;
  const ctx = look.rot === undefined ? null : measurer();
  if (ctx) {
    ctx.save();
    const m = measureRichBox(ctx, [{ kind: "text", text, italic: !!st.italic }], { px, family: familyOf(look.family, plotFamily), weight: weightOf(st, "400"), italic: st.italic });
    ctx.restore();
    const box = turnedBox(m.width, Math.max(px, m.ascent + m.descent), look.rot ?? 0);
    const need = (right ? box.w : box.h) - px;
    if (need > 0) axis.labelSize = (axis.labelSize ?? 30) + Math.ceil(need);
  }
  return text;
}

/** Draw the top X axis' title `text` in its own colour and at its angle, about the centre of the band it takes outside the axis. */
export function drawTopTitle(u: uPlot, text: string, st: AxisLabelStyle, plotFamily: string, px: number, pxr: number): void {
  const idx = u.axes.findIndex((a) => isTopX(a) && a.label != null && (a as { _lpos?: number })._lpos != null);
  const axis = u.axes[idx] as (uPlot.Axis & { _lpos?: number }) | undefined;
  if (!axis || axis._lpos == null) return;
  const look = lookOf(st);
  const stroke = typeof axis.stroke === "function" ? axis.stroke(u, idx) : axis.stroke;
  const ink = look.color ?? (typeof stroke === "string" ? stroke : "#000");
  const side = (axis.side as number) === 1 ? 1 : 0;
  const lpos = Math.round((axis._lpos + (axis.labelGap ?? 0) * (side ? 1 : -1)) * pxr);
  const font = { px: px * pxr, family: familyOf(look.family, plotFamily), weight: weightOf(st, "400"), italic: st.italic };
  u.ctx.save();
  drawTurned(u.ctx, [{ kind: "text", text, italic: !!st.italic }], font, ink, look.rot ?? (side ? 270 : 0), side, lpos, [Math.round(u.bbox.left + u.bbox.width / 2), Math.round(u.bbox.top + u.bbox.height / 2)], [0, 0], pxr);
  u.ctx.restore();
}

/** `ast` as its span version when the style carries span tags for exactly this text, else `ast` as it was. */
export function withSpans(ast: RichNode[] | null | undefined, st: AxisLabelStyle | undefined): RichNode[] | null | undefined {
  const rich = lookOf(st).rich;
  const spans = rich && ast ? spanAst(rich) : null;
  return spans && flatText(spans) === flatText(ast!) ? spans : ast;
}
