// The width of a figure text, measured: the canvas's own `measureText` in the figure face (an offscreen 2D context), never
// a character count times a monospace advance (the plot's face is proportional Arimo). Where no 2D context exists (a test
// DOM, a worker) the estimate is one advance of 0.6 em per code point, a rounding-up of Arimo's digits; the unit-test setup
// pins the measurer (`setTextMeasurer`) so layout tests read count-based numbers, not whatever font the machine resolves.
import { figureFont } from "./figureFont";

/** The width the estimate gives one code point, in em (a conservative round-up of Arimo's 0.556 em digits). */
export const ESTIMATE_EM = 0.6;

const REF_PX = 10; // the size the measurer is asked at: widths scale linearly with the size
let override: ((text: string) => number) | null = null;
let measureCtx: CanvasRenderingContext2D | null | undefined; // undefined = not yet tried

/** The estimate for `text` at 10 px. */
export const estimateWidth10 = (text: string): number => Array.from(text).length * ESTIMATE_EM * REF_PX;

/** Replace the 10 px measurer (null restores the canvas / estimate path). */
export function setTextMeasurer(measure: ((text: string) => number) | null): void {
  override = measure;
}

/** `text` at 10 px in the figure face, px. */
export function textWidth10(text: string): number {
  if (override) return override(text);
  if (measureCtx === undefined) {
    measureCtx = typeof document === "undefined" ? null : (document.createElement("canvas").getContext("2d") ?? null);
  }
  if (!measureCtx) return estimateWidth10(text);
  measureCtx.font = figureFont(REF_PX);
  return measureCtx.measureText(text).width;
}

/** `text` at `px` in the figure face, px. */
export const textWidth = (text: string, px: number): number => (textWidth10(text) * px) / REF_PX;

/** One typical character's advance at `px` (a digit's), px. */
export const charWidth = (px: number): number => textWidth("0", px);
