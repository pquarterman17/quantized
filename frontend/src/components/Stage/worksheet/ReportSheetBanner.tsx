// A fit report worksheet says what it is and, when its numbers no longer match the fit or its
// data, that they are old (lib/fitReportSheet.ts; plan item 61, W42). Never silent.

import { reportSheetStatus } from "../../../lib/fitReportSheet";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";

export default function ReportSheetBanner({ ds }: { ds: Dataset }) {
  // A primitive snapshot (stable): null = not a report sheet, "" = current, else why it is old.
  const why = useApp((s) => {
    const st = reportSheetStatus(ds, s.analysisResults, s.datasets, s.staleDatasets);
    return st ? (st.kind === "stale" ? st.reason : "") : null;
  });
  if (why === null) return null;
  const stale = why !== "";
  return (
    <div className="qzk-ds-meta" role={stale ? "alert" : "note"} style={{ padding: "4px 8px", whiteSpace: "normal", color: stale ? "var(--danger)" : "var(--text-faint)" }}>
      {stale
        ? `Fit report, out of date: ${why}. Recalculate the fit, then choose Update report sheet in Curve fit > Fit report.`
        : "Fit report: read only. It follows its fit; it says so here when the data or the fit change."}
    </div>
  );
}
