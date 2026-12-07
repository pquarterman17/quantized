// The log value axis of the violin, histogram, CDF and Q-Q plots, for `useStatStage` (rules: `lib/statLogMask`).
// With a log scale on the plot's value axis the analysis data is returned with every value at or below zero of the
// value columns made NaN (so each statistics path, and the export built from the same data, leaves it out), and the
// number left out; the stage stamps that count on its draws (`useAxisStamp`) for the footnote.

import { useMemo } from "react";

import { isLogValueAxis, maskNonPositive, valueColumns } from "../../lib/statLogMask";
import { statAxisView, type StatAxisFields } from "../../lib/statAxisView";
import type { StatMode } from "../../lib/statstage";
import type { DataStruct } from "../../lib/types";

/** What the stage stamps on its draws about a log axis. */
export interface LogStamp {
  dropped: number;
  /** Why the plot is drawn linear although the page set a log scale (null: it is not). */
  refused: string | null;
  /** The plot lies the other way (`lib/statAxisFields.statAxisKind`). */
  turned: boolean;
}

export interface LogMasked {
  data: DataStruct | null;
  /** The estimates run in log space. */
  log: boolean;
  stamp: LogStamp;
}

const FACET_HISTOGRAM = "Log axis: a facet grid of histograms keeps its linear bins, so its X axis is drawn linear.";

export function useLogMask(
  raw: DataStruct | null,
  mode: StatMode,
  fields: StatAxisFields | null | undefined,
  turned: boolean,
  cols: { valueCol: number; plotted: readonly number[]; histCols: readonly number[] },
  facetOn: boolean,
): LogMasked {
  const axes = useMemo(() => (fields ? statAxisView(fields, mode, turned) : null), [fields, mode, turned]);
  const asked = isLogValueAxis(mode, axes, turned);
  const refused = asked && facetOn && mode === "histogram" ? FACET_HISTOGRAM : null;
  const on = asked && !refused;
  const { valueCol, plotted, histCols } = cols;
  return useMemo(() => {
    const masked = on && raw ? maskNonPositive(raw, valueColumns(mode, valueCol, plotted, histCols)) : null;
    return { data: masked ? masked.data : raw, log: on, stamp: { dropped: masked?.dropped ?? 0, refused, turned } };
  }, [raw, on, refused, turned, mode, valueCol, plotted, histCols]);
}
