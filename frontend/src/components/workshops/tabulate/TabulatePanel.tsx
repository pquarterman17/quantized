// Tabulate workshop — view (v2, JMP_GAP_PLAN J6). A draggable ToolWindow: drop
// up to 3 categorical columns into the Group by well (nested, outermost
// first) and one or more columns into the Value well, pick the stat set, and
// see a live nested summary table — export it as a new dataset, copy it as
// TSV (group LABELS, never ordinal codes), or emit it as a #36 report. Thin —
// the group-by math lives in lib/tabulate, the state in useTabulate, the
// table/stat-picker rendering in TabulateTable/TabulateStatPicker.

import { copyText } from "../../../lib/clipboard";
import { toast } from "../../../store/toasts";
import { useActiveDataset, useApp } from "../../../store/useApp";
import ZoneWell from "../graphbuilder/ZoneWell";
import ToolWindow from "../../overlays/ToolWindow";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { useReopenScope } from "../resultcommit/useReopenSession";
import { Switch } from "../../primitives/Switch";
import { Button } from "../../primitives";
import { lazyRegion } from "../../../lib/lazyRegion";
import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import ToolInputSummary from "../analysisselection/ToolInputSummary";
import TabulateStatPicker from "./TabulateStatPicker";
import TabulateTable from "./TabulateTable";
import { MAX_GROUP_COLS, useTabulate } from "./useTabulate";

// Named settings: the shared preset bar, lazy.
const TabulatePresetBar = lazyRegion(() => import("./TabulatePresetBar"), "Presets");

const rejectForeignDrop = () => toast("dropped a chip from a different dataset", "info");

function TabulatePanelBody() {
  const setOpen = useApp((s) => s.setTabulateOpen);
  const setStatus = useApp((s) => s.setStatus);
  const t = useTabulate();
  const active = useActiveDataset();

  async function copy(): Promise<void> {
    const payload = await t.copyTSV();
    if (!payload) return;
    const ok = await copyText(payload.text);
    setStatus(ok ? `copied ${payload.rows} rows to clipboard` : "clipboard unavailable");
  }

  return (
    <ToolWindow id="tabulate" title="Tabulate" width={620} onClose={() => setOpen(false)}>
      <ReopenBanner tool="tabulate" />
      {!t.hasData ? (
        <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>
          Select a dataset to summarize.
        </div>
      ) : (
        <>
          <TabulatePresetBar t={t} />
          <ToolInputSummary noX load={false} columns={[...t.groupCols, ...t.valueCols]} subset={{ toolId: "tabulate", noun: "Tabulate range", min: 1 }} />
          <AnalysisRangeSection toolId="tabulate" active={active} noun="Tabulate range" rowsOnly />
          <div className="qzk-zone-wells">
            <ZoneWell
              title="Group by"
              hint={`nested, up to ${MAX_GROUP_COLS}`}
              datasetId={t.datasetId}
              options={t.groupCols.length >= MAX_GROUP_COLS ? [] : t.columns}
              assigned={t.groupCols.map((c, i) => ({ channel: c, label: t.groupLabels[i] }))}
              multiple
              onAssign={t.addGroupCol}
              onRemove={t.removeGroupCol}
              onMove={t.moveGroupCol}
              onReject={rejectForeignDrop}
            />
            <ZoneWell
              title="Value"
              hint="columns to summarize"
              datasetId={t.datasetId}
              options={t.columns}
              assigned={t.valueCols.map((c, i) => ({ channel: c, label: t.valueLabels[i] }))}
              multiple
              onAssign={t.addValueCol}
              onRemove={t.removeValueCol}
              onMove={t.moveValueCol}
              onReject={rejectForeignDrop}
            />
          </div>

          <TabulateStatPicker selected={t.statKeys} onToggle={t.toggleStat} />

          <div style={{ marginTop: 8 }}>
            <Switch checked={t.grandTotal} onChange={t.setGrandTotal} label="Grand total row" />
          </div>

          {!t.groupIsCategorical && t.rows.length > 30 && (
            <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--warn, var(--text-faint))" }}>
              {t.rows.length} rows — one of the group columns looks continuous; pick
              categorical columns to group by.
            </div>
          )}

          {t.previewNote && <div className="qzk-helptext" role="status" style={{ marginTop: 8, color: "var(--warn, var(--text-faint))" }}>{t.previewNote}</div>}

          <TabulateTable
            groupLabels={t.groupLabels}
            valueLabels={t.valueLabels}
            statKeys={t.statKeys}
            rows={t.rows}
            levelLabel={t.levelLabel}
          />

          <div className="qzk-win-actions" style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <Button
              variant="primary"
              size="sm"
              disabled={!t.rows.length || t.exportDisabledReason != null}
              title={t.exportDisabledReason ?? undefined}
              onClick={t.exportDataset}
              style={{ flex: 1 }}
            >
              {t.replacing ? `Replace “${t.replacing}”` : "Export → dataset"}
            </Button>
            <Button size="sm" disabled={!t.rows.length} onClick={() => void copy()} style={{ flex: 1 }}>
              Copy TSV
            </Button>
            <Button
              size="sm"
              disabled={!t.rows.length || t.reportBusy}
              onClick={() => void t.toReport()}
              style={{ flex: 1 }}
            >
              {t.reportBusy ? "Adding…" : "Add to report"}
            </Button>
          </div>
        </>
      )}
    </ToolWindow>
  );
}

/** Remounts the body for each "Open in <tool>" session (it seeds once, at mount). */
export default function TabulatePanel() {
  return <TabulatePanelBody key={useReopenScope("tabulate")} />;
}
