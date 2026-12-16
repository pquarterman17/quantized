// The Stat Stage's half / split violin, paired and lollipop draws (plan item 20):
// which compute each makes for the picked columns / groups, and the export
// request for the settled draw. Split out of `useStatStage.ts` (its ceiling).
//
// SIDE VIOLIN: one half per group; a split puts the two levels of the "then by"
// column back to back at each "group by" position (the densities come from
// `/api/statplots/ridgeline`, the violin's KDE). PAIRED: Y is the "before"
// column, the first "extra column" the "after"; each row is one subject.
// LOLLIPOP: one dot per group (its mean or median), no backend call.

import type { StatplotFigureSpec } from "../../lib/api/figures";
import { statsRidgeline } from "../../lib/api/statsDist2";
import type { PairedLookWire } from "../../lib/statModeLookWire";
import { directionColors } from "../../lib/statDirection";
import type { LollipopSort, LollipopStat, Side, SideViolinStyle } from "../../lib/statDist3";
import { sharedAxisTitle } from "../../lib/sharedAxisTitle";
import { pairedImportWire, type PairedImportLook } from "../../lib/statPairedLook";
import { lollipopSeries, pairedSeries } from "../../lib/statDist3";
import { nestedTiers } from "../../lib/statMarks";
import type { GroupSpec } from "../../lib/statschooser";
import type { DataStruct } from "../../lib/types";
import { paretoExportSpec } from "./statParetoDraw";
import { checkDensityGroups, columnOf, labelOf, ridgeBwOf, type MarginalPicks } from "./statDist2Draw";
import { lollipopYLabel, type LollipopDraw, type PairedDraw, type SideViolinDraw } from "./statRenderDist3";
import type { ParetoDraw } from "./statRenderPareto";
import type { Dist2Picks } from "./useStatStagePicks";

type GroupedMode = "sideviolin" | "lollipop";

/** What the grouped draws read besides the groups. */
export interface GroupedOpts {
  /** "half" = right half, "left" = left half, "split" = two levels back to back. */
  side: Dist2Picks["violinSide"];
  bw: Dist2Picks["ridgeBw"];
  stat: LollipopStat;
  sort: LollipopSort;
  valueLabel: string;
  /** The nest column's name when a "then by" column is active (else null). */
  nestLabel: string | null;
}

/** The positions and sides of a SPLIT violin from the nested group labels;
 *  throws unless the "then by" column has exactly two levels. */
export function splitLayout(
  labels: readonly string[],
  nestLabel: string | null,
): { positions: number[]; sides: Side[]; slotLabels: string[]; levels: string[] } {
  const tiers = nestedTiers(labels, nestLabel);
  if (!tiers) throw new Error('a split violin needs a "then by" column: pick one with two levels');
  const levels = [...new Set(tiers.inner)];
  if (levels.length !== 2) throw new Error(`a split violin needs exactly 2 "then by" levels, found ${levels.length}`);
  const slotLabels = tiers.runs.map((r) => r.label);
  const slots = tiers.pairs.map(([outer]) => slotLabels.indexOf(outer));
  return { positions: slots, sides: tiers.inner.map((l): Side => (l === levels[0] ? "left" : "right")), slotLabels, levels };
}

async function computeSideViolin(groups: readonly GroupSpec[], o: GroupedOpts): Promise<SideViolinDraw> {
  checkDensityGroups(groups);
  const style: SideViolinStyle = o.side === "split" ? "split" : "half";
  const hand: Side = o.side === "left" ? "left" : "right";
  const layout =
    style === "split"
      ? splitLayout(groups.map((g) => g.label), o.nestLabel)
      : { positions: groups.map((_, i) => i), sides: groups.map((): Side => hand), slotLabels: groups.map((g) => g.label), levels: [] };
  const bw = ridgeBwOf(o.bw);
  const values = groups.map((g) => g.values);
  const wire = await statsRidgeline(values, bw);
  return { mode: "sideviolin", wire, style, ...layout, groups: values, labels: groups.map((g) => g.label), bw, valueLabel: o.valueLabel };
}

/** The draw of a grouped Item 20 mode (not the ridgeline); rejects with the reason it cannot draw. */
export async function computeGroupedDraw(
  mode: GroupedMode,
  groups: readonly GroupSpec[],
  o: GroupedOpts,
): Promise<SideViolinDraw | LollipopDraw> {
  if (mode === "sideviolin") return computeSideViolin(groups, o);
  const values = groups.map((g) => g.values);
  const series = lollipopSeries(values, o.stat, o.sort);
  return { mode: "lollipop", series, groups: values, labels: groups.map((g) => g.label), valueLabel: o.valueLabel };
}

/** The "after" column of a paired plot: the first extra column that still exists
 *  and is not the "before", else the first other column; -2 when there is none. */
