// Bar mode's series (gap #20): which channels become bars, their labels, the
// value-axis label, and each one's PRECOMPUTED error column. Moved out of
// useStatStage.ts (its module-size pin) when figures-audit #8 changed the
// channel rule, so the hook keeps one call here.
//
// Figures-audit #8: a Sample,Value,SD summary table drew THREE bar series --
// Value, the SD column and the Sample column's category codes -- because
// every plotted channel became a series. A bar's series are now the plotted
// channels MINUS the category columns (the group/nest picks, which are the
// x categories themselves) and minus every channel bound as an ERROR column
// (`dataset.errorRoles`), which instead becomes that series' error bar when
// each category holds a single row (the "already summarized" table shape,
// `lib/barMatrix.withColumnErrors`).

import { useMemo } from "react";

import { effectiveYError } from "../../lib/errorRoles";
import { sharedAxisTitle } from "../../lib/sharedAxisTitle";
import type { Dataset } from "../../lib/types";
import type { StatColumn } from "./useStatStageTypes";

export interface StatBarSeries {
  barValueChannels: readonly number[];
  barLabels: readonly string[];
  barValueLabel: string;
  /** Per bar channel: its symmetric Y error column (the plot's own pick, else the dataset's role), or null. */
  barErrorChannels: readonly (number | null)[];
}

type ErrKeys = Readonly<Record<number, number>>;
const NO_ERR_KEYS: ErrKeys = {};
const NO_CAPTIONS: Readonly<Record<number, string>> = {};

/** The pure rule, exported for tests. `errKeys`: the plot's own value -> error column picks (an Origin page records
 *  them per curve; a sheet that states no column roles has nothing else, tilapia `gucao`). */
export function barSeriesChannels(
  plotted: readonly number[],
  valueCol: number,
  categoryCols: readonly (number | null)[],
  errorRoles: Dataset["errorRoles"],
  errKeys: ErrKeys = NO_ERR_KEYS,
): number[] {
  const errorChannels = new Set([...(errorRoles ?? []).map((b) => b.channel), ...Object.values(errKeys)]);
  const kept = plotted.filter((c) => !categoryCols.includes(c) && !errorChannels.has(c));
  return kept.length ? kept : plotted.length ? [...plotted] : [valueCol];
}

export function useStatBarSeries(
  active: Dataset | null,
  plotted: readonly number[],
  valueCol: number,
  groupCol: number | null,
  nestCol: number | null,
  columns: readonly StatColumn[],
  valueLabel: string,
  title?: string,
  errKeys: ErrKeys = NO_ERR_KEYS,
  captions: Readonly<Record<number, string>> = NO_CAPTIONS,
  pageTitles = false,
): StatBarSeries {
  const roles = active?.errorRoles;
  const barValueChannels = useMemo(
    () => barSeriesChannels(plotted, valueCol, [groupCol, nestCol], roles, errKeys),
    [plotted, valueCol, groupCol, nestCol, roles, errKeys],
  );
  const barValueLabel = useMemo(() => {
    if (title) return title; // an Origin page's own value-axis title (or its proven-blank one) beats the column's name
    // Several bar series share one value axis: the joint title Box uses ("Sample A, B, C (µm)"), never a bare "value".
    // An Origin page owns its titles: one it did not decode stays generic (never invent what Origin may not show).
    if (barValueChannels.length > 1 && pageTitles) return "value";
    if (barValueChannels.length > 1) {
      const d = active?.data;
      return sharedAxisTitle(barValueChannels.map((c) => ({ label: d?.labels[c] ?? columns.find((col) => col.index === c)?.label ?? `col ${c}`, unit: d?.units[c] ?? "" }))) ?? "value";
    }
    return columns.find((c) => c.index === barValueChannels[0])?.label ?? valueLabel;
  }, [barValueChannels, columns, valueLabel, title, active, pageTitles]);
  const barLabels = useMemo(
    () => barValueChannels.map((c) => captions[c] || (columns.find((col) => col.index === c)?.label ?? `col ${c}`)),
    [barValueChannels, columns, captions],
  );
  const barErrorChannels = useMemo(
    () => barValueChannels.map((c) => effectiveYError(errKeys, roles, c)),
    [barValueChannels, roles, errKeys],
  );
  return { barValueChannels, barLabels, barValueLabel, barErrorChannels };
}
