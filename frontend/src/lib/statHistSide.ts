// The side-by-side (clustered) layout of a several-column histogram: in every bin the k bars stand next to each other, each 1/k of the bin
// wide minus a gap, on the baseline. ONE rule for the canvas (`Stage/statRenderHist.ts`) and the export (`calc/statplots_stack.side_geometry`,
// drawn by `calc/figure_hist_multi.py`), pinned by `tests/fixtures/wire/stat_sidehist.json` (`lib/statHistSide.test.ts` and
// `tests/test_stat_side_hist.py` load it). The offsets are the statistics bar chart's rule (`lib/barGeometry.ts`, twin of
// `calc/figure_bar_geometry.py`) with the cluster being the whole bin: its slot is the bin.

import { barGeometry, type BarRule } from "./barGeometry";
import type { StackGeometry } from "./statDist3";

/** The bars of one bin share the whole bin; each fills 90 % of its own 1/k part (the rest is the gap between neighbours). */
export const HIST_SIDE_RULE: BarRule = { cluster: 1, fill: 0.9 };

/** The side-by-side bars of a histogram of several series on shared edges: per series, per bin, `[x0, x1, 0, count]` (the shape of
 *  `stackGeometry`'s bars, so one painter draws either). */
export function sideGeometry(edges: readonly number[], counts: readonly (readonly number[])[]): StackGeometry {
  const boxes = barGeometry(counts.length, false, HIST_SIDE_RULE);
  let yMax = 0;
  const bars = counts.map((row, k) =>
    row.map((c, i): [number, number, number, number] => {
      const w = edges[i + 1] - edges[i];
      const mid = edges[i] + w / 2 + boxes[k].offset * w;
      yMax = Math.max(yMax, c);
      return [mid - (boxes[k].width * w) / 2, mid + (boxes[k].width * w) / 2, 0, c];
    }),
  );
  return { edges: [...edges], bars, y_max: yMax };
}

/** How the columns of a several-column histogram share the bins: on top of each other (overlaid, translucent), summed (stacked) or
 *  next to each other (side by side). The three are ONE choice; `histStack` / `histSide` are its two saved picks (never both). */
export type HistLayout = "overlaid" | "stacked" | "side";

export const HIST_LAYOUTS: readonly { value: HistLayout; label: string }[] = [
  { value: "overlaid", label: "Overlaid" },
  { value: "stacked", label: "Stacked" },
  { value: "side", label: "Side by side" },
];

/** The layout the picks name (a stack wins over a stale side flag). */
export const histLayoutOf = (p: { histStack?: boolean; histSide?: boolean }): HistLayout => (p.histStack ? "stacked" : p.histSide ? "side" : "overlaid");

/** The picks one layout writes; 100 % is a stacked option, so it goes with any other layout. */
export const histLayoutPatch = (l: HistLayout): { histStack: boolean; histSide: boolean; histPercent?: false } =>
  l === "stacked" ? { histStack: true, histSide: false } : { histStack: false, histSide: l === "side", histPercent: false };
