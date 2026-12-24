// The x range a per-channel stack shares while X is automatic. Each panel holds one channel and ranges over the points that
// channel draws; the panels' x zooms are tied, so the first panel's range became every panel's and could cut off the ends of a
// channel that reaches further (a SIMS element measured over a wider depth). With a channel blank at an end row, every panel gets
// the range of all the drawn points instead; otherwise null (uPlot's own range, the same in every panel).

import type { AxisScale } from "./types";
import { resolveCanvasLims, type LimResolveInputs } from "./canvasLims";
import type { PlotPayload } from "./plotdata";
import { positiveRule } from "./uplotErrorRange";
import { fullXExtents, padXDomain } from "./uplotXRange";

export function stackXDomain(payload: PlotPayload | null, xScale: AxisScale): [number, number] | null {
  const positiveOnly = positiveRule(xScale);
  if (!payload || payload.xCategories || payload.data.length < 3) return null;
  const last = payload.data[0].length - 1;
  const blankEnd = last >= 0 && payload.data.slice(1).some((c) => c[0] == null || c[last] == null);
  const all = blankEnd ? fullXExtents(payload, undefined, positiveOnly) : null;
  return all && padXDomain(all, positiveOnly);
}

/** The x limits of every panel of a stack: the typed ones when there are any, else the shared automatic range. */
export function stackXLim(payload: PlotPayload | null, inputs: LimResolveInputs): [number, number] | null {
  return resolveCanvasLims(payload, inputs).x.range ?? stackXDomain(payload, inputs.xScale);
}
