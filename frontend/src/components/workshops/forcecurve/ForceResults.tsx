// Force-curve window, results: the table, the steps taken, the notes and the
// two plots, and the exports.

import { useMemo, useState } from "react";

import { forceFigure, type ForceFigureFormat } from "../../../lib/api/forceCurve";
import { csvBlob } from "../../../lib/csvCell";
import { saveBlob } from "../../../lib/download";
import { Button, Select } from "../../primitives";
import { DataTable } from "../../primitives/DataTable";
import SmallUPlot from "../SmallUPlot";
import { forceBody } from "./forceRequest";
import { forceCurveCsv, forceReport, forceRows, forceSteps, forceTableCsv } from "./forceTable";
import { rawPlot, resultPlot } from "./forcePlot";
import type { ForceState } from "./useForceCurve";

type Kind = "png" | "pdf" | "svg" | "table" | "curve" | "report";
const KINDS: { value: Kind; label: string }[] = [
  { value: "png", label: "Figure (PNG)" }, { value: "pdf", label: "Figure (PDF)" }, { value: "svg", label: "Figure (SVG)" },
  { value: "table", label: "Table (CSV)" }, { value: "curve", label: "Curve data (CSV)" }, { value: "report", label: "Report (text)" },
];

export default function ForceResults({ g, curve }: { g: ForceState; curve: { z: number[]; y: number[]; yr: number[] | null; zr: number[] | null } | null }) {
  const res = g.result;
  const [kind, setKind] = useState<Kind>("png");
  const [status, setStatus] = useState<string | null>(null);
  const plots = useMemo(() => (res ? { main: resultPlot(res), raw: rawPlot(res) } : null), [res]);
  if (!res || !plots) return null;
  const safe = g.fileName.replace(/[^\w.-]+/g, "_");
  const rows = forceRows(res);
  async function save(): Promise<void> {
    setStatus(null);
    try {
      if (!res) return;
      if (kind === "table") saveBlob(csvBlob(forceTableCsv(g.fileName, res)), `${safe}-force-table.csv`);
      else if (kind === "curve") saveBlob(csvBlob(forceCurveCsv(res)), `${safe}-force-curve.csv`);
      else if (kind === "report") saveBlob(new Blob([forceReport(g.fileName, res, g.header?.notes ?? [])], { type: "text/plain" }), `${safe}-force-report.txt`);
      else {
        if (!curve) throw new Error("The curve is not loaded.");
        const body = forceBody(g.s, curve.z, curve.y, curve.yr, curve.zr);
        if (typeof body === "string") throw new Error(body);
        await forceFigure(body, kind as ForceFigureFormat, g.fileName, `${safe}-force-distance`);
      }
      setStatus("Saved.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not save.");
    }
  }
  return (
    <>
      <div style={{ marginTop: 12 }}>
        <SmallUPlot payload={plots.main.payload} refLines={plots.main.refLines} label={`Force curve, ${plots.main.what}`} height={230} />
      </div>
      <div className="qzk-ds-meta" style={{ marginTop: 2 }}>
        <span style={{ color: "var(--series-1, #0072B2)" }}>━</span> approach &nbsp;
        <span style={{ color: "var(--series-2, #D55E00)" }}>━</span> retract &nbsp; dashed lines: baseline at zero{res.branches.every((b) => b.separation) ? " and contact point at separation zero" : ""}
      </div>
      <div style={{ marginTop: 8 }}>
        <DataTable
          columns={["quantity", "value", "±", "unit", "source or reason"]}
          rows={rows.map((r) => [r.label, r.value, r.error, r.value === "—" ? "" : r.unit, r.value === "—" ? r.note : r.source])}
        />
      </div>
      {res.warnings.map((w) => <div key={w} className="qzk-ds-meta" role="alert" style={{ marginTop: 6, color: "var(--warn)" }}>{w}</div>)}
      {res.notes.map((n) => <div key={n} className="qzk-ds-meta" role="status" style={{ marginTop: 6 }}>{n}</div>)}
      <details style={{ marginTop: 8 }}>
        <summary><strong>How these numbers came about</strong></summary>
        <ol style={{ margin: "6px 0 0 18px", padding: 0 }}>{forceSteps(res, g.fileName).map((l) => <li key={l} className="qzk-ds-meta" style={{ marginBottom: 3 }}>{l}</li>)}</ol>
        <div style={{ marginTop: 8 }}>
          <SmallUPlot payload={plots.raw.payload} refLines={plots.raw.refLines} label="Force curve, deflection against Z as measured" height={190} />
        </div>
      </details>
      <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
        <Select aria-label="Export kind" options={KINDS} value={kind} onChange={(e) => setKind(e.target.value as Kind)} />
        <Button size="sm" onClick={() => void save()}>Save</Button>
        <Button size="sm" disabled={!!g.addDisabledReason} title={g.addDisabledReason ?? "Add the force curve to the Library as a worksheet"} onClick={g.addToLibrary}>Add to Library</Button>
        {status && <span className="qzk-ds-meta" role="status">{status}</span>}
      </div>
    </>
  );
}
