// The export half of "curves on the second X axis" (lib/topXCurves.ts): which flagged curves the request leaves out. The canvas hides them with a
// note (`usePlotPayload`); the request drops them from `y_keys` the same way a hidden legend entry is, so a figure exported without being opened,
// a Library figure, its thumbnail and a page panel never draw a flagged curve at its raw X against the bottom axis (a wrong value).
import { fillsBetween } from "./curveOffsets";
import { windowEncoding, type FigureEncoding } from "./plotEncodingBinding";
import { canvasGroupCol } from "./plotGroupSplit";
import type { PlotView } from "./plotview";
import { topXLeftOut, topXPlan } from "./topXCurves";
import type { Dataset } from "./types";

type View = Pick<PlotView, "xFmt" | "xScale" | "y2Keys" | "waterfall" | "waterfallDx" | "stackMode" | "polarMode" | "statMode" | "exchangeXY" | "groupKey" | "facetKey" | "seriesStyles" | "hiddenChannels">;

/** `st.hiddenChannels` plus the flagged curves the request cannot place. `perSeriesX`: the sheet is drawn per-series-X (no X part there). */
export function topXHidden(st: View, perSeriesX: boolean, groupKey: number | null | undefined, encoding: FigureEncoding | null | undefined, live: Dataset | null | undefined, data: Dataset["data"]): number[] {
  const plan = topXPlan(st);
  const plain = !perSeriesX && !windowEncoding(encoding, live ?? { data }, canvasGroupCol(groupKey, st.y2Keys), st.y2Keys) && !fillsBetween(st.seriesStyles, Object.keys(st.seriesStyles).map(Number));
  const out = topXLeftOut(plan, st.seriesStyles, plain);
  return out.length ? [...st.hiddenChannels, ...out] : st.hiddenChannels;
}
