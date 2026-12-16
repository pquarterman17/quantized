// The look of an imported Origin column / bar plot (wave 50, `bar-looks`): the decoded fill, border and pattern
// (`io/origin_project/curve_style_bar.py`: `OriginCurve.color` is the FILL, with `barFill`, `barEdge`, `barEdgeWidth`, `barPattern`,
// `barPatternColor`, `barPatternWidth`, `barByPoint`) as `SeriesStyle` keys. Lazy, like its callers (the Origin apply half).
//
// The rule, one for the X-Y stage and the Stat Stage's bars alike: a solid, non-white fill is the curve's `color` (what v0.46.0 draws, and
// the visible colour) with the border in `edgeColor`; a white fill goes to `fillColor` and `color` takes the border or pattern colour,
// never white (the contrast guard moves a white stroke), so a white bar with a black border stays white and a v0.46.0 reader draws it
// in the border colour. An automatic pattern colour is Origin's own rule: the pattern is drawn in the border colour. A gradient, a colour
// per point and a pattern number no picture proves (`barPattern` is only set for the three that are) keep the look they had: the palette.

import { cleanGradient } from "./barGradient";
import { cleanLookKeys } from "./barLook";
import type { OriginCurve } from "./originFigureTypes";
import type { StatMarksByMode, StatPicks } from "./plotviewSanitize";
import type { FillPattern, SeriesStyle } from "./seriesStyleTypes";
import type { SeriesLook, SeriesLooks } from "./statSeriesLooks";
import type { Dataset } from "./types";

const HEX = /^#[0-9a-fA-F]{6}$/;
const hex = (v: unknown): string | undefined => (typeof v === "string" && HEX.test(v) ? v : undefined);
const isWhite = (c: string): boolean => c.toLowerCase() === "#ffffff";

/** Origin's fill patterns proven by a picture (`curve_style_bar.pattern_name`) as the app's names. */
const PATTERNS: Record<number, FillPattern> = { 3: "forward", 6: "backward", 9: "cross" };

type BarCurve = Pick<OriginCurve, "color" | "barFill" | "barEdge" | "barEdgeWidth" | "barPattern" | "barPatternColor" | "barPatternWidth" | "barByPoint" | "barAlpha" | "barCluster" | "barGradient">;

/** The `SeriesStyle` keys of a decoded column / bar curve's look. `{}` for a curve that decoded none of it. */
export function originBarLookFields(curve: BarCurve): Partial<SeriesStyle> {
  const fill = hex(curve.color);
  const edge = curve.barEdge === "none" ? "none" : hex(curve.barEdge);
  const pattern = typeof curve.barPattern === "number" ? PATTERNS[curve.barPattern] : undefined;
  const lines = hex(curve.barPatternColor) ?? (edge && edge !== "none" ? edge : undefined);
  const out: Partial<SeriesStyle> = {};
  const gradient = curve.barFill === "gradient" ? cleanGradient(curve.barGradient) : undefined;
  if (gradient) out.fillGradient = gradient; // a colour-map fill (F-1360): the Stat Stage paints it per bar, the X-Y stage keeps the palette colour
  if (curve.barFill === "none") out.fillColor = "none";
  else if (fill && !isWhite(fill)) out.color = fill;
  else if (fill) out.fillColor = "#FFFFFF";
  if (edge) {
    out.edgeColor = edge;
    if (edge !== "none" && typeof curve.barEdgeWidth === "number" && curve.barEdgeWidth > 0) out.edgeWidth = curve.barEdgeWidth;
  }
  if (pattern) {
    out.fillPattern = pattern;
    if (lines) out.patternColor = lines;
    if (typeof curve.barPatternWidth === "number" && curve.barPatternWidth > 0) out.patternWidth = curve.barPatternWidth;
  }
  // the fill's opacity as Origin read it back (F-659): a translucent bar over another stays readable where they overlap
  if (out.fillColor !== "none" && (out.fillColor || (out.color && fill)) && typeof curve.barAlpha === "number" && curve.barAlpha >= 0 && curve.barAlpha <= 1) out.fillAlpha = curve.barAlpha;
  // the plot's share of its slot (F-795): Origin's Gap Between Bars; the Stat Stage reads it from the first series (`withBarSeriesLooks`)
  if (typeof curve.barCluster === "number" && curve.barCluster >= 10 && curve.barCluster <= 100) out.barWidth = curve.barCluster / 100;
  if (!out.color) {
    const own = [edge !== "none" ? edge : undefined, lines].find((c) => c && !isWhite(c));
    if (own) out.color = own;
  }
  return out;
}

type StatState = { statMode?: true; statPicks?: StatPicks; statMarks?: StatMarksByMode };

/** The Stat Stage state of a bar page with the looks of its series (`StatMarks.seriesLooks`, keyed by the series' NAME as the stage names it:
 *  the legend caption of `selection.labels`, else the column's label), taken from the SAME per-curve styles the X-Y stage uses
 *  (`originCurveSeriesStyle`). `state` itself when the page is not a bar chart or no series has a look. */
export function withBarSeriesLooks<S extends StatState>(
  state: S,
  selection: { yKeys: number[]; styles: Record<number, SeriesStyle>; labels: Record<number, string> } | null,
  ds: Dataset | undefined,
): S {
  if (state.statPicks?.mode !== "bar" || !selection || !ds) return state;
  const looks: SeriesLooks = {};
  let cluster: number | undefined; // the first series' share of the slot: Origin's group takes its head's gap (F-795)
  for (const ch of selection.yKeys) {
    const name = selection.labels[ch] ?? ds.data.labels[ch];
    const st = selection.styles[ch];
    if (!name || !st) continue;
    const { barWidth: share, ...clean } = cleanLookKeys(st);
    if (cluster === undefined && typeof share === "number") cluster = Math.round(share * 100);
    const look: SeriesLook = {
      ...clean, ...(typeof st.color === "string" && HEX.test(st.color) ? { color: st.color } : {}),
      ...(st.barValueOrigin ? { barValueOrigin: st.barValueOrigin, ...(st.barValueColor ? { barValueColor: st.barValueColor } : {}) } : {}), // the labels Origin drew (F-1270, `normalizeSeriesLooks` validates them where read)
    };
    if (Object.keys(look).length) looks[name] = look;
  }
  // Origin's bars of one category touch (its Overlap is 0 on every column plot read back, and the saved pictures of `zongdanbai`, `Figure_1`
  // and `Figure_19` draw them so, F-668): the Stat Stage's own 15 percent gap between bars is not Origin's. The width of the group is the first series' share of the slot, `100 - Gap` (F-795).
  const bar = { ...state.statMarks?.bar, ...(Object.keys(looks).length ? { seriesLooks: looks } : {}), barGap: 0, ...(cluster !== undefined ? { barWidth: cluster } : {}) };
  return { ...state, statMarks: { ...state.statMarks, bar } };
}
