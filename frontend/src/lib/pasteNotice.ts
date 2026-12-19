// What a worksheet paste tells the user about the numbers it read and the cells it would not (lib/pasteNumber.ts):
// a short phrase for the status line, and a sticky notice naming every skipped cell. A skipped cell keeps its OLD
// value, so a column can end up half old, half new: the notice says exactly which rows, and stays until dismissed.

import type { PasteResult } from "./clipboardGrid";

const LISTED = 8;

/** Phrases for the forms read beyond plain numbers, for the status line ("read 3 percent cells as fractions (12% = 0.12)"). */
export function formsNote(r: Pick<PasteResult, "forms" | "comma">): string[] {
  const out: string[] = [];
  const f = r.forms;
  if (f["percent"]) out.push(`read ${f["percent"]} percent cell${f["percent"] === 1 ? "" : "s"} as fractions (12% = 0.12)`);
  if (f["currency"]) out.push(`dropped the currency symbol of ${f["currency"]} cell${f["currency"] === 1 ? "" : "s"} (no unit conversion)`);
  if (f["accounting"]) out.push(`read ${f["accounting"]} (parenthesised) cell${f["accounting"] === 1 ? "" : "s"} as negative`);
  if (f["decimal comma"]) out.push(`read the comma as a decimal mark in ${f["decimal comma"]} cell${f["decimal comma"] === 1 ? "" : "s"}`);
  return out;
}

/** The sticky notice for a paste that skipped cells, or null when none were. `colName`: a column's display name. */
export function skippedNotice(r: Pick<PasteResult, "skipped" | "comma">, colName: (col: number) => string): string | null {
  if (r.skipped.length === 0) return null;
  const rows = [...new Set(r.skipped.map((s) => s.row))].sort((a, b) => a - b);
  const shown = r.skipped.slice(0, LISTED).map((s) => `row ${s.row + 1} (${colName(s.col)}) "${s.text.length > 24 ? `${s.text.slice(0, 23)}…` : s.text}"`);
  const more = r.skipped.length > LISTED ? ` and ${r.skipped.length - LISTED} more` : "";
  const why = r.comma === "conflict"
    ? " The block mixes US grouping (1,000.5) with decimal commas (1,5), so its comma numbers were not guessed."
    : "";
  return `Paste skipped ${r.skipped.length} cell${r.skipped.length === 1 ? "" : "s"} it could not read as numbers; ${rows.length === 1 ? "that row keeps" : "those rows keep"} the old value: ${shown.join(", ")}${more}.${why} Click to dismiss.`;
}

/** Keep the notice up until the user dismisses it (the toast's timer, at its longest). */
export const STICKY_MS = 2_147_483_647;
