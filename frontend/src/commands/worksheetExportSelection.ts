// The worksheet export's selection check: every sheet the user picked is
// resolved BEFORE a file is written, so one that cannot be loaded never
// silently vanishes from an otherwise successful multi-sheet export. Lazy
// with its caller (commands/worksheetExport.ts), so it costs the eager bundle
// nothing.

import type { StoreGet } from "../lib/exportActive";
import type { Dataset } from "../lib/types";
import { askConfirm } from "../store/confirmDialog";

export interface MissingSheet {
  id: string;
  name: string;
  /** Plain words: why the sheet cannot go into the file. */
  reason: string;
}

export interface SelectionCheck {
  /** The sheets that loaded, in the selection's order. */
  sheets: Dataset[];
  /** The sheets that did not, with the reason for each. */
  missing: MissingSheet[];
}

const quoted = (names: string[]): string => names.map((n) => `"${n}"`).join(", ");

/** Names of the picked sheets as they are NOW, so a sheet deleted later is still named in the message. */
export function sheetNames(s: StoreGet, ids: string[]): Map<string, string> {
  const all = s().datasets;
  return new Map(ids.map((id) => [id, all.find((d) => d.id === id)?.name ?? id]));
}

/** Resolve every picked sheet; none is skipped without being reported. Writes nothing. */
export async function checkSelection(s: StoreGet, ids: string[], names: Map<string, string>): Promise<SelectionCheck> {
  const sheets: Dataset[] = [];
  const missing: MissingSheet[] = [];
  for (const id of ids) {
    const name = names.get(id) ?? id;
    if (!s().datasets.some((d) => d.id === id)) {
      missing.push({ id, name, reason: "it is no longer in the project" });
      continue;
    }
    try {
      const ds = await s().resolveDataset(id);
      if (ds) sheets.push(ds);
      else missing.push({ id, name, reason: "its data could not be loaded" });
    } catch (e) {
      const why = e instanceof Error && e.message ? ` (${e.message})` : "";
      missing.push({ id, name, reason: `its data could not be loaded${why}` });
    }
  }
  return { sheets, missing };
}

/** The sheets of a finished check that are gone from the project by now (removed while a dialog was open). */
export function removedSince(s: StoreGet, sheets: Dataset[]): Dataset[] {
  const alive = new Set(s().datasets.map((d) => d.id));
  return sheets.filter((d) => !alive.has(d.id));
}

/** What the user is told when some sheets cannot be exported: one line each, with the reason. */
export function missingMessage(missing: MissingSheet[]): string {
  return missing.map((m) => `"${m.name}" was not exported: ${m.reason}.`).join("\n");
}

/** Ask whether to export the sheets that did load. false = Cancel: nothing is written. */
export function confirmPartialExport(missing: MissingSheet[], included: Dataset[]): Promise<boolean> {
  const n = included.length;
  const message =
    `${missingMessage(missing)}\n\nIncluded (${n}): ${quoted(included.map((d) => d.name))}\nLeft out (${missing.length}): ${quoted(missing.map((m) => m.name))}\n\nCancel writes nothing.`;
  return askConfirm(
    missing.length === 1 ? "1 worksheet cannot be exported" : `${missing.length} worksheets cannot be exported`,
    message,
    `Export the ${n} other${n === 1 ? "" : "s"}`,
    false,
  );
}

/** The status line after writing: the count, and the names while there are few. */
export function writtenLabel(names: string[]): string {
  if (names.length === 1) return `"${names[0]}"`;
  return names.length <= 3 ? `${names.length} worksheets (${quoted(names)})` : `${names.length} worksheets`;
}
