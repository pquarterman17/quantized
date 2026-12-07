// What a log axis leaves out, counted. A value at or below zero has no place on a log axis, so the painters draw nothing for
// it (`statAxisPaint.axisFrac` gives NaN and a canvas call with NaN draws nothing); the plot's footnote says how many and which
// (the export carries the same text as its `error_note`). Box, strip and bar plots draw on a log scale.

import { logDroppedNote } from "../../lib/statLogMask";
import { barErrorHalf, drawMarks, summaryErrorBounds } from "./statDrawMarks";
import type { StatDrawData } from "./statRender";

const NAMES: Record<string, [string, string]> = {
  boxes: ["box", "boxes"], medians: ["median", "medians"], ends: ["whisker end", "whisker ends"], points: ["point", "points"],
  markers: ["summary marker", "summary markers"], errEnds: ["error-bar end", "error-bar ends"], bars: ["bar", "bars"],
};

const out = (v: number) => Number.isFinite(v) && !(v > 0);

/** How many of each thing a log axis cannot draw on `draw`, by name (empty: every value is drawable or the axis is linear). */
export function undrawn(draw: StatDrawData | null): Record<string, number> {
  const n: Record<string, number> = {};
  const add = (k: string, by = 1) => { if (by) n[k] = (n[k] ?? 0) + by; };
  if (!draw || !draw.axes || draw.axes.y.scale === "linear") return n;
  if (draw.mode === "box" || draw.mode === "strip") {
    const m = drawMarks(draw);
    draw.boxes.forEach((b, i) => {
      if (draw.mode === "box") {
        if (out(b.q1) || out(b.q3)) add("boxes");
        if (out(b.median)) add("medians");
        add("ends", Number(out(b.whislo)) + Number(out(b.whishi)));
        if (m.points === "outliers" || m.legacyFliers) add("points", b.fliers.filter(out).length);
        if (m.points === "all") add("points", (draw.points?.[i]?.points ?? []).filter((p) => out(p.value)).length);
      } else add("points", (draw.points[i]?.points ?? []).filter((p) => out(p.value)).length);
      if (m.summary !== "none" && out(m.summary === "mean" ? b.mean : b.median)) add("markers");
      const bounds = summaryErrorBounds(b, m);
      if (bounds) add("errEnds", Number(out(bounds[0])) + Number(out(bounds[1])));
    });
  } else if (draw.mode === "bar") {
    const m = drawMarks(draw);
    for (const g of draw.data.groups) {
      for (const s of g.series) {
        if (!Number.isFinite(s.mean)) continue;
        const half = barErrorHalf(draw, s, m);
        if (out(s.mean)) add("bars");
        if (Number.isFinite(half)) add("errEnds", Number(out(s.mean + half)) + Number(out(s.mean - half)));
      }
    }
  }
  return n;
}

/** The footnote sentence for the draws of a plot (a facet grid: all its panels), or null when nothing is left out. */
export function scaleNote(draws: readonly (StatDrawData | null)[]): string | null {
  return [leftOutNote(draws), cutNote(draws)].filter((t) => t).join(" ") || null;
}

/** The footnote of values a log value axis left out before estimating (`useLogMask`), or the reason the axis is drawn linear.
 *  A facet grid's panels all carry the same count, so it is said once. */
function leftOutNote(draws: readonly (StatDrawData | null)[]): string | null {
  const refused = draws.find((d) => d?.logRefused)?.logRefused;
  if (refused) return refused;
  const d = draws.find((x) => x?.logDropped);
  return d ? logDroppedNote(d.mode, d.logDropped ?? 0) : null;
}

function cutNote(draws: readonly (StatDrawData | null)[]): string | null {
  const total: Record<string, number> = {};
  for (const d of draws) for (const [k, v] of Object.entries(undrawn(d))) total[k] = (total[k] ?? 0) + v;
  const all = Object.values(total).reduce((a, b) => a + b, 0);
  if (!all) return null;
  const parts = Object.keys(NAMES).filter((k) => total[k]).map((k) => `${total[k]} ${NAMES[k][total[k] === 1 ? 0 : 1]}`);
  return `Log axis: ${all} ${all === 1 ? "value is" : "values are"} at or below zero and not drawn (${parts.join(", ")}).`;
}
