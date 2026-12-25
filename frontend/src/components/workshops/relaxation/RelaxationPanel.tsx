// Relaxation fits — relaxation time against temperature, Arrhenius vs
// Vogel-Fulcher-Tammann. A draggable ToolWindow; state is ./useRelaxation, the
// pure rules ./relaxation.

import { useMemo } from "react";

import { useAnalysisExtras } from "../../../store/analysisExtras";
import ToolWindow from "../../overlays/ToolWindow";
import { Button, Select } from "../../primitives";
import { DataTable } from "../../primitives/DataTable";
import { pickOptions } from "../analysisextras/columnPicks";
import { ActiveRowsLeftOut } from "../analysisselection/RowsLeftOutLines";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { useReopenScope } from "../resultcommit/useReopenSession";
import SmallUPlot from "../SmallUPlot";
import { OutOfDateNote, WorkbenchMessage } from "../workbench/WorkbenchParts";
import { arrheniusPlot, paramRows, relaxationStruct } from "./relaxation";
import { useRelaxation } from "./useRelaxation";

const field = { flex: "1 1 140px", minWidth: 0 } as const;

export default function RelaxationPanel() {
  return <RelaxationBody key={useReopenScope("relaxation")} />;
}

function RelaxationBody() {
  const hide = useAnalysisExtras((s) => s.hide);
  const c = useRelaxation();
  const run = c.run;
  const plot = useMemo(() => run && arrheniusPlot(run.t, run.tau, run.res), [run]);
  return (
    <ToolWindow id="relaxation" title="Relaxation time fits" width={460} onClose={() => hide("relaxation")}>
      <ReopenBanner tool="relaxation" />
      <form onSubmit={(e) => { e.preventDefault(); void c.start(); }}>
        <div className="qzk-helptext" style={{ marginTop: 0 }}>
          ln τ = ln τ₀ + Eₐ / k_B(T − T₀), with T₀ = 0 (Arrhenius) or fitted (Vogel–Fulcher–Tammann).
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
          <label style={field}>
            <span className="qzk-field-lbl">Temperature (K)</span>
            <Select aria-label="Temperature column" options={pickOptions(c.columns)} value={String(c.tCol)} onChange={(e) => c.setTCol(Number(e.target.value))} />
          </label>
          <label style={field}>
            <span className="qzk-field-lbl">Relaxation time τ</span>
            <Select aria-label="Relaxation time column" options={pickOptions(c.columns)} value={String(c.tauCol)} onChange={(e) => c.setTauCol(Number(e.target.value))} />
          </label>
        </div>
        {c.hasData && <ActiveRowsLeftOut />}
        <Button type="submit" variant="primary" size="sm" disabled={c.busy || c.block !== null} disabledReason={c.busy ? "Still working; wait for it to finish." : c.block} style={{ marginTop: 10, width: "100%" }}>
          {c.busy ? "Fitting…" : "Fit both laws"}
        </Button>
      </form>
      {c.block && <div className="qzk-helptext" style={{ marginTop: 4 }}>{c.block}</div>}
      <WorkbenchMessage error={c.error} />
      {run && plot && (
        <div style={{ marginTop: 10 }}>
          {c.stale && <OutOfDateNote block>the data or column picks changed after this fit. Fit again.</OutOfDateNote>}
          <div role="status" className="qzk-ds-meta">
            <b>{run.res.preferred}</b> is preferred (lower BIC; ΔBIC = {run.res.deltaBIC == null ? "—" : Math.abs(run.res.deltaBIC).toPrecision(3)}).
          </div>
          <SmallUPlot payload={plot} label="ln tau against inverse temperature" height={180} yAxisLabel="ln τ" compact />
          <div role="region" aria-label="relaxation parameters" className="qzk-nowrap-table qzk-dense-table" style={{ overflowX: "auto", marginTop: 6 }}>
            <DataTable columns={["parameter", "Arrhenius", "VFT"]} rows={paramRows(run.res, run.tauUnit).map((r) => [r.name, r.arrhenius, r.vft])} />
          </div>
          <div style={{ marginTop: 8 }}>
            <Button
              size="sm"
              disabled={c.stale}
              title={c.stale ? "Fit again: the inputs changed." : "τ with both fitted curves, and the parameters in its properties."}
              onClick={() => c.commit(relaxationStruct(run.t, run.tau, run.res, { tau: run.tauUnit }, { tColumn: run.tCol, tauColumn: run.tauCol }))}
            >
              Add to Library
            </Button>
          </div>
        </div>
      )}
    </ToolWindow>
  );
}
