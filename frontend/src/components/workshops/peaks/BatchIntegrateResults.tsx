// Batch integrate — the dataset x window result table, its CSV export, and
// the trend dataset (integrated intensity vs a metadata field) for the library.

import { fmtNum } from "../../../lib/format";
import { pathId } from "../../../lib/metadataKeys";
import { toast } from "../../../store/toasts";
import { Button, Select } from "../../primitives";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { DataTable } from "../../primitives/DataTable";
import type { BatchIntegrateState } from "./useBatchIntegrate";

const STALE_REASON = "Integrate again: the inputs changed after this run.";
const cell = (v: number | null) => (v === null ? "—" : fmtNum(v));

/** "film.csv, window 2: reason". The window is named only when there are several and the reason does not name it itself. */
export function problemLine(dataset: string, window: string | number, reason: string, manyWindows: boolean): string {
  return `${dataset}${manyWindows && !/^window /.test(reason) ? `, window ${window}` : ""}: ${reason}`;
}

export default function BatchIntegrateResults({ b }: { b: BatchIntegrateState }) {
  if (!b.rows) return null;
  const manyWindows = new Set(b.rows.map((r) => r.window)).size > 1;
  const rows = b.rows.map((r) => [
    r.dataset,
    `${r.window} (${fmtNum(r.lo)}–${fmtNum(r.hi)})`,
    cell(r.area),
    cell(r.centroid),
    cell(r.fwhm),
    cell(r.height),
    // One word: the whole reason is in the list under the table (a sentence here made a tall, narrow column).
    r.status === "ok" ? (r.note ? <span title={r.note} style={{ whiteSpace: "nowrap" }}>ok, see note</span> : "ok") : <span title={r.error ?? undefined} style={{ color: "var(--danger)", whiteSpace: "nowrap" }}>failed</span>,
  ]);

  const addTrend = () => {
    const out = b.addTrend();
    if (!out) return;
    const skipped = out.skipped.length ? ` (${out.skipped.length} skipped: ${out.skipped.join("; ")})` : "";
    if (!out.id) toast(`no dataset could be added to the trend${skipped}`, "danger");
    else toast(`trend ${out.replaced ? "replaced" : "added to the library"}${skipped}`, out.skipped.length ? "info" : undefined);
  };

  return (
    <div style={{ marginTop: 10 }}>
      {b.stale && <OutOfDateNote block>the datasets, windows, baseline or alignment changed after this run. Integrate again to export it or add the trend.</OutOfDateNote>}
      <div role="region" aria-label="batch integration results" style={{ maxHeight: 240, overflow: "auto" }}>
        <DataTable columns={["dataset", "window", "area", "centroid", "FWHM", "height", "status"]} rows={rows} />
        {/* The reasons have the full width, not the status cell's. */}
        {b.rows.some((r) => r.status !== "ok" || r.note) && (
          <ul aria-label="batch integration problems" style={{ margin: "4px 0 0", paddingLeft: 16, userSelect: "text" }}>
            {b.rows.filter((r) => r.status !== "ok" || r.note).map((r, i) => <li key={`${r.dataset}${i}`}>{problemLine(r.dataset, r.window, r.error ?? r.note ?? "", manyWindows)}</li>)}
          </ul>
        )}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
        <Button size="sm" disabled={b.stale} title={b.stale ? STALE_REASON : undefined} onClick={b.exportCsv}>Export CSV</Button>
        <span className="qzk-field-lbl" style={{ margin: 0, marginLeft: "auto" }}>Trend x</span>
        <Select
          aria-label="trend x field"
          options={[{ value: "", label: "Dataset order" }, ...b.fields.map((f) => ({ value: pathId(f.path), label: f.label }))]}
          value={b.xField}
          onChange={(e) => b.setXField(e.target.value)}
        />
        <Button size="sm" disabled={b.stale} title={b.stale ? STALE_REASON : "One row per dataset: area, centroid and FWHM of each window."} onClick={addTrend}>
          Add trend dataset
        </Button>
      </div>
    </div>
  );
}
