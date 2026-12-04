// The results log's text (lib/projectNotes.ts `ResultLogEntry`): what to write for a committed result, and the plain-text
// rendering used by "Copy" and "Export as text". Both are pure. A line is written ONCE, when the result is committed, from the
// result as it stands then; nothing here is ever re-read from a result later, so a later recalculation never rewrites history.

import type { AnalysisResult } from "./analysisResult";
import type { ResultLogEntry } from "./projectNotes";
import type { Dataset } from "./types";

/** A result younger than this (ms) counts as "committed now"; an older one arrived with an opened or appended project. */
export const FRESH_RESULT_MS = 30_000;
const MAX_NUMBERS = 4;

const show = (v: number | string | null): string => (typeof v === "number" ? (Number.isInteger(v) ? String(v) : Number(v.toPrecision(5)).toString()) : String(v));

/** The log line of `result`: what was run, on which data, and up to four of its numbers in one line. */
export function describeResult(result: AnalysisResult, datasets: readonly Dataset[]): Pick<ResultLogEntry, "what" | "data" | "summary"> {
  const names = [...new Set(result.sources.map((s) => datasets.find((d) => d.id === s.datasetId)?.name).filter((n): n is string => !!n))];
  const present = Object.entries(result.scalarValues ?? {}).filter(([, v]) => v !== null && v !== undefined);
  const nums = present.slice(0, MAX_NUMBERS).map(([k, v]) => `${k} = ${show(v)}`);
  const more = present.length - nums.length;
  return {
    what: result.name,
    data: names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", "),
    summary: nums.length ? nums.join(", ") + (more > 0 ? ` (+${more} more)` : "") : result.warnings[0] ?? "",
  };
}

const pad = (n: number): string => String(n).padStart(2, "0");
/** Local "YYYY-MM-DD HH:MM:SS". */
export function logTime(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** One block per entry: time and what, then the data and the numbers (blank when empty). */
export function resultsLogAsText(entries: readonly ResultLogEntry[]): string {
  return entries.map((e) => [`[${logTime(e.at)}] ${e.what}`, e.data && `  data: ${e.data}`, e.summary && `  ${e.summary}`].filter(Boolean).join("\n")).join("\n\n") + (entries.length ? "\n" : "");
}
