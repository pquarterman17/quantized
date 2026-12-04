// What the canvas title drawing (`uplotRichLabels`) does for a title's look (`lib/titleLook.ts`): the band a turned or hidden axis
// title takes, the turned draw, the plot title's DOM style and its drag. A lazy module, split out of the plugin for its size.

import type uPlot from "uplot";

import { cssFamily } from "./annotationFont";
import type { RichNode } from "./richtext";
import { flatText, spanAst } from "./richSpans";
import { ASCENT_EM, DESCENT_EM, drawRich, measureRich, measureRichBox, type RichFont } from "./richtextCanvas";
import { onLoadFailure, runLazy } from "./runLazy";
import { defaultRot, lookOf, turnedBox } from "./titleLook";
import type { AxisKey, AxisLabelStyle, AxisLabelStyles } from "./types";

const KEYS: readonly AxisKey[] = ["x", "y", "y2"];

/** `family` of a title's font: its own family first, the plot's own behind it. */
export const familyOf = (own: string | undefined, plot: string): string => (own ? `${cssFamily(own)}, ${plot}` : plot);

/** The CSS weight of a title. One with a font of its own is regular until "Bold" is ticked, as the export draws it: the plot's
 *  own 600 is full bold in a family without a semi-bold face, and the tick would change nothing. */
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
    const ctx = look.rot === undefined && !look.rich ? null : measurer();
    if (!ctx) return;
    const f: RichFont = { ...font, px: st?.size ?? px, family: familyOf(look.family, font.family), weight: weightOf(st, font.weight ?? "600"), italic: st?.italic };
    ctx.save();
    const m = measureRichBox(ctx, ast, f); // a run set larger than the title makes its line taller
    const box = turnedBox(m.width, Math.max(f.px, m.ascent + m.descent), rotOf(key, st));
    ctx.restore();
    const need = (i === 0 ? box.h : box.w) - px;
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
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < DRAG_MIN) return;
      const [dx, dy] = at(ev);
      // Loaded at the drop: this module loads at app start, and a static link would pull the whole store into every plot's title drawing.
      void runLazy("Loading title drag…", () => import("../store/textFonts")).then(
        (m) => m.setTextFont("title", { look: { ...base, dx: Math.round(dx), dy: Math.round(dy) } }),
        onLoadFailure,
      );
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  });
}

/** The top X axis' title (uPlot draws it, in the axis' `labelFont`): family, bold and italic of `styles.top`. Its colour is the
 *  axis' own and it stays flat, which is why the popup offers only these three there. */
export function styleTopTitle(opts: uPlot.Options, st: AxisLabelStyle | undefined, plotFamily: string, px: number): void {
  const axis = opts.axes?.find((a) => (a.side as number | undefined) === 0 && a.label);
  if (!axis || !st) return;
  axis.labelFont = `${st.italic ? "italic " : ""}${weightOf(st, "600")} ${px}px ${familyOf(lookOf(st).family, plotFamily)}`;
}

/** `ast` as its span version when the style carries span tags for exactly this text, else `ast` as it was. */
export function withSpans(ast: RichNode[] | null | undefined, st: AxisLabelStyle | undefined): RichNode[] | null | undefined {
  const rich = lookOf(st).rich;
  const spans = rich && ast ? spanAst(rich) : null;
  return spans && flatText(spans) === flatText(ast!) ? spans : ast;
}
