// An imported note stands on whatever the plot painted under it. In a dark theme the page paper is dark but an Origin cell, bar or band is
// often a light fill (trans `Figure`: a confusion matrix of pastel cells), so the theme's light ink read as white on pale blue and the
// numbers were gone. Render time only: the note's stored colour is never changed. A note over bare paper (transparent canvas) keeps its ink.
import { parseColor, relativeLuminance } from "./contrastColor";

const MIN_RATIO = 3;
let probe: CanvasRenderingContext2D | null | undefined;
/** Any CSS colour (the theme's ink is an oklch token) as sRGB, read back from a 1 px canvas; null where there is no canvas. */
export function resolveRgb(css: string): [number, number, number] | null {
  try {
    probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!probe) return null;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000";
    probe.fillStyle = css;
    probe.fillRect(0, 0, 1, 1);
    const d = probe.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
  } catch {
    return null;
  }
}
const lum = (c: [number, number, number]): number => relativeLuminance(c);
const ratio = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** `ink`, or black / white when `ink` has under 3:1 contrast against the opaque fill the canvas shows in `box` (canvas px). */
export function inkOverFill(
  ctx: CanvasRenderingContext2D,
  box: { left: number; top: number; width: number; height: number },
  ink: string,
  face?: string,
): string {
  const rgb = parseColor(ink) ?? resolveRgb(ink);
  if (!rgb || !(box.width > 0) || !(box.height > 0)) return ink;
  let sum = 0, n = 0;
  const faceRgb = face ? parseColor(face) : null; // a framed note stands on its own face, not on what is under it
  if (faceRgb) { sum = lum(faceRgb); n = 1; }
  else try {
    for (const fx of [0.25, 0.5, 0.75]) {
      const x = Math.floor(box.left + box.width * fx), y = Math.floor(box.top + box.height / 2);
      if (x < 0 || y < 0 || x >= ctx.canvas.width || y >= ctx.canvas.height) continue;
      const d = ctx.getImageData(x, y, 1, 1).data;
      if (d[3] < 250) continue; // bare paper: the theme's own rule holds
      sum += lum([d[0], d[1], d[2]]); n++;
    }
  } catch {
    return ink;
  }
  if (!n) return ink;
  const bg = sum / n;
  if (ratio(lum(rgb), bg) >= MIN_RATIO) return ink;
  return ratio(0, bg) >= ratio(1, bg) ? "#000000" : "#ffffff";
}

/** `stroke`, or the black / white that reads on `face`, when a literal stroke (Origin's black frame) has under 3:1 contrast against the face it borders (a dark theme's paper). */
export function strokeOverFace(stroke: string, face: string): string {
  const s = parseColor(stroke) ?? resolveRgb(stroke), f = parseColor(face) ?? resolveRgb(face);
  if (!s || !f) return stroke;
  const bg = lum(f);
  if (ratio(lum(s), bg) >= MIN_RATIO) return stroke;
  return ratio(0, bg) >= ratio(1, bg) ? "#000000" : "#ffffff";
}
