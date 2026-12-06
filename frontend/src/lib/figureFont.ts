// The ONE face of every figure text on screen: Arimo (metric-compatible with Arial), bundled as WOFF2 by
// `styles/figureFonts.css`. The matplotlib export draws the same design (TrueType under `src/quantized/fonts`,
// registered by `calc/figure_bundled_fonts.py`), so the plot and its exported figure read from one face on every
// machine. The fallbacks behind it stand in only while the file loads or for a glyph it lacks.
//
// This module is the single home of the canvas font strings: a painter builds its `ctx.font` with `figureFont` (never a
// literal "10px sans-serif" or a monospace face). A plot title and an axis title are both regular weight (400, the weight
// the export draws them in: the publication norm). The app paints at once; `lib/figureFontLoad.ts` (a lazy chunk) starts the load, and
// `useFigureFontEpoch` flips once when the browser reports the face loaded, so each open plot rebuilds once with the
// real metrics.
import { useSyncExternalStore } from "react";

/** The CSS family list (also the `--font-figure` token of `styles/figureFonts.css`). */
export const FIGURE_FAMILY = 'Arimo, "Liberation Sans", Arial, Helvetica, sans-serif';

/** A canvas font string in the figure face: `style` is any leading CSS font keywords ("italic ", "bold ", "600 "). */
export const figureFont = (px: number, style = ""): string => `${style}${px}px ${FIGURE_FAMILY}`;

export const fonts = (): FontFaceSet | undefined => (typeof document === "undefined" ? undefined : document.fonts);
const subscribe = (cb: () => void): (() => void) => {
  fonts()?.addEventListener("loadingdone", cb);
  return () => fonts()?.removeEventListener("loadingdone", cb);
};

/** 0 until the regular face is in, then 1 (never again): list it among an effect's dependencies and the plot it builds
 *  is built once more with the real text metrics. */
export const useFigureFontEpoch = (): number => useSyncExternalStore(subscribe, () => (fonts()?.check("12px Arimo") ? 1 : 0));
