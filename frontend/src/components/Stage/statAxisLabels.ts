// The Stat Stage's axis titles and value range when an Origin page carried them (`lib/originStatAxes` seeds
// `dist2Extra.xTitle` / `yTitle` and `valueRange`). The draw and the export read the SAME labels and range
// (the export spec takes `valueLabel` / `groupLabel` and `canvasYDomain(draw)`), so screen and figure agree.
// Absent titles leave the stage's generic labels untouched.

import { histXTitle } from "../../lib/histXTitle";
import { sharedAxisTitle } from "../../lib/sharedAxisTitle";
import { columnDisplayName } from "../../lib/statschooser";
import type { Dist2Extra } from "../../lib/statDist2Extra";
import type { DataStruct } from "../../lib/types";
import type { StatDrawData } from "./statRender";

/** A plotted channel's name and unit. The sheet's X column (-1, drawn as a group by `statXColumnBox`) reads its own `x_column_*` metadata. */
export const channelLabelUnit = (data: DataStruct, c: number): { label: string; unit: string } =>
  c < 0 ? { label: columnDisplayName(data, c), unit: String(data.metadata?.x_column_unit ?? "") } : { label: data.labels[c] ?? `col ${c}`, unit: data.units[c] ?? "" };

const nonEmpty = (s: string | undefined): s is string => typeof s === "string" && s !== "";

/** The value-axis and group-axis labels after the page's decoded titles. A category plot's X is its group axis and its Y the
 *  value axis (box, violin, strip, bar); a half violin and a paired plot title the value Y; a histogram and a ridgeline have the
 *  value on X. A ridgeline's PROVEN-hidden x title is drawn by `computeRidgelineDraw`, not here. */
export function titledLabels(
  mode: string, extra: Dist2Extra | undefined, valueLabel: string, groupLabel: string,
): { valueLabel: string; groupLabel: string } {
  if (!extra) return { valueLabel, groupLabel };
  if (mode === "box" || mode === "violin" || mode === "strip" || mode === "bar") {
    return { valueLabel: nonEmpty(extra.yTitle) ? extra.yTitle : valueLabel, groupLabel: nonEmpty(extra.xTitle) ? extra.xTitle : groupLabel };
  }
  if (mode === "sideviolin" || mode === "paired") return { valueLabel: nonEmpty(extra.yTitle) ? extra.yTitle : valueLabel, groupLabel };
  if (mode === "histogram" || mode === "ridgeline") return { valueLabel: nonEmpty(extra.xTitle) ? extra.xTitle : valueLabel, groupLabel };
  return { valueLabel, groupLabel };
}

/** `draw` with its value axis fixed to `range` (the page's decoded Y range) on a box or violin plot, the painters that take a
 *  fixed window (`StatDrawData.view`); every other draw, or no range, is returned as it was. */
export function withValueRange(draw: StatDrawData, range: [number, number] | null | undefined): StatDrawData {
  if (!range || (draw.mode !== "box" && draw.mode !== "violin")) return draw;
  return { ...draw, view: { ...draw.view, y: range } };
}

/** In box / violin / strip every plotted channel is a group when no group column is picked, so the value axis is titled over ALL
 *  of them (the joint title other multi-channel plots use), not the first alone. Other modes keep their label (undefined). */
export function channelTitleOf(
  mode: string, groupCol: number | null, plotted: readonly number[], data: DataStruct | null | undefined,
  histColumns: readonly number[] = [],
): string | undefined {
  // A histogram of several columns (not split by a group column, whose series are levels of ONE column) is titled by what they share.
  if (mode === "histogram" && data && histColumns.length > 1) return histXTitle(histColumns.map((c) => ({ label: data.labels[c] ?? `col ${c}`, unit: data.units[c] ?? "" })));
  return (mode === "box" || mode === "violin" || mode === "strip") && groupCol == null && plotted.length > 1 && data
    ? sharedAxisTitle(plotted.map((c) => channelLabelUnit(data, c)))
    : undefined;
}
