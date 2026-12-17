// Lazy loading of the data-driven marks (gap audit 3, N5 + N6): marker size
// from a column, drop lines and the spline connect. Their code (`marksImpl`:
// the spline, the drop-line plugin, the size mapping) is a separate chunk,
// fetched only when a series actually asks for one, so it costs the eager
// bundle nothing for a plot that uses none.
//
// WHILE IT IS PENDING a series that asks for a mark is hidden (never a straight
// stand-in that later jumps, never default-size dots). When it arrives, or after
// two failed attempts, `useMarksVersion` bumps and every renderer rebuilds:
// loaded -> the marks; FAILED -> the plain series with a visible status notice
// (a series is never left hidden). Renderers learn of the arrival through
// `useLazyPlotParts` (plot viewports, the multi-panel stage) or `useMarksVersion`
// (the inset, the colour-column memo); `marksSubscribers.test.ts` keeps that list.

import { useSyncExternalStore } from "react";

import { loseRampResolver } from "./seriesRamp";
import type { SeriesStyle } from "./types";

type Marks = typeof import("./marksImpl");
let mod: Marks | null = null;
let failed = false;
let ver = 0;
let load: Promise<void> | null = null;
const subs = new Set<() => void>();

/** Above this many points a spline is not offered (rows are denser than pixels): the series
 *  draws straight, as `calc.figure_marks.SPLINE_MAX_ROWS` does in the export. */
export const SPLINE_MAX_ROWS = 20000;

/** The loaded implementation, or null while pending or after a failed load. */
export const marks = (): Marks | null => mod;
export const marksFailed = (): boolean => failed;
/** Still on its way: a series that uses a mark is hidden meanwhile. */
export const marksPending = (): boolean => !mod && !failed;

export const usesMarks = (s?: SeriesStyle): boolean => !!(s && (s.connect || s.dropLines || s.rug || s.vectors || s.sizeBy != null
  || s.markerEdge || s.markerFillColor || s.markerAlpha != null || (s.markerEvery ?? 1) > 1
  || s.markerText || s.markerTextFrom || (s.stack && s.stackTotal) || s.symbolGap != null || s.lineAlpha != null || (!!s.line && !/^(solid|dashed|dotted)$/.test(s.line)) || s.dash === "origin" || s.markerKind != null || s.markerEdgeWidth != null || s.markerInterior != null || s.jitterX != null || s.jitterY != null || s.doubleLine != null || s.lineFront || s.hist
  || Object.keys(s).some((k) => /^(fill[CAPB]|pattern|edge|bar[WSGV]|stackP)/.test(k)))); // + G10 symbol details, + plan item 17 line polish, + item 20 rug

/** Loads the chunk without hiding the series: a bar series asks for it (its automatic range, `uplotBarReach`) and is drawn meanwhile. */
/** A symbol this big (px) can reach the tick numbers at an axis end: the chunk draws them over it (`lib/uplotTickHalo.ts`). */
export const HALO_MIN_PX = 14;
export const wantsMarks = (s?: SeriesStyle): boolean => usesMarks(s) || !!s?.bars || !!s?.rowStates || s?.colorBy != null || (s?.markerSize ?? 0) >= HALO_MIN_PX || typeof s?.fill === "object"; // + a fill between plots that sit in two X blocks (uplotCrossFill) // a row-states series may carry sizes (wave 53): `sizeScatterPlugin` draws them

/** Do these styles (over `rows` data rows) need the FULL-resolution rows? A size-by column is indexed
 *  by row, and a spline is fitted through the rows, so neither tolerates decimation (a spline only up to
 *  `SPLINE_MAX_ROWS`; above that it is straight and decimation is as for any line).
 *  "Symbol every N" (gap audit 4 G10) counts drawn ROWS, which a decimated payload renumbers, so it
 *  blocks too. Its cost was measured (review L10, built app, headless Chromium, 500,000 rows, one
 *  series): a full redraw took 33 ms decimated and 44 ms with every 1000th symbol (47 ms with a
 *  symbol on every point), so the full-row path stays; a decimated line with the skip's rows kept
 *  would need the filter to map back to source rows. */
export const blocksDecimation = (styles: Iterable<SeriesStyle | undefined>, rows: number): boolean =>
  [...styles].some((s) => s && (s.sizeBy != null || s.vectors || (s.markerEvery ?? 1) > 1 || s.markerTextFrom || s.hist || (!!s.connect && (s.connect.startsWith("seg") || rows <= SPLINE_MAX_ROWS)))); // G10: a symbol skip counts rows

/** Fetch the chunk (two attempts); resolves when settled either way. */
export function loadMarks(): Promise<void> {
  return (load ??= (async () => {
    for (let i = 0; i < 2 && !mod; i++) {
      try { mod = await import("./marksImpl"); } catch { /* retried once, then plain */ }
    }
    failed = !mod;
    if (failed) loseRampResolver(); // the gradient's resolver rides this chunk: both sides drop it (review L6)
    // The store is imported only on failure: a static import would pull the whole store (and its
    // DOM-touching init) into every module that reaches this one, e2e's Node-side helpers included.
    if (failed) {
      const { useApp } = await import("../store/useApp");
      useApp.getState().setStatus("Some series styles could not load; those series are drawn plain.");
    }
    ver++;
    subs.forEach((f) => f());
  })());
}

/** Start the load if any of `styles` needs it (idempotent). */
export function ensureMarks(styles: Iterable<SeriesStyle | undefined> | undefined): void {
  if (!load && styles && [...styles].some(wantsMarks)) void loadMarks();
}

/** Re-renders a component when the load settles (success or failure). */
export function useMarksVersion(): number {
  return useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => ver);
}
