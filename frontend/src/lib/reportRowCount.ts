// The row state of the worksheet a report came from. When rows are excluded or
// filtered out, the report says so, in the words the panels use ("rowTally"), so
// a reader of the exported Word or HTML file can tell a filtered worksheet from
// an unfiltered one. It states the WORKSHEET, not the rows a tool used: a region
// gadget, a saved fit or a tool that keeps excluded rows uses others, and
// "Rows used: 53" would be false there.

import { rowStateCounts, rowTally } from "./analysisInputs";
import type { ReportSheet } from "./report";
import type { Dataset } from "./types";

const PREFIX = "Worksheet rows: ";

/** "Worksheet rows: 53 of 105 active in a.csv when this report was made (0 excluded rows, 52 filtered-out rows).", or "" when no row is dropped. */
export function reportRowCountLine(dataset: Dataset): string {
  const counts = rowStateCounts(dataset);
  if (counts.excludedCount + counts.filteredCount === 0) return "";
  const total = dataset.data.time.length;
  const active = total - counts.excludedCount - counts.filteredCount;
  return `${PREFIX}${active.toLocaleString()} of ${total.toLocaleString()} active in ${dataset.name} when this report was made${rowTally(counts)}.`;
}

/** `report` with one "Worksheet rows" text block per source worksheet that has dropped rows, at the top of the first section. */
export function stampReportRowCount(
  report: ReportSheet,
  datasets: readonly Dataset[],
  fallbackDatasetId?: string | null,
): ReportSheet {
  const ids = new Set((report.source_refs ?? []).filter((ref) => ref.kind === "dataset").map((ref) => ref.id));
  if (fallbackDatasetId) ids.add(fallbackDatasetId);
  const first = report.sections?.[0]; // a report with no section has no place for the line; it must still land
  if (!first || first.blocks.some((b) => b.type === "text" && b.text.startsWith(PREFIX))) return report;
  const lines = datasets.filter((d) => ids.has(d.id)).map(reportRowCountLine).filter(Boolean);
  if (lines.length === 0) return report;
  const blocks = lines.map((text) => ({ type: "text" as const, text }));
  return { ...report, sections: [{ ...first, blocks: [...blocks, ...first.blocks] }, ...report.sections.slice(1)] };
}
