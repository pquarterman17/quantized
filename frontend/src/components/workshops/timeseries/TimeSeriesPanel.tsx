// Time series workshop (GAP_AUDIT_9 G13), view: ACF/PACF, stationarity (ADF,
// KPSS), classical decomposition, change points and ARIMA for one channel of
// the active worksheet (long-log drift: chamber pressure, temperature,
// cryostat stability). A result shows as the result book (Save result, table
// actions); "Add as worksheet" still commits it as a linked worksheet (state: ./useTimeSeries).

import { useState } from "react";

import ToolWindow from "../../overlays/ToolWindow";
import { Button, Select } from "../../primitives";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import { lazyRegion } from "../../../lib/lazyRegion";
import { useToolResultRequest } from "../../../store/toolResultRequest";
import { useAnalysisExtras } from "../../../store/analysisExtras";
import { useActiveDataset, useApp } from "../../../store/useApp";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { useReplacingName } from "../resultcommit/useReplacingName";
import AnalysisInputSummary from "../analysisselection/AnalysisInputSummary";
import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import { columnName, plotXMismatch } from "../analysisselection/plotXGuard";
import TsForms from "./TsForms";
import { useRevealResult } from "../resultbook/useRevealResult";
import TsResultBook from "./TsResultBook";
import { TS_TABS, type TsTab } from "./timeSeriesRun";
import { useTimeSeries } from "./useTimeSeries";

// Named settings: the shared preset bar, lazy.
const TimeSeriesPresetBar = lazyRegion(() => import("./TimeSeriesPresetBar"), "Presets");

export default function TimeSeriesPanel() {
  const hide = useAnalysisExtras((s) => s.hide);
  const t = useTimeSeries();
  const active = useActiveDataset();
  const plotX = useApp((s) => s.xKey);
  const resultRef = useRevealResult(t.result);
  const replacing = useReplacingName("time-series", active?.id);
  // Opened from a saved result (its request is waiting at mount): the result outranks a preset.
  const [fromResult] = useState(() => useToolResultRequest.getState().timeSeries !== null);
  return (
    <ToolWindow id="time-series" title="Time series" width={460} onClose={() => hide("time-series")}>
      <ReopenBanner tool="time-series" />
      {!t.hasData ? (
        <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>Select a dataset to analyze.</div>
      ) : (
        <>
          <TimeSeriesPresetBar t={t} fromResult={fromResult} />
          <AnalysisInputSummary inputs={t.inputs} />
          <AnalysisRangeSection toolId="time-series" active={active} noun="Time series range" testId="time-series-range"
            xName={active ? columnName(active, null) : undefined}
            dragDisabled={active ? plotXMismatch(active, null, plotX) : undefined} />
          <div style={{ marginTop: 8 }}>
            <label className="qzk-field-lbl">Series (channel against the X column)</label>
            <Select aria-label="Series" options={t.columns.map((c) => ({ value: String(c.index), label: c.label }))}
              value={String(t.col)} onChange={(e) => t.setCol(Number(e.target.value))} />
          </div>
          <div style={{ marginTop: 8 }}>
            <SegmentedControl<TsTab> aria-label="Time-series tool" options={TS_TABS.map((x) => ({ value: x.id, label: x.label }))} value={t.tab} onChange={t.setTab} />
          </div>
          <TsForms t={t} />
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
            <Button size="sm" disabled={!!t.problem || t.busy} title={t.problem ?? undefined} onClick={() => void t.run()}>{t.busy ? "Running…" : "Run"}</Button>
            <Button size="sm" disabled={!t.canCommit} title={t.commitReason ?? (replacing ? "Replace the output worksheet with this result (one undo step)" : "Add the result as a linked worksheet (one undo step; a repeat adds nothing)")} onClick={t.commit}>{replacing ? `Replace “${replacing}”` : "Add as worksheet"}</Button>
          </div>
          {t.commitReason && !t.busy && !t.stale && <div className="qzk-ds-meta" data-testid="add-disabled-reason" style={{ marginTop: 6, color: "var(--text-faint)" }}>{t.commitReason}</div>}
          {t.problem && <div className="qzk-ds-meta" style={{ marginTop: 6, color: "var(--text-faint)" }}>{t.problem}</div>}
          {t.error && <div className="qzk-ds-meta" role="alert" style={{ marginTop: 6, color: "var(--warn, var(--text-faint))" }}>{t.error}</div>}
          {t.done && <div className="qzk-ds-meta" style={{ marginTop: 6 }}>{t.done}</div>}
          {t.stale && !t.busy && <div className="qzk-ds-meta" style={{ marginTop: 6, color: "var(--text-faint)" }}>The series or settings changed since the last run; run again.</div>}
          <div ref={resultRef}><TsResultBook t={t} /></div>
        </>
      )}
    </ToolWindow>
  );
}
