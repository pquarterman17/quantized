// "Batch over selected worksheets" for the Transition tab: one row per worksheet with the
// temperature of each sweep, and a summary worksheet whose X can be any metadata value (field,
// doping, thickness), ready to plot Tc against it.

import { useCallback } from "react";

import type { TransitionMethod } from "../../../lib/api/magneticTransition";
import { summaryX, summaryXNote, type SummaryXChoice } from "../../../lib/batchSummaryX";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { Dataset } from "../../../lib/types";
import { commitComputedOutput } from "../../../store/commitComputedOutput";
import { useApp } from "../../../store/useApp";
import StatsBatchSection from "../analysisselection/StatsBatchSection";
import type { AnalysisBatchRow } from "../analysisselection/AnalysisBatchControls";
import type { MethodChoice } from "./useTransition";
import { TRANSITION_BATCH_HEADERS, transitionBatchItem, transitionSummaryData } from "./transitionBatchItems";

interface Props { active: Dataset | null; yKey: number; method: MethodChoice; compare: boolean; window: number | null }

export default function TransitionBatch({ active, yKey, method, compare, window }: Props) {
  const datasets = useApp((s) => s.datasets);
  const plotXKey = useApp((s) => s.xKey);
  const channel = active?.data.labels[yKey] || null;
  // Side by side makes no sense in a one-row-per-worksheet table: the batch uses the picked method.
  const picked: TransitionMethod = method;
  const blocked = !active ? "Select a dataset first."
    : !channel ? "The selected response has no name, so other worksheets cannot be matched to it."
      : plotXKey !== null ? "The batch reads each worksheet's own temperature axis; set the graph X to the worksheet's X axis first." : null;
  const runItem = useCallback(async (dataset: Dataset) => {
    if (!channel) throw new Error("Pick a response first.");
    return transitionBatchItem(dataset, channel, picked, window);
  }, [channel, picked, window]);
  const summarySheet = (rows: readonly AnalysisBatchRow[], xChoice: SummaryXChoice): void => {
    const byId = new Map(datasets.map((d) => [d.id, d]));
    const x = summaryX(rows.map((r) => ({ name: r.name, metadata: byId.get(r.datasetId)?.data.metadata, labels: byId.get(r.datasetId)?.data.labels })), xChoice);
    const sources = rows.flatMap((r) => { const d = byId.get(r.datasetId); return d ? [{ id: d.id, computedOn: analysisDataFingerprint(d) }] : []; });
    const name = `Transition summary (${rows.length} worksheet${rows.length === 1 ? "" : "s"})`;
    commitComputedOutput({
      producer: { id: "mag-transition-batch", label: "Transition summary", version: 1 }, sources,
      settings: { method: picked, window, channel: channel ?? "" }, name, data: transitionSummaryData(rows, x), quiet: true,
      status: `added the worksheet "${name}" to the Library (Undo removes)${summaryXNote(x) ? ` — ${summaryXNote(x)}` : ""}`,
    });
  };
  return <StatsBatchSection
    toolId="mag-transition" label="Transition"
    meaning={`Each worksheet's own X axis (temperature, in K) against its column "${channel ?? "—"}", ${picked === "auto" ? "with the method suggested for each curve" : "by the method picked above"}${window ? `, smoothing window ± ${window} K` : ", smoothing window chosen from each curve"}.${compare ? " The batch uses the one method picked, not all of them." : ""} A sweep with no clear transition has no number and says why.`}
    summaryColumns={TRANSITION_BATCH_HEADERS} runItem={runItem} onSummarySheet={summarySheet}
    resultParameters={{ ...(channel ? { channel } : {}), method: picked, window: window ?? "auto" }} blockedReason={blocked}
  />;
}
