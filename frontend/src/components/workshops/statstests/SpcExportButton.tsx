// "Export figure" for a control chart: the backend renders the chart's own per-point limits with
// matplotlib (vector PDF by default). Cancellable like every export (store/pendingOps).

import { useState } from "react";

import { exportSpcChartFigure } from "../../../lib/api/exportSpc";
import type { ControlChartResult } from "../../../lib/api/statsTestsSpc";
import { spcFigureSpec } from "../../../lib/spcFigureSpec";
import { runCancellable } from "../../../store/pendingOpActions";
import { useApp } from "../../../store/useApp";
import { Button } from "../../primitives";

export default function SpcExportButton({ result, names }: { result: ControlChartResult; names?: string[] }) {
  const setStatus = useApp((s) => s.setStatus);
  const [busy, setBusy] = useState(false);
  async function run(): Promise<void> {
    setBusy(true);
    try {
      const done = await runCancellable("Exporting control chart…", (signal) => exportSpcChartFigure(spcFigureSpec(result, names), signal));
      setStatus(done ? "exported control chart figure" : "export cancelled");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "export failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button size="sm" disabled={busy} onClick={() => void run()} title="Save this chart as a vector PDF, with the same limits as the table.">
      {busy ? "Exporting…" : "Export figure"}
    </Button>
  );
}
