// Surface a DataStruct's free-form .metadata dict (instrument header fields —
// sample, temperature, comments, raw header keys…) for the Inspector card. Pure
// + testable; the card just renders these rows.

import { tsvCell } from "./csvCell";
import { PREVIEW_SOURCE_ROWS } from "./rowSidecars";

/** Format a metadata value for display: scalars as-is, objects/arrays as compact
 *  JSON, null/undefined as a dash. */
export function formatMetaValue(v: unknown): string {
  if (v == null) return "—";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

/** Wiring/provenance keys hidden from ordinary metadata display: the plot-x
 *  hints (`x_column_name`/`x_column_unit`) are wiring, not instrument
 *  metadata, and already shown as the X column; the Origin provenance keys
 *  (`origin_results_log[_records]`, `origin_notes`, `origin_report_sheets`,
 *  `origin_text_columns`, the `.opju` worksheet losses / fidelity report and
 *  the X-axis reason) have their own dedicated Inspector card
 *  (OriginProvenanceCard) that renders them readably instead of as raw
 *  text/JSON rows; `preview_source_rows` (`lib/rowSidecars.PREVIEW_SOURCE_ROWS`)
 *  is WIRING — which source row each row of a still-loading book's preview is
 *  — and `formatMetaValue` would render it as one JSON row of up to 200
 *  integers in a card meant for instrument header fields.
 *
 *  Exported (as `isHiddenMetadataKey`) so `lib/metadataKeys.ts`'s "metadata →
 *  factors" candidate list checks the SAME set — a key hidden here (e.g.
 *  `origin_notes`) must never be offered as a promotable/unifiable factor
 *  field either; the two lists diverging was a real bug (P2.5 review). */
const HIDDEN_METADATA_KEYS = new Set([
  "x_column_name",
  "x_column_unit",
  "origin_results_log",
  "origin_results_log_records",
  "origin_notes",
  "origin_report_sheets",
  "origin_fit_sessions",
  "origin_text_columns",
  "origin_worksheet_losses",
  "origin_worksheet_fidelity",
  "x_column_unrecovered_reason",
  "origin_worksheet_unavailable",
  PREVIEW_SOURCE_ROWS,
  "first_plot", // wiring: the import-time first-plot pick (lib/firstPlot.ts)
]);

/** Every private `__quantized_` sidecar key (fit row ids, cell notes, masked cells, input row range, source rows) is
 *  wiring too, hidden by its prefix so a new one needs no entry here. */
export function isHiddenMetadataKey(key: string): boolean {
  return key.startsWith("__quantized_") || HIDDEN_METADATA_KEYS.has(key);
}

/** A parser's `notes` (one sentence per import problem, e.g. dropped rows —
 *  store/importNotes.ts) read as prose, not as a JSON array. */
function formatRowValue(key: string, v: unknown): string {
  if (key === "notes" && Array.isArray(v) && v.every((n) => typeof n === "string")) return v.join(" ");
  return formatMetaValue(v);
}

/** Flatten a metadata record into sorted [key, formattedValue] rows, dropping
 *  the wiring/provenance keys `isHiddenMetadataKey` names (module doc above). */
export function metadataRows(metadata: Record<string, unknown>): [string, string][] {
  return Object.keys(metadata)
    .filter((k) => !isHiddenMetadataKey(k))
    .sort((a, b) => a.localeCompare(b))
    .map((k) => [k, formatRowValue(k, metadata[k])]);
}

/** Tab-separated `key\tvalue` lines for the "Copy metadata" button. */
export function metadataToTSV(metadata: Record<string, unknown>): string {
  return metadataRows(metadata)
    .map(([k, v]) => `${tsvCell(k)}\t${tsvCell(String(v))}`)
    .join("\n");
}
