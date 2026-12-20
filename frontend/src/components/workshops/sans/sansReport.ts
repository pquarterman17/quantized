// Small-angle scattering window: the report sheet (pure). The headline, the results table (full
// numbers with errors and units), the settings that were used and what the fit warned about, then
// the figure. Plain blocks, so the report exports to HTML and Word like any other.

import type { ReportFigureBlock, ReportSheet, ReportSourceRef } from "../../../lib/report";
import type { SansRow } from "./sansTable";

export interface SansReportInput {
  title: string;
  headline: string;
  rows: readonly SansRow[] | null;
  settings: readonly string[];
  notes: readonly string[];
  figure: ReportFigureBlock | null;
  refs: readonly ReportSourceRef[];
}

export function sansReportSheet(i: SansReportInput, now: Date = new Date()): ReportSheet {
  const result: ReportSheet["sections"][number] = {
    title: "Result",
    blocks: [{ type: "text", text: i.headline }],
  };
  if (i.rows) {
    result.blocks.push({
      type: "params",
      caption: "Fitted quantities",
      params: i.rows.map((r) => ({
        name: r.quantity,
        value: r.value,
        ...(r.error !== null && Number.isFinite(r.error) ? { error: r.error } : {}),
        ...(r.unit ? { unit: r.unit } : {}),
      })),
    });
  }
  const sections: ReportSheet["sections"] = [result];
  sections.push({ title: "Settings", blocks: i.settings.map((text) => ({ type: "text" as const, text })) });
  if (i.notes.length) sections.push({ title: "Notes", blocks: i.notes.map((text) => ({ type: "text" as const, text })) });
  if (i.figure) sections.push({ title: "Figure", blocks: [i.figure] });
  return {
    title: i.title,
    sections,
    source_refs: [...i.refs],
    created: now.toISOString().replace(/\.\d{3}Z$/, "+00:00"),
  };
}
