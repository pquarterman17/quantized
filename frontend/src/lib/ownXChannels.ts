// The (X, Y) column pair a batch tool (peak wizard batch, batch integrate)
// resolves from the plot: the primary Y and ITS OWN X (R2 in T1,R1,T2,R2 is
// read against T2, not the plot's T1), as names plus indices so another
// worksheet can match by name. xLabel/xIndex null = the time axis.

import { xOf } from "./columnMatch";
import { fitChannelOf } from "./fitselection";
import { ownXKey } from "./perSeriesX";
import type { Dataset } from "./types";

export interface OwnXChannels {
  xLabel: string | null;
  yLabel: string;
  xIndex: number | null;
  yIndex: number;
  /** The recorded unit of Y and of X (a batch compares them: cts is not kcts). Absent = recorded without units. */
  yUnit?: string;
  xUnit?: string;
  /** The sheet's own X column name, when `xLabel` is null (its X name and unit are checked in name mode). */
  xName?: string;
  /** The sheet the channels were taken from: it keeps its own column indices. */
  sourceId?: string;
}

export function ownXChannels(
  active: Dataset | null | undefined,
  xKey: number | null,
  yKeys: number[] | null,
  seriesOrder: number[] | null,
): OwnXChannels | null {
  // Channel identity only (no rows are read): a lazy preview or an excluded
  // row set must not hide the batch's channel pick.
  const sel = active ? fitChannelOf(active, xKey, yKeys, seriesOrder) : null;
  const labels = active?.data.labels ?? [];
  if (!sel || sel.refusal || sel.yKey === undefined || labels[sel.yKey] === undefined) return null;
  const ownX = active ? ownXKey(active, xKey, sel.yKey) : xKey;
  const xLabel = ownX === null ? null : (labels[ownX] ?? null);
  if (ownX !== null && xLabel === null) return null;
  const units = active?.data.units ?? [];
  const x = ownX === null && active ? xOf(active) : null;
  return {
    xLabel, yLabel: labels[sel.yKey], xIndex: ownX, yIndex: sel.yKey,
    yUnit: (units[sel.yKey] ?? "").trim(),
    xUnit: x ? x.unit : ownX === null ? "" : (units[ownX] ?? "").trim(),
    ...(x ? { xName: x.name } : {}),
    ...(active ? { sourceId: active.id } : {}),
  };
}
