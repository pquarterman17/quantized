// One "Input: <sheet> · N of M rows (a excluded rows, b filtered-out rows)" line per worksheet, for a tool that reads
// several worksheets or has no input resolver of its own (Batch integrate, Resample). The words come from
// lib/rowsLeftOutLine, the same counts the shared input line prints (AnalysisInputSummary).

import { useMemo } from "react";

import { rowsLeftOutLine } from "../../../lib/rowsLeftOutLine";
import { useApp } from "../../../store/useApp";
import "./analysisInputReview.css";

export default function RowsLeftOutLines({ ids }: { ids: readonly string[] }) {
  const datasets = useApp((s) => s.datasets);
  const lines = useMemo(
    () => ids.flatMap((id) => datasets.find((d) => d.id === id) ?? []).map((d) => ({ id: d.id, text: rowsLeftOutLine(d) })),
    [ids, datasets],
  );
  if (lines.length === 0) return null;
  return (
    <div aria-label="Rows read" style={{ display: "grid", gap: 2, margin: "6px 0" }}>
      {lines.map((l) => <div key={l.id} className="qzk-analysis-input-line" style={{ marginBottom: 0 }}><span>{l.text}</span></div>)}
    </div>
  );
}

/** The line for the active worksheet, for a tool that reads its own column picks from it. */
export function ActiveRowsLeftOut() {
  const id = useApp((s) => s.activeId);
  return id ? <RowsLeftOutLines ids={[id]} /> : null;
}
