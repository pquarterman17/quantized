// The item 20 variants (half / split violin, lollipop, paired, a histogram split by a group, the ridgeline)
// under "facet by": one panel per level of the facet column, each drawn exactly as the plot
// is drawn alone from that level's rows (`computeGroupedDraw`, `computePairedDraw`,
// `computeGroupHistogramDraw` on the slice). The options that never refetch (inner marks,
// direction, horizontal, stack) are stamped on afterwards (`statDist3Stamp`), so toggling one
// redraws every panel at once. A panel that cannot draw (a split violin whose level has one
// "then by" value, fewer than two paired rows ...) is left out and named in `skipped`; the
// stage says so, it never draws a panel from other rows.

import type { FacetSlice } from "../../lib/facet";
import type { DataStruct } from "../../lib/types";
import { finiteOf, resolveGroups, type StatMode } from "../../lib/statstage";
import type { Dist2Extra } from "../../lib/statDist2Extra";
import type { MarginalKind } from "../../lib/statMarginal";
import { computeMarginalDraw, computeRidgelineDraw } from "./statDist2Draw";
import { computeGroupedDraw, computePairedDraw, type GroupedOpts } from "./statDist3Draw";
import { facetLevelUniverse, withFacetLevels } from "./statFacetLevels";
import { histOptsOf, pooledFixed, type HistOpts } from "../../lib/statHistOpts";
import { computeGroupHistogramDraw, histogramColumns } from "./statHistMulti";
import type { StatDrawData } from "./statRender";
import type { FacetDraw } from "./useStatStageCompute";

export type FacetVariant = "sideviolin" | "lollipop" | "paired" | "histogram" | "ridgeline" | "marginal";

/** The variant `mode` draws as under a facet column, or null (Q-Q, CDF ... are not faceted). A histogram is
 *  one series per "group by" level when split, else one per picked column (no fit: a fit is a flat feature). */
export function facetVariant(mode: StatMode): FacetVariant | null {
  return mode === "sideviolin" || mode === "lollipop" || mode === "paired" || mode === "histogram" || mode === "ridgeline" || mode === "marginal" ? mode : null;
}

export interface FacetVariantOpts extends GroupedOpts {
  groupCol: number | null;
  group2Col: number | null;
  valueCol: number;
  plotted: readonly number[];
  histCols: readonly number[];
  pairedMore?: readonly number[];
  /** A histogram split by the "group by" column (else one series per picked column). */
  splitHist: boolean;
  pairedCi: boolean;
  bins: string;
  /** The ridgeline's row overlap and per-ridge scale (its bandwidth is `bw`). */
  ridgeOverlap: number;
  ridgeEach: boolean;
  /** A log X axis on a histogram grid: each panel bins on ln(value), as the plot drawn alone does (values at or below zero are already left out). */
  log?: boolean;
  /** The opt-in marginal bin width and ridgeline colours / legend / x title (every panel takes the same). */
  extra?: Dist2Extra;
  /** Every panel's rows together (the analysis view): the plot-wide level universe for the panels'
   *  colours, so a level keeps one colour in every panel (flat plot: absent). */
  parent?: DataStruct;
  /** The marginal scatter's options: the strips, and the opt-in encodings (the split group column, colour, size). */
  marginal?: { kind: MarginalKind; groupCol: number | null; colorCol?: number; sizeCol?: number; categorical?: readonly number[] };
}

async function sliceDraw(s: FacetSlice, v: FacetVariant, o: FacetVariantOpts, universe?: readonly string[], hist?: HistOpts): Promise<StatDrawData> {
  if (v === "marginal") {
    const m = o.marginal;
    if (!m) throw new Error("no marginal options");
    return computeMarginalDraw(s.data, { yCol: o.valueCol, histCols: o.histCols, kind: m.kind, bins: o.bins, groupCol: m.groupCol, colorCol: m.colorCol, sizeCol: m.sizeCol, categorical: m.categorical, parent: o.parent, extra: o.extra });
  }
  if (v === "paired") return computePairedDraw(s.data, { yCol: o.valueCol, histCols: o.histCols, more: o.pairedMore, ci: o.pairedCi });
  if (v === "histogram" && !o.splitHist) {
    // plain histogram of this panel's rows: the value column and the extra columns, shared bins
    const cols = histogramColumns(o.valueCol, o.histCols, s.data.labels.length);
    const specs = cols.map((c) => ({ label: s.data.labels[c] ?? `column ${c}`, values: finiteOf(s.data, c) }));
    return computeGroupHistogramDraw(specs, o.bins, o.valueLabel, 1, hist, o.log);
  }
  const groups = resolveGroups(s.data, o.groupCol, o.valueCol, o.plotted, o.group2Col).filter((g) => g.values.length > 0);
  if (!groups.length) throw new Error("no finite values to group");
  if (v === "ridgeline") return computeRidgelineDraw(groups, o.valueLabel, o.ridgeOverlap, o.bw, o.ridgeEach, universe, o.extra);
  const draw = await (v === "histogram" ? computeGroupHistogramDraw(groups, o.bins, o.valueLabel, 2, hist, o.log) : computeGroupedDraw(v, groups, o));
  return universe ? withFacetLevels(draw, groups, universe) : draw;
}

/** The histogram options every panel takes: a fixed-bins spec with a blank begin or end gets the range of the WHOLE plot's values
 *  (the analysis view's columns, or its groups when split), so every panel's bins share their edges; the rule path is unchanged. */
function facetHistOpts(o: FacetVariantOpts, whole: readonly { values: readonly number[] }[]): HistOpts | undefined {
  const { cumulative: _drawn, ...opts } = histOptsOf(o.extra) ?? {}; // a panel has no right axis: the grid draws no cumulative line
  if (!Object.keys(opts).length) return undefined;
  if (!opts.fixed || (opts.fixed.begin !== undefined && opts.fixed.end !== undefined)) return opts;
  const pool = o.splitHist || !o.parent
    ? whole.map((g) => g.values)
    : histogramColumns(o.valueCol, o.histCols, o.parent.labels.length).map((c) => finiteOf(o.parent!, c));
  return { ...opts, fixed: pooledFixed(opts.fixed, pool) };
}

/** One draw per facet level; a level that cannot draw is named in `skipped` ("level: reason"). */
export async function computeFacetVariantDraws(
  slices: readonly FacetSlice[],
  v: FacetVariant,
  o: FacetVariantOpts,
): Promise<{ facets: FacetDraw[]; skipped: string[] }> {
  // the whole plot's groups, in plot order: a level's place there is its colour in every panel
  const whole = o.parent ? resolveGroups(o.parent, o.groupCol, o.valueCol, o.plotted, o.group2Col).filter((g) => g.values.length > 0) : [];
  const universe = facetLevelUniverse(v, o.splitHist, o.side, whole, o.nestLabel);
  const hist = facetHistOpts(o, whole);
  const rs = await Promise.all(
    slices.map(async (s): Promise<FacetDraw | string> => {
      try {
        return { label: s.label, draw: await sliceDraw(s, v, o, universe, hist) };
      } catch (e) {
        return `${s.label}: ${e instanceof Error ? e.message : "cannot be drawn"}`;
      }
    }),
  );
  return {
    facets: rs.filter((r): r is FacetDraw => typeof r !== "string"),
    skipped: rs.filter((r): r is string => typeof r === "string"),
  };
}
