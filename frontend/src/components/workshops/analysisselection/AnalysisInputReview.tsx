import { useMemo, useState } from "react";

import { analysisInputSummary, analysisRowPolicyNote, resolveAnalysisInputs, ROW_POLICY, type AnalysisRowPolicy } from "../../../lib/analysisInputs";
import { shareBatchRowWindow } from "../../../lib/batchRowWindow";
import { resolveAnalysisSelection, type AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { channelModelingType, isCategorical } from "../../../lib/modeling";
import { bindSelectionItems } from "../../../lib/analysisSelectionBind";
import { seedAnalysisSelection, useAnalysisSelection, toolSelectionOf } from "../../../store/analysisSelection";
import { rowRangeLabel } from "../../../lib/rowRange";
import { showOnPlot } from "../../../lib/toolTarget";
import { useApp } from "../../../store/useApp";
import { useRangeDrag } from "../../../store/rangeDragLive";
import { withLiveRange } from "../../../store/withLiveRange";
import { Button } from "../../primitives";
import NamedRangeInput from "../namedranges/NamedRangeInput";
import RowRangeFields from "./RowRangeFields";
import "./analysisInputReview.css";
import { useCurveRows } from "../../../store/useCurveRows";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../../lib/glyphPaths";

interface Props {
  toolId: string;
  singleY?: boolean;
  allowFactor?: boolean;
  supportsBatch?: boolean;
  /** Prefix of the shared input line, e.g. "Input for batch runs" where the tool's
   *  single run states a different row policy above it. */
  heading?: string;
  /** The rows this host's run really uses (default: the selection's rows and
   *  range). Curve fit's Global and custom-equation modes pass the plain
   *  analysis view, since they do not narrow. */
  policy?: AnalysisRowPolicy;
}

const keyValue = (key: number | null): string => key === null ? "-1" : String(key);

export default function AnalysisInputReview({ toolId, singleY = false, allowFactor = false, supportsBatch = false, heading = "Input", policy = ROW_POLICY.selection }: Props) {
  const stored = useAnalysisSelection((state) => toolSelectionOf(state, toolId));
  // A batch reads the worksheet's row window on EVERY worksheet (lib/batchRowWindow): the cards show the rows it will read.
  const allSheets = useApp((state) => state.datasets);
  // ...and reads every other worksheet's columns BY NAME and unit from the first worksheet's (lib/analysisSelectionBind).
  const shared = useMemo(
    () => (stored && supportsBatch ? shareBatchRowWindow(bindSelectionItems(stored, allSheets, stored.matchBy ?? "name", toolId)) : stored),
    [stored, supportsBatch, allSheets, toolId],
  );
  // A range handle dragged on the plot moves the range in this header and the cards as it goes (written on release).
  const live = useRangeDrag((state) => (state.live?.toolId === toolId ? state.live : null));
  const selection = useMemo(() => (shared && live ? { ...shared, items: shared.items.map((item, i) => (i === 0 ? withLiveRange(item, live) : item)) } : shared), [shared, live]);
  const datasets = useApp((state) => state.datasets);
  const activeId = useApp((state) => state.activeId);
  const setXKey = useApp((state) => state.setXKey);
  const setYKeys = useApp((state) => state.setYKeys);
  const updateItemRaw = useAnalysisSelection((state) => state.updateItem);
  // Always this tool's own slot, whether it owns the shared one or is parked behind another window.
  const updateItem: typeof updateItemRaw = (datasetId, patch) => updateItemRaw(datasetId, patch, toolId);
  const firstId = selection?.items[0]?.datasetId;
  const offered = useAnalysisSelection((state) => (firstId ? state.offeredRanges[firstId] : undefined));
  const [open, setOpen] = useState(true);
  const resolved = useMemo(
    () => selection ? resolveAnalysisSelection(selection, datasets) : { items: [], issues: [] },
    [selection, datasets],
  );

  // The header is the shared input line (lib/analysisInputs) over the item
  // as the run will see it (stale columns/rows already normalized away).
  const curveRows = useCurveRows();
  const firstInputs = useMemo(() => {
    const firstItem = selection?.items[0];
    return firstItem ? resolveAnalysisInputs({
      datasets, activeId, policy, followActive: selection.source === "tool-default", curveRows,
      selection: resolved.items.find((entry) => entry.selection.datasetId === firstItem.datasetId)?.selection ?? firstItem,
    }) : null;
  }, [selection, datasets, activeId, policy, resolved, curveRows]);

  if (!selection) return null;
  const applyPatch = (item: AnalysisSelectionItem, patch: Partial<Omit<AnalysisSelectionItem, "datasetId">>, primary: boolean): void => {
    // An X range is in the units of the X column it was set on: another X column drops it (rows survive).
    const xChanged = "xKey" in patch && (patch.xKey ?? null) !== item.xKey && !!item.range;
    // A column picked by hand on another worksheet is the user's: never re-bound to the first worksheet's.
    const byHand = !primary && ("yKeys" in patch || "xKey" in patch) ? { columnBinding: { by: "user" as const } } : {};
    updateItem(item.datasetId, { ...(xChanged ? { ...patch, range: null } : patch), ...byHand });
    // Keep the visible plot honest when its primary analysis roles change;
    // batch-only worksheet edits remain local to the selection contract.
    if (primary && item.datasetId === activeId) {
      if ("xKey" in patch) setXKey(patch.xKey ?? null);
      if ("yKeys" in patch && patch.yKeys) setYKeys(patch.yKeys);
    }
  };
  const summary = selection.items.length > 1
    ? `${heading}: ${selection.items.length} worksheets`
    : firstInputs ? analysisInputSummary(firstInputs, heading) : `${heading}: no worksheet`;
  const errors = resolved.issues.filter((issue) => issue.severity === "error");
  // UX10 P0-1: name the target and never claim "the current plot" for data
  // that is not on it (lib/commandTarget). The row rule is the note below.
  const target = datasets.find((entry) => entry.id === selection.items[0]?.datasetId) ?? null;
  const offPlot = target && target.id !== activeId ? target : null;
  // Copy follows state: name the chosen columns, and only ask for a choice while there is none.
  const firstItem = selection.items[0];
  const colName = (key: number | null | undefined): string | null =>
    key == null ? null : target?.data.labels[key] || `Column ${key + 1}`;
  const yName = colName(firstItem?.yKeys[0]);
  const xName = firstItem ? colName(firstItem.xKey) ?? String(target?.data.metadata.x_column_name ?? "X / time") : null;
  const chosenLine = yName ? `Analysing ${yName} against ${xName} (change below).` : "Choose the columns to analyse below.";
  const targetLine = [
    offPlot ? `${offPlot.name} is not on the focused graph.`
      : selection.source === "tool-default" ? `Follows the focused graph${target ? ` (${target.name})` : ""}.` : null,
    selection.items.length > 1 && !supportsBatch ? "Only the first worksheet is analysed by this tool."
      : selection.source !== "tool-default" ? chosenLine : null,
  ].filter(Boolean).join(" ");
  return (
    <section className="qzk-analysis-input-review" aria-label="Review analysis inputs">
      <button type="button" className="qzk-analysis-input-review-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span>{summary}</span>
        <span>{errors.length ? `${errors.length} blocked` : open ? <Icon d={CHEVRON_DOWN} /> : <Icon d={CHEVRON_RIGHT} />}</span>
      </button>
      {offered && offered.was === undefined && policy.rowRange === "narrow" && !selection.items[0]?.rowRange && offered.to < (datasets.find((d) => d.id === firstId)?.data.time.length ?? 0) && (
        // A range set elsewhere (the worksheet's "Use as row range") that this fit is not using: offered, never applied silently.
        <p className="qzk-analysis-input-line-note" role="status">
          Row range {rowRangeLabel(offered)} is set:{" "}
          <Button size="sm" onClick={() => updateItem(firstId!, { rowRange: offered })}>Use it</Button>
        </p>
      )}
      {open && (
        <div className="qzk-analysis-input-review-body">
          <div className="qzk-analysis-input-review-actions">
            <span>{targetLine}</span>
            {offPlot && <Button size="sm" onClick={() => showOnPlot(offPlot.id)}>Show it</Button>}
            <Button size="sm" onClick={() => seedAnalysisSelection(toolId, "library")}>Refresh from current selection</Button>
            <NamedRangeInput toolId={toolId} />
          </div>
          {firstInputs && <p className="qzk-analysis-input-line-note">{selection.items.length > 1 ? "First worksheet: " : ""}{analysisRowPolicyNote(firstInputs)}</p>}
          {selection.items.map((item, index) => {
            const dataset = datasets.find((entry) => entry.id === item.datasetId);
            const result = resolved.items.find((entry) => entry.selection.datasetId === item.datasetId);
            if (!dataset) return <div key={item.datasetId} className="qzk-analysis-input-card invalid">Missing worksheet: {item.datasetId}</div>;
            const columns = dataset.data.labels.map((label, column) => ({ column, label: label || `Column ${column + 1}` }));
            const factors = columns.filter((column) => isCategorical(channelModelingType(dataset, column.column)));
            const itemIssues = resolved.issues.filter((issue) => issue.datasetId === item.datasetId);
            const yValue = item.yKeys[0] ?? -1;
            return (
              <div key={item.datasetId} className={`qzk-analysis-input-card${itemIssues.some((issue) => issue.severity === "error") ? " invalid" : ""}`}>
                <div className="qzk-analysis-input-title">
                  <strong>{index + 1}. {dataset.name}</strong>
                  <span>{result?.rowCount ?? 0} analysis rows</span>
                </div>
                <div className="qzk-analysis-input-fields">
                  <label>X
                    <select className="qz-select" value={keyValue(item.xKey)} onChange={(event) => applyPatch(item, { xKey: Number(event.target.value) < 0 ? null : Number(event.target.value) }, index === 0)}>
                      <option value="-1">{String(dataset.data.metadata.x_column_name ?? "X / time")}</option>
                      {columns.map((column) => <option key={column.column} value={column.column}>{column.label}</option>)}
                    </select>
                  </label>
                  <label>{singleY ? "Y" : "Primary Y"}
                    <select className="qz-select" value={yValue} onChange={(event) => applyPatch(item, { yKeys: [Number(event.target.value)] }, index === 0)}>
                      {yValue < 0 && <option value="-1" disabled>No response available</option>}
                      {columns.map((column) => <option key={column.column} value={column.column}>{column.label}</option>)}
                    </select>
                  </label>
                  <label>Y uncertainty
                    <select className="qz-select" value={item.errorKeys[yValue] ?? -1} onChange={(event) => {
                      const error = Number(event.target.value);
                      const errorKeys = { ...item.errorKeys };
                      if (error < 0) delete errorKeys[yValue]; else errorKeys[yValue] = error;
                      // This compact picker represents one symmetric Y sigma.
                      // Choosing it replaces any prior symmetric/asymmetric Y
                      // roles for this response instead of leaving conflicting
                      // +/− bindings hidden behind the new value.
                      const errorBindings = item.errorBindings.filter((binding) =>
                        !(binding.axis === "y" && binding.target === yValue));
                      if (error >= 0) errorBindings.push({ channel: error, target: yValue, axis: "y", side: "both" });
                      updateItem(item.datasetId, { errorKeys, errorBindings });
                    }}>
                      <option value="-1">None</option>
                      {columns.filter((column) => column.column !== yValue).map((column) => <option key={column.column} value={column.column}>{column.label}</option>)}
                    </select>
                  </label>
                  {policy.rowRange === "narrow" && (
                    <RowRangeFields range={item.rowRange} rows={dataset.data.time.length} onChange={(rowRange) => updateItem(item.datasetId, { rowRange })} />
                  )}
                  {allowFactor && <label>Run by
                    <select className="qz-select" value={item.factorKeys[0] ?? -1} onChange={(event) => {
                      const factor = Number(event.target.value);
                      updateItem(item.datasetId, { factorKeys: factor < 0 ? [] : [factor] });
                    }}>
                      <option value="-1">No factor</option>
                      {factors.filter((column) => column.column !== yValue && column.column !== item.xKey).map((column) => <option key={column.column} value={column.column}>{column.label}</option>)}
                    </select>
                  </label>}
                </div>
                <div className="qzk-analysis-input-summary">
                  <span>{item.rowIds ? `${item.rowIds.length} explicitly selected rows` : "Active row filters and manual exclusions honored"}</span>
                  {item.rowRange && item.rowRange.was === undefined && item.rowRange.refused === undefined && <span>{rowRangeLabel(item.rowRange)} only{item.rowRange.namedAs ? ` (named range ${item.rowRange.namedAs})` : ""}</span>}
                  <span>{item.range ? `X range ${item.range.lo.toPrecision(5)}–${item.range.hi.toPrecision(5)}` : "Full X range"}</span>
                  {index > 0 && <span>Batch item</span>}
                </div>
                {itemIssues.map((issue) => <p key={`${issue.severity}:${issue.message}`} className={`qzk-analysis-input-issue ${issue.severity}`}>{issue.message}</p>)}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
