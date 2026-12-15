// The plot's own legend setting (`PlotView.showLegend`) on a statplot export request. The split histogram, split
// violin, paired and lollipop legends are options of the plot (`dist3`): a request that is on sends nothing, so it is
// byte-identical to one before this existed; one that is off sends `legend: false` on the plot's `dist3`, on every facet
// panel's too. The screen's twin is `StatStagePlot`'s `withLegend`; `tests/fixtures/wire/stat_legend_rule.json` pins both.

import type { StatplotFigureSpec } from "../../lib/api/figures";

type Dist3 = NonNullable<StatplotFigureSpec["dist3"]>;

/** The `dist3` of one plot with its legend switched off (null for a plot with no legend to switch). */
function legendOffDist3(kind: string, data: unknown, dist3: StatplotFigureSpec["dist3"]): StatplotFigureSpec["dist3"] {
  if (dist3 && (dist3.type !== "ridgeline" || dist3.legend)) return { ...dist3, legend: false } as Dist3; // a ridgeline's legend is its own opt-in
  // an overlaid multi-column histogram carries no `dist3` until it has something to say: say it
  if (!dist3 && kind === "histogram" && Array.isArray(data) && Array.isArray(data[0])) return { type: "stack", stack: false, legend: false };
  return dist3 ?? null;
}

/** `spec` with the legend of every plot in it switched off (the one it is, and each facet panel). */
export function withLegendOff(spec: StatplotFigureSpec): StatplotFigureSpec {
  const dist3 = legendOffDist3(spec.kind, spec.data, spec.dist3);
  const facets = spec.facets?.map((f) => {
    const d3 = legendOffDist3(f.kind ?? spec.kind, f.data, f.dist3);
    return d3 ? { ...f, dist3: d3 } : f;
  });
  const ridge = spec.ridgeline?.legend ? { ridgeline: { ...spec.ridgeline, legend: false } } : {};
  const rest = { ...spec }; // an Origin box page's colour legend is the plot's legend too
  delete rest.color_legend;
  delete rest.color_legend_fills;
  return { ...rest, ...(dist3 ? { dist3 } : {}), ...ridge, ...(facets ? { facets } : {}) };
}
