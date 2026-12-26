// What the paste preview shows, taken from the SAME parsed table that Import
// will add (so the two cannot differ): the parser's own delimiter and decimal
// separator, and the header row of the settings it was parsed with.

import type { PasteAsk } from "../store/importSurfaces";
import type { DataStruct } from "./types";

const PREVIEW_ROWS = 8;
const DELIMITERS: Record<string, string> = { "\t": "tab", ",": "comma", ";": "semicolon", "|": "pipe", " ": "space" };

/** Pastes up to this size skip the preview: they are read at a glance. */
export function isTinyPaste(text: string): boolean {
  const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim() !== "");
  return lines.length <= 10 && lines.reduce((n, l) => n + l.split(/[\t;,]|\s+/).length, 0) <= 100;
}

export function pasteSummary(data: DataStruct, headerLine: number | null | undefined, indexed: boolean): Omit<PasteAsk, "answer"> {
  const meta = data.metadata;
  const text = Object.entries((meta.text_columns ?? {}) as Record<string, string[]>);
  const columns = [
    { name: String(meta.x_column_name ?? "X"), unit: String(meta.x_column_unit ?? "") },
    ...data.labels.map((name, i) => ({ name, unit: data.units[i] ?? "" })),
    ...text.map(([name]) => ({ name, unit: "" })),
  ];
  const cell = (v: number | undefined): string => (v === undefined || v === null || !Number.isFinite(v) ? "—" : String(v));
  const rows = data.time.slice(0, PREVIEW_ROWS).map((t, r) => [
    cell(t),
    ...data.labels.map((_, c) => data.cat_levels?.[c]?.[data.values[r][c]] ?? cell(data.values[r][c])),
    ...text.map(([, values]) => values[r] ?? ""),
  ]);
  const delimiter = typeof meta.delimiter === "string" ? meta.delimiter : "";
  return {
    rowCount: data.time.length,
    columns,
    rows,
    delimiter: indexed ? "none (one column; the row number is X)" : delimiter ? (DELIMITERS[delimiter] ?? delimiter) : "unknown",
    decimal: meta.decimal_separator === "," ? "comma" : "point",
    header: headerLine === null || headerLine === undefined ? "none found" : `column names from line ${headerLine + 1}`,
    notes: Array.isArray(meta.notes) ? meta.notes.filter((n): n is string => typeof n === "string") : [],
  };
}
