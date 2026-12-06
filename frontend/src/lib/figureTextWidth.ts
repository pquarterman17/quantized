// The width of a figure text, measured: the canvas's own `measureText` in the figure face (an offscreen 2D context), never
// a character count times a monospace advance (the plot's face is proportional Arimo). Where no 2D context exists (a test
// DOM, a worker) the estimate is 0.6 em per code point, a rounding-up of Arimo's digits; the unit-test setup pins the
// measurer (`setTextMeasurer`) so layout tests read count-based numbers, not whatever font the machine resolves.
import { figureFont } from "./figureFont";

let pin: ((text: string) => number) | null = null;
let ctx: CanvasRenderingContext2D | null | undefined; // undefined = not yet tried

/** The estimate for `text` at 10 px (6 px per code point). */
export const estimateWidth10 = (text: string): number => Array.from(text).length * 6;

/** Replace the 10 px measurer (null restores the canvas / estimate path). */
export const setTextMeasurer = (m: ((text: string) => number) | null): void => void (pin = m);

/** `text` at 10 px in the figure face, px. */
export function textWidth10(text: string): number {
  if (pin) return pin(text);
  ctx ??= typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!ctx) return estimateWidth10(text);
  ctx.font = figureFont(10);
  return ctx.measureText(text).width;
}

/** `text` at `px` in the figure face, px. */
export const textWidth = (text: string, px: number): number => (textWidth10(text) * px) / 10;
