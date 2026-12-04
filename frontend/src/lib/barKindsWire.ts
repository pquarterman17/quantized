// The wire keys of the fill baseline, the 100 % stack and the side-by-side bars (wave 52): `SeriesStyle.fillBase`, `stackPercent`, `barSide`
// and `barGap` as `fill_base`, `stack_percent`, `bar_side` and `bar_gap`. A value the canvas would not draw is not sent (`lib/barKinds.ts`
// reads the same rules); `calc/figure_bar_kinds.py` reads them again and drops what is invalid.

import type { SeriesStyle } from "./seriesStyleTypes";

export function kindsWire(st: SeriesStyle): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  const base = st.fillBase;
  if (st.fill === "under" && !st.stack && !st.bars && (base === "axis" || (typeof base === "number" && Number.isFinite(base)))) out.fill_base = base;
  if (st.stack && st.stackPercent) out.stack_percent = true;
  if (st.bars && !st.stack && st.barSide) {
    out.bar_side = true;
    if (typeof st.barGap === "number" && st.barGap >= 0 && st.barGap <= 1) out.bar_gap = st.barGap;
  }
  return out;
}
