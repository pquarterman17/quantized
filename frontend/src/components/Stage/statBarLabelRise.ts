// How high the value written on the bars of a statistics bar chart reaches over each category, for the layout of the significance letters and
// brackets. A value that is wider than its bar is turned, or lifted over the taller bar beside it (`lib/statBarValueLift`); either way it can
// stand over a group other than its own, and a letter or bracket there must stand over it. The layout has no pixel sizes, so the labels are
// placed on a REFERENCE plot (`REFERENCE_WIDTH_PX` wide and `LABEL_REFERENCE_AXIS_PT` tall: about the value axis of the default export (15.2 x 10.2 cm: 180 pt),
// a taller plot keeps clear of it, a much shorter one is not judged)
// with the painter's own code (`labelBarsOf`, `placeLabels`) and the heights read back in value units. The export posts the layout verbatim,
// so screen and figure share this one estimate. Pure.
import { categorySlots } from "../../lib/statstage";
import { placeLabels } from "../../lib/statBarValueLift";
import { barValueSpecs } from "./statBarValuePaint";
import { labelBarsOf, PX } from "./statBarValueBars";
import { barDomain, drawMarks } from "./statDrawMarks";
import { REFERENCE_WIDTH_PX } from "./statStackRule";
import type { StatDrawData } from "./statRender";

type Bar = Extract<StatDrawData, { mode: "bar" }>;

/** One written value as a box on the reference plot: x as a share of the plot's width, y as a share of the value axis (up from its low end). */
export interface LabelBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface LabelRise {
  /** Every value written beyond its bar's end, as a box (the legend keeps off these, `statBarLegendPlace`). */
  boxes: LabelBox[];
  /** The highest value-unit top of any written value whose text meets the span `lo..hi` (category indices, centre to centre); -Infinity when none. */
  over: (lo: number, hi: number) => number;
}

/** The value axis of the reference plot, points. The layout's other heights are taken on 75 or 150 pt; a written value's length is real text, so a plot nearer the ones
 *  drawn (the default export's axis is 180 pt, a window's 250 pt and more) keeps the letters from standing far over bars whose values are short. */
export const LABEL_REFERENCE_AXIS_PT = 160;

const NONE: LabelRise = { boxes: [], over: () => -Infinity };

/** The reach of `d`'s written values on the reference plot: only the labels that stand beyond a bar's end (the others are inside their bar). */
export function labelRise(d: Bar, domain?: readonly [number, number]): LabelRise {
  const m = drawMarks(d);
  const specs = barValueSpecs(d, m);
  const n = d.data.groups.length;
  if (!n || !specs.some(Boolean)) return NONE;
  const [lo, hi] = domain ?? barDomain(d, m);
  const span = hi - lo;
  if (!(span > 0)) return NONE;
  // no ceiling: a value the reference plot has no room for (it is judged on a shorter axis than most plots have) is still counted, where it would stand
  const rect = { x: 0, y: 0, w: REFERENCE_WIDTH_PX, h: LABEL_REFERENCE_AXIS_PT * PX };
  const open = { ...rect, y: -1e5, h: rect.h + 1e5 }; // the same floor, with no ceiling over it
  const vy = (v: number) => rect.y + rect.h - ((v - lo) / span) * rect.h;
  const slots = categorySlots(n);
  const { bars, writes } = labelBarsOf(open, d, m, specs, slots, vy, vy(0));
  const toValue = (pt: number) => lo + (pt / LABEL_REFERENCE_AXIS_PT) * span;
  const marks = placeLabels(bars).flatMap((p, i) => {
    const w = writes[i];
    if (!p || !w || p.side !== 1 || w.dir < 0) return [];
    const mid = ((bars[i]!.lo + bars[i]!.hi) / 2) * PX;
    const [x0, x1] = [mid - (p.across / 2) * PX, mid + (p.across / 2) * PX];
    return [{ x0, x1, bottom: toValue(bars[i]!.baseUp + p.at), top: toValue(p.top) }];
  });
  const centre = (g: number) => ((Math.max(0, Math.min(n - 1, g)) + 0.5) / n) * rect.w; // a category index, fractions allowed
  return {
    boxes: marks.map((k) => ({ x0: k.x0 / rect.w, x1: k.x1 / rect.w, y0: (k.bottom - lo) / span, y1: (k.top - lo) / span })),
    over: (a, b) => {
      const [x0, x1] = [centre(Math.min(a, b)), centre(Math.max(a, b))];
      return Math.max(-Infinity, ...marks.filter((k) => k.x1 >= x0 && k.x0 <= x1).map((k) => k.top));
    },
  };
}
