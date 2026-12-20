// Which rows a report was computed on. A report built from a worksheet that has
// excluded rows or a Data filter says how many rows were used and how many were
// dropped, in the words the panels use ("rowTally"), so a reader of the exported
// Word or HTML file can tell a filtered analysis from an unfiltered one.

import { rowStateCounts, rowTally } from "./analysisInputs";
import type { ReportSheet } from "./report";
import type { Dataset } from "./types";

const PREFIX = "Rows used: ";

/** "Rows used: 53 of 105 rows (0 excluded rows, 52 filtered-out rows) in a.csv", or "" when no row is dropped. */
export function reportRowCountLine(dataset: Dataset): string {
  const counts = rowStateCounts(dataset);
  if (counts.excludedCount + counts.filteredCount === 0) return "";
  const total = dataset.data.time.length;
  const used = total - counts.excludedCount - counts.filteredCount;
  return `${PREFIX}${used.toLocaleString()} of ${total.toLocaleString()} rows${rowTally(counts)} in ${dataset.name}`;
}

/** `report` with one "Rows used" text block per source worksheet that has dropped rows, at the top of the first section. */
export function stampReportRowCount(
  report: ReportSheet,
  datasets: readonly Dataset[],
  fallbackDatasetId?: string | null,
): ReportSheet {
  const ids = new Set((report.source_refs ?? []).filter((ref) => ref.kind === "dataset").map((ref) => ref.id));
  if (fallbackDatasetId) ids.add(fallbackDatasetId);
  const first = report.sections[0];
  if (!first || first.blocks.some((b) => b.type === "text" && b.text.startsWith(PREFIX))) return report;
  const lines = datasets.filter((d) => ids.has(d.id)).map(reportRowCountLine).filter(Boolean);
  if (lines.length === 0) return report;
  const blocks = lines.map((text) => ({ type: "text" as const, text }));
  return { ...report, sections: [{ ...first, blocks: [...blocks, ...first.blocks] }, ...report.sections.slice(1)] };
}
