// The ONE face of every figure text on screen: Arimo (metric-compatible with Arial), bundled as WOFF2 by
// `styles/figureFonts.css`. The matplotlib export draws the same design (TrueType under `src/quantized/fonts`,
// registered by `calc/figure_bundled_fonts.py`), so the plot and its exported figure read from one face on every
// machine. The fallbacks behind it stand in only while the file loads or for a glyph it lacks.
//
// This module is the single home of the canvas font strings. A painter builds its `ctx.font` with `figureFont`
// (never a literal "10px sans-serif" or a monospace face), a plot title and an axis title are both regular weight
// (400, the weight the export draws them in: the publication norm), and `whenFigureFontReady` starts the load at start-up
// (the app paints at once); when the files are in, `useFigureFontEpoch` makes each open plot rebuild once with the real metrics.

import { useSyncExternalStore } from "react";

/** The CSS family list (also the `--font-figure` token of `styles/figureFonts.css`). */
export const FIGURE_FAMILY = 'Arimo, "Liberation Sans", Arial, Helvetica, sans-serif';

/** The weight of a plot title and of an axis title, on screen and in the export. */
export const FIGURE_TITLE_WEIGHT = 400;

/** A canvas font string in the figure face: `style` is any leading CSS font keywords ("italic ", "bold ", "600 "). */
export const figureFont = (px: number, style = ""): string => `${style}${px}px ${FIGURE_FAMILY}`;

/** The faces a figure draws with at once; `document.fonts.load` fetches exactly the files these need. */
const WARM = ["12px Arimo", "bold 12px Arimo", "italic 12px Arimo", "bold italic 12px Arimo"] as const;

let ready: Promise<void> | null = null;
let epoch = 0;
const listeners = new Set<() => void>();

/** Bumps once when the figure face has loaded: a plot that painted in the fallback redraws with the real metrics. */
export const figureFontEpoch = (): number => epoch;
export function onFigureFontLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
/** React hook: the epoch, so an effect that builds a plot lists it among its dependencies. */
export const useFigureFontEpoch = (): number => useSyncExternalStore(onFigureFontLoaded, figureFontEpoch);

/** Resolves (and bumps the epoch) once the figure face is loaded (or at once where the Font Loading API is absent, as in a test DOM, or when
 *  loading fails: a figure then draws in the fallbacks, never waits forever). The first call starts the loads. */
export function whenFigureFontReady(): Promise<void> {
  if (ready) return ready;
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  ready = fonts && typeof fonts.load === "function"
    ? Promise.all(WARM.map((f) => fonts.load(f, "AaBb09−µΩ"))).then(() => undefined, () => undefined).then(() => {
        epoch += 1;
        listeners.forEach((fn) => fn());
      })
    : Promise.resolve();
  return ready;
}
