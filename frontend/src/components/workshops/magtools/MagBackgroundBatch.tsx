// "Estimate over selected worksheets" for the Background tab (lane BY4): the
// fit per worksheet as a table, without subtracting anything. What a worksheet
// means is in magBackgroundBatchItems.ts.

import { useCallback } from "react";

import { inputRuleSentence, ROW_POLICY } from "../../../lib/analysisInputs";
import { plottedYKey } from "../../../lib/fitselectionActions";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import StatsBatchSection from "../analysisselection/StatsBatchSection";
import { MAG_BACKGROUND_BATCH_HEADERS, magBackgroundBatchItem } from "./magBackgroundBatchItems";
import type { MagFitRows } from "./magRows";
import type { MagBgMode } from "./useMagTools";

interface Props {
  active: Dataset | null;
  bgMode: MagBgMode;
  autoFraction: number;
  hiFraction: number;
  /** The single run's row choice: the batch reads each worksheet the same way. */
  fitRows: MagFitRows;
}

export default function MagBackgroundBatch({ active, bgMode, autoFraction, hiFraction, fitRows }: Props) {
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const yKey = active ? (plottedYKey(active, xKey, yKeys, seriesOrder) ?? 0) : null;
  const channel = active && yKey !== null ? active.data.labels[yKey] || null : null;
  const blocked = !active ? "Select a dataset first."
    : !channel ? "The selected response has no name, so other worksheets cannot be matched to it."
      : xKey !== null ? "The batch reads each worksheet's own X axis; set the graph X to the worksheet's X axis first (the panel's single run follows the plotted X)." : null;
  const runItem = useCallback(async (dataset: Dataset) => {
    if (!channel) throw new Error("Pick a response first.");
    return magBackgroundBatchItem(dataset, channel, bgMode, autoFraction, hiFraction, fitRows);
  }, [channel, bgMode, autoFraction, hiFraction, fitRows]);
  return <StatsBatchSection
    toolId="mag-background" label="Background estimate"
    meaning={`Estimates the background of the column named "${channel ?? "—"}" in each worksheet against its own X axis, and reports the fit; nothing is subtracted and no worksheet is written. Auto-detect reads each worksheet's own axis (an axis it cannot tell is an error row). High-T fraction ${autoFraction}, high-field fraction ${hiFraction}.`}
    rowsNote={`${inputRuleSentence(fitRows === "all" ? ROW_POLICY.fullWorksheet : ROW_POLICY.analysisViewAllRows, { counts: null })} As in the single Background fit.`}
    summaryColumns={MAG_BACKGROUND_BATCH_HEADERS} runItem={runItem}
    resultParameters={{
      ...(channel ? { channel } : {}), mode: bgMode,
      ...(bgMode !== "mh" ? { autoFraction } : {}), ...(bgMode !== "mt" ? { hiFraction } : {}), fitRows,
    }} blockedReason={blocked}
  />;
}
