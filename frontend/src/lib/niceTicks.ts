// Lazy-renderer half of ticks.ts. Map/stat/polar surfaces load behind Stage
// seams; keeping their classic 1-2-5 tick generator here avoids charging it
// to the initial plot bundle.

import { pow10 } from "./ticks";
import { fitTickPx, PLOT_TEMPLATES } from "./plotTemplates";

function niceStep(raw: number): number {
  if (raw <= 0 || !Number.isFinite(raw)) return 1;
  const mag = pow10(Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}

/** Round tick values within [lo, hi], aiming for roughly `target` ticks. */
export function niceTicks(lo: number, hi: number, target = 5): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return [lo];
  const step = niceStep((hi - lo) / Math.max(1, target));
  const start = Math.ceil(lo / step) * step;
  const out: number[] = [];
  for (let v = start, i = 0; v <= hi + step * 1e-6 && i < 1000; v += step, i++) {
    out.push(Math.round(v / step) * step);
  }
  return out.length ? out : [lo, hi];
}

// ── Default text sizes (item 52) ─────────────────────────────────────────────
// The default text sizes of every canvas the statistics, map, polar and 3-D stages draw, from the ONE source the X-Y
// plot uses: the Screen template's tick-label size (the Preferences "Font size", 16 px by default) fitted to the width
// of the plot it is drawn on (`fitTickPx`). A plot 900 px wide or more draws 16 px tick labels, 19 px axis titles,
// 15 px legends and 13 px captions; a small window or panel scales them down in proportion, never under today's sizes.
// They live in this module on purpose: the four stages import it already, so they add no chunk of their own (a new
// chunk costs the start-up bundle its preload-map entry). Pure; the X-Y plot reads `fitTickPx` only.

export interface TextSizes {
  /** Tick labels and category names. */
  tick: number;
  /** Axis titles (3 px over the ticks, as the X-Y plot's). */
  title: number;
  /** Legend rows and colour-bar labels. */
  legend: number;
  /** Count captions ("n = 20"), notes and point labels: a little under the ticks. */
  note: number;
}

/** The sizes the stages drew before item 52 (10 px ticks, 11 px titles and legends, 9 px captions): what a draw that was
 *  handed no plot width keeps, so a painter's own test needs no width. */
export const LEGACY_TEXT: TextSizes = { tick: 10, title: 11, legend: 11, note: 9 };

/** The sizes for a plot `w` px wide, from the Screen template's current size. */
export function textSizes(w: number): TextSizes {
  const tick = fitTickPx(PLOT_TEMPLATES[0].fontSize, w);
  return { tick, title: tick + 3, legend: Math.round((tick * 15) / 16), note: Math.round((tick * 13) / 16) };
}

/** A canvas font string in the mono face every stage's numbers use. */
export const monoFont = (px: number, style = ""): string => `${style}${px}px 'JetBrains Mono', monospace`;
/** The same in the UI face (legends, notes). */
export const sansFont = (px: number, style = ""): string => `${style}${px}px sans-serif`;
