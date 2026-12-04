// The wire keys of a bar's or an area's look (wave 50): `SeriesStyle.fillColor` ... `barWidth` as `fill_color` ... `bar_width`
// (`calc/figure_bar_look.py` reads them and drops what is invalid, as `lib/barLook.ts` does on the canvas).

import { resolveToHex } from "./color";
import type { SeriesStyle } from "./seriesStyleTypes";
import { seriesColor } from "./seriesStyleCycle";

const KEYS = [
  ["fillColor", "fill_color"], ["fillAlpha", "fill_alpha"], ["fillPattern", "fill_pattern"], ["patternColor", "pattern_color"],
  ["patternWidth", "pattern_width"], ["patternGap", "pattern_gap"], ["edgeColor", "edge_color"], ["edgeWidth", "edge_width"], ["barWidth", "bar_width"],
] as const;

/** The look keys of `style` as wire keys; a token colour is resolved to hex at display position `pos`. */
export function lookWire(style: SeriesStyle | undefined, pos: number): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, w] of KEYS) {
    const v = style?.[k];
    if (v == null || (k === "fillPattern" && v === "none")) continue;
    out[w] = typeof v === "string" && v.startsWith("--") ? resolveToHex(seriesColor(pos, { color: v })) ?? v : v;
  }
  return out;
}
