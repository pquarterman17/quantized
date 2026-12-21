// "Add to report" for the analysis windows that had no way to send a result to a report (X-ray
// Scherrer, Williamson-Hall, Pawley and film thickness; magnetometry loop, Curie-Weiss and transition).
// One pure builder for all of them: each window hands over what it SHOWS (the numbers with their
// errors and units, the method and its settings, the warnings, the source worksheet and the figure)
// and this lays it out the same way every time. Plain blocks, so the report exports to HTML, Word and
// LaTeX like any other. No React or store imports.

import type { ReportFigureBlock, ReportParam, ReportSheet, ReportSourceRef } from "./report";

/** One row of a window's result table. A text value (a sentence the window prints instead of a number) is kept as text. */
export interface WindowReportRow {
  name: string;
  value: number | string | null;
  error?: number | null;
  unit?: string;
}

/** What a window hands over. Every field is the window's own text or number, not a rewording. */
export interface WindowReportInput {
  /** The report's title, e.g. "Williamson-Hall - sample.xy". */
  title: string;
  /** The window's name, used for the section titles. */
  window: string;
  /** One sentence naming the result, or "". */
  headline?: string;
  rows: readonly WindowReportRow[];
  /** Further tables the window shows (a peak list, the per-sweep results). */
  tables?: readonly { caption: string; columns: readonly string[]; rows: readonly (string | number | null)[][] }[];
  /** The method and its settings, one sentence each, as the window's own controls say them. */
  settings: readonly string[];
  /** The warnings and notes the window shows beside the result. */
  warnings: readonly string[];
  notes?: readonly string[];
  /** The worksheet the numbers came from, and the rows of it that were used, in words. */
  source: { name: string; rows?: string } | null;
  figure: ReportFigureBlock | null;
  refs: readonly ReportSourceRef[];
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The numeric rows as a params block, the text rows as sentences ("Grain size: undefined (intercept <= 0)"). */
export function windowResultBlocks(rows: readonly WindowReportRow[]): ReportSheet["sections"][number]["blocks"] {
  const params: ReportParam[] = [];
  const words: string[] = [];
  for (const r of rows) {
    if (typeof r.value === "string") { words.push(`${r.name}: ${r.value}`); continue; }
    params.push({
      name: r.name,
      value: finite(r.value) ? r.value : null,
      ...(finite(r.error) && r.error > 0 ? { error: r.error } : {}),
      ...(r.unit ? { unit: r.unit } : {}),
    });
  }
  return [
    ...(params.length ? [{ type: "params" as const, caption: "Result", params }] : []),
    ...words.map((text) => ({ type: "text" as const, text })),
  ];
}

export function windowReportSheet(i: WindowReportInput, now: Date = new Date()): ReportSheet {
  const result: ReportSheet["sections"][number] = {
    title: "Result",
    blocks: [...(i.headline ? [{ type: "text" as const, text: i.headline }] : []), ...windowResultBlocks(i.rows)],
  };
  for (const t of i.tables ?? []) {
    result.blocks.push({ type: "table", caption: t.caption, columns: [...t.columns], rows: t.rows.map((r) => [...r]) });
  }
  const sections: ReportSheet["sections"] = [result];
  const sourceLines = i.source ? [`Worksheet: ${i.source.name}.`, ...(i.source.rows ? [i.source.rows] : [])] : [];
  sections.push({ title: "Method and settings", blocks: [...sourceLines, ...i.settings].map((text) => ({ type: "text" as const, text })) });
  if (i.warnings.length) sections.push({ title: "Warnings", blocks: i.warnings.map((text) => ({ type: "text" as const, text })) });
  if (i.notes?.length) sections.push({ title: "Notes", blocks: i.notes.map((text) => ({ type: "text" as const, text })) });
  if (i.figure) sections.push({ title: "Figure", blocks: [i.figure] });
  return {
    title: i.title,
    sections,
    source_refs: [...i.refs],
    created: now.toISOString().replace(/\.\d{3}Z$/, "+00:00"),
  };
}
