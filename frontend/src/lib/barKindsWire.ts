// The wire keys of the fill baseline, the 100 % stack and the side-by-side bars (wave 52): `SeriesStyle.fillBase`, `stackPercent`, `barSide`
// and `barGap` as `fill_base`, `stack_percent`, `bar_side` and `bar_gap`. A value the canvas would not draw is not sent (`lib/barKinds.ts`
// reads the same rules); `calc/figure_bar_kinds.py` reads them again and drops what is invalid.

import { resolveToHex } from "./color";
import type { SeriesStyle } from "./seriesStyleTypes";
import { seriesColor } from "./seriesStyleCycle";
import { stackSignedOf } from "./uplotStack";

export function kindsWire(st: SeriesStyle, pos = 0): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  const base = st.fillBase;
  if (st.fill === "under" && !st.stack && !st.bars && (base === "axis" || (typeof base === "number" && Number.isFinite(base)))) out.fill_base = base;
  if (st.stack && st.stackPercent) out.stack_percent = true;
  else if (stackSignedOf(st)) out.stack_signed = true; // a bar stack that keeps negatives apart (`lib/uplotStack.stackSignedOf`)
  if (st.bars && !st.stack && st.barSide) {
    out.bar_side = true;
    if (typeof st.barGap === "number" && st.barGap >= 0 && st.barGap <= 1) out.bar_gap = st.barGap;
  }
  if (st.bars && ["outside", "inside", "centre", "foot"].includes(st.barValue ?? "")) {
    out.bar_value = st.barValue as string; // wave 52, the value on the bar: `lib/barValues.cleanBarValue` reads the same rules
    if (st.barValueFmt === "fixed" || st.barValueFmt === "sci") out.bar_value_fmt = st.barValueFmt;
    const d = st.barValueDigits;
    if (Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 8) out.bar_value_digits = d as number;
    const z = st.barValueSize;
    if (typeof z === "number" && z >= 4 && z <= 72) out.bar_value_size = z;
    const c = st.barValueColor;
    const hex = typeof c === "string" && (c.startsWith("--") ? resolveToHex(seriesColor(pos, { color: c })) : c);
    if (hex && /^#[0-9a-fA-F]{6}$/.test(hex)) out.bar_value_color = hex;
    if (st.barValueTurn) out.bar_value_turn = true;
    if (st.barValueShare === "percent") out.bar_value_share = "percent";
  }
  return out;
}
