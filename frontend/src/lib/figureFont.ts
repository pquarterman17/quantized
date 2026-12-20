// The ONE face of every figure text on screen: Arimo (metric-compatible with Arial), bundled as WOFF2 by
// `styles/figureFonts.css`. The matplotlib export draws the same design (TrueType under `src/quantized/fonts`,
// registered by `calc/figure_bundled_fonts.py`), so the plot and its exported figure read from one face on every
// machine. The fallbacks behind it stand in only while the file loads or for a glyph it lacks.
//
// This module is the single home of the canvas font strings: a painter builds its `ctx.font` with `figureFont` (never a
// literal "10px sans-serif" or a monospace face). A plot title and an axis title are both regular weight (400, the weight
// the export draws them in: the publication norm). The app paints at once; `useFigureFontEpoch` starts the load and flips once when the browser reports the face loaded, so each open plot rebuilds once with the
// real metrics.
import { useSyncExternalStore } from "react";

/** The CSS family list (also the `--font-figure` token of `styles/figureFonts.css`). */
export const FIGURE_FAMILY = 'Arimo, Arial, Helvetica, "Liberation Sans", sans-serif';

/** A canvas font string in the figure face: `style` is any leading CSS font keywords ("italic ", "bold ", "600 "). */
export const figureFont = (px: number, style = ""): string => `${style}${px}px ${FIGURE_FAMILY}`;

const F = (): FontFaceSet | undefined => (typeof document === "undefined" ? undefined : document.fonts);

/** The bundled regular face is in. Set from its own load, NOT from `document.fonts.check`: check answers true at once on a
 *  machine that has a font called Arimo (Linux substitutes Liberation Sans for it) while the bundled file is still on its
 *  way, so a plot painted with the substitute was never built again with the real metrics. */
let arrived = false;

const start = (cb: () => void): (() => void) => {
  let live = true;
  ["bold ", "italic ", "bold italic "].forEach((s) => void F()?.load(`${s}12px Arimo`).catch(() => 0));
  void F()?.load("12px Arimo").then((faces) => {
    if (!faces.length) return; // no such @font-face: nothing arrived
    arrived = true;
    if (live) cb();
  }).catch(() => 0);
  return () => { live = false; };
};

/** 0 until the regular face is in, then 1 (never again): list it among an effect's dependencies and the plot it builds
 *  is built once more with the real text metrics. Subscribing starts the load of the four faces a figure draws with
 *  (regular, bold, italic, bold italic; the browser loads a face once, so a repeat is free). */
export const useFigureFontEpoch = (): number => useSyncExternalStore(start, () => +arrived);