export function pairedAfterCol(histCols: readonly number[], before: number, width: number): number {
  const picked = histCols.find((c) => c >= 0 && c < width && c !== before);
  if (picked != null) return picked;
  for (let c = 0; c < width; c++) if (c !== before) return c;
  return -2;
}

/** The columns of a paired plot, in order: the "before", the "after", then each further pick that
 *  still exists and is not already in the line (a stale or repeated pick is skipped, not an error). */
export function pairedColumns(histCols: readonly number[], before: number, width: number, more: readonly number[] = []): number[] {
  const after = pairedAfterCol(histCols, before, width);
  if (after === -2) return [before];
  const cols = [before, after];
  for (const c of more) if (c >= 0 && c < width && !cols.includes(c)) cols.push(c);
  return cols;
}

/** The paired draw; rejects with the reason it cannot draw. `more` adds columns after the "after" one. */
export function computePairedDraw(data: DataStruct, o: Pick<MarginalPicks, "yCol" | "histCols"> & { ci: boolean; more?: readonly number[]; look?: PairedImportLook }): PairedDraw {
  const cols = pairedColumns(o.histCols, o.yCol, data.labels.length, o.more);
  if (cols.length < 2) throw new Error('a paired plot needs a second column: pick the "after" column');
  const [before, after, ...rest] = cols.map((c) => columnOf(data, c));
  return {
    mode: "paired", series: pairedSeries(before, after, ...rest), ci: o.ci, labels: cols.map((c) => labelOf(data, c)), ...(o.look ? { imported: o.look } : {}),
    valueLabel: sharedAxisTitle(cols.map((c) => ({ label: data.labels[c] ?? `col ${c}`, unit: data.units[c] ?? "" }))) ?? "value", // Box's joint title
  };
}

/** The paired request's direction option: the flag and the theme-token colours (none without a theme). */
function directionWire(on: boolean | undefined, looks?: PairedLookWire | null): { direction?: true; direction_colors?: string[] } {
  if (!on) return {};
  const theme = directionColors();
  const colors = theme && theme.map((c, k) => looks?.colors[k] ?? c); // a colour the user set wins over the theme's
  return { direction: true, ...(colors ? { direction_colors: colors } : {}) };
}

/** The export request for a settled side-violin / paired / lollipop draw, else null. */
export function dist3ExportSpec(draw: { mode: string } | null, fmt: string): StatplotFigureSpec | null {
  if (draw?.mode === "sideviolin") {
    const d = draw as SideViolinDraw;
    return {
      kind: "sideviolin", data: d.groups, labels: d.labels, fmt, y_label: d.valueLabel,
      dist3: { type: "sideviolin", style: d.style, slots: d.positions, sides: d.sides, slot_labels: d.slotLabels, levels: d.levels, bw: d.bw, ...(d.innerMarks && d.innerMarks !== "none" ? { marks: d.innerMarks } : {}), ...(d.meanMarker ? { mean: true } : {}), ...(d.rain && d.style === "half" ? { rain: true } : {}), ...(d.yBreaks ? { breaks: d.yBreaks } : {}) },
      ...(d.colorLevels ? { color_levels: d.colorLevels } : {}), filename: `${d.style}_violin_${d.valueLabel}`,
    };
  }
  if (draw?.mode === "paired") {
    const d = draw as PairedDraw;
    return {
      kind: "paired", data: d.series.columns ?? [d.series.before, d.series.after], labels: [...d.labels], fmt, y_label: d.valueLabel,
      dist3: { type: "paired", ci: d.ci, ...directionWire(d.direction, d.looks), ...(d.looks?.lines === false ? { lines: false } : {}), ...(d.looks?.width ? { line_width: d.looks.width } : {}), ...(d.direction && d.tol ? { tol: d.tol } : {}), ...(d.yBreaks ? { breaks: d.yBreaks } : {}), ...pairedImportWire(d.imported) }, filename: `paired_${d.labels.join("_")}`,
    };
  }
  if (draw?.mode === "pareto") return paretoExportSpec(draw as ParetoDraw, fmt);
  if (draw?.mode === "lollipop") {
    const d = draw as LollipopDraw;
    const { stat, sort } = d.series;
    return {
      kind: "lollipop", data: d.groups, labels: d.labels, fmt, [d.horizontal ? "x_label" : "y_label"]: lollipopYLabel(d),
      dist3: { type: "lollipop", stat: stat as LollipopStat, sort: sort as LollipopSort, ...(d.horizontal ? { horizontal: true } : {}), ...(d.series.whisker ? { whisker: d.series.whisker } : {}), ...(d.caps && d.series.whisker ? { caps: true } : {}), ...(d.yBreaks && !d.horizontal ? { breaks: d.yBreaks } : {}) }, filename: `lollipop_${d.valueLabel}`,
    };
  }
  return null;
}
