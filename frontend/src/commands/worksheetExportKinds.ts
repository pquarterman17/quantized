// What kind of sheet each worksheet-export selection is, and what that means for the file. Beside
// worksheetExportSelection.ts (which sheets resolve) and worksheetExportPreflight.ts (the dialogs): this is the
// classification only.
//
//   data      an ordinary worksheet
//   snapshot  a deliberately frozen copy of a result's table or sheet (`frozenFrom`): exported as it is
//   report    a generated fit report, linked to its fit. fresh = its numbers match the fit and its data;
//             stale = they do not (the banner's own rule, lib/fitReportSheet.reportSheetStatus, not repeated here);
//             unavailable = stale AND its source worksheet is gone, so nothing can refresh it.
//
// A saved revision (a stale report exported on purpose) is marked WITHOUT touching a scientific cell:
//   XLSX     the tab name ends " (saved)" (Excel's 31-character limit leaves room for no longer a caption)
//   PDF      the page title ends " (saved revision)"
//   CSV/TSV  the file name ends " (saved revision)"; the file's own text is the unmodified values.

import type { StoreGet } from "../lib/exportActive";
import { reportResultOf, reportUpdateBlocker } from "../lib/fitReportUpdateGate";
import type { WorksheetExportFormat } from "../lib/api/worksheetExport";

/** The banner's own freshness rule (lib/fitReportSheet.reportSheetStatus), loaded when an export starts so this module does not statically depend on it. */
export interface KindRules { status: typeof import("../lib/fitReportSheet").reportSheetStatus }
export const loadKindRules = async (): Promise<KindRules> => ({ status: (await import("../lib/fitReportSheet")).reportSheetStatus });

export type SheetKind =
  | { kind: "data" }
  | { kind: "snapshot" }
  | { kind: "report"; state: "fresh" }
  | { kind: "report"; state: "stale"; reason: string; update: string | null }
  | { kind: "report"; state: "unavailable"; reason: string; update: string };

/** The kind of worksheet `id` as the store holds it right now (needs no resolved data, so a lazy sheet is classified too). */
export function sheetKind(s: StoreGet, id: string, rules: KindRules): SheetKind {
  const st = s();
  const ds = st.datasets.find((d) => d.id === id);
  if (!ds) return { kind: "data" };
  const status = rules.status(ds, st.analysisResults, st.datasets, st.staleDatasets);
  if (status) {
    if (status.kind === "current") return { kind: "report", state: "fresh" };
    const update = reportUpdateBlocker(st.analysisResults, st.datasets, id);
    const source = reportResultOf(st.analysisResults, id)?.sources[0]?.datasetId;
    if (!st.datasets.some((d) => d.id === source) && update) return { kind: "report", state: "unavailable", reason: status.reason, update };
    return { kind: "report", state: "stale", reason: status.reason, update };
  }
  return ds.data.metadata?.["frozenFrom"] ? { kind: "snapshot" } : { kind: "data" };
}

/** A string that changes whenever the sheet's kind OR the report behind it changes (re-checked at dispatch). */
export function kindKey(s: StoreGet, id: string, rules: KindRules): string {
  const k = sheetKind(s, id, rules);
  if (k.kind !== "report") return k.kind;
  const updated = reportResultOf(s().analysisResults, id)?.updatedAt ?? "";
  return `${k.state}|${"reason" in k ? k.reason : ""}|${updated}`;
}

export const isReport = (k: SheetKind): k is Extract<SheetKind, { kind: "report" }> => k.kind === "report";
export const isOutOfDate = (k: SheetKind): k is Extract<SheetKind, { state: "stale" | "unavailable" }> => k.kind === "report" && k.state !== "fresh";

const STATE_WORDS = { fresh: "up to date", stale: "out of date", unavailable: "out of date, its source is gone" } as const;

/** One line per selected sheet that is not an ordinary worksheet, for the export dialog; "" when all are ordinary. */
export function kindLines(s: StoreGet, ids: string[], names: Map<string, string>, rules: KindRules): string {
  const lines: string[] = [];
  for (const id of ids) {
    const k = sheetKind(s, id, rules);
    if (k.kind === "data") continue;
    const name = names.get(id) ?? id;
    lines.push(k.kind === "snapshot" ? `"${name}": frozen snapshot, exported as saved.` : `"${name}": linked fit report, ${STATE_WORDS[k.state]}${"reason" in k ? ` (${k.reason})` : ""}.`);
  }
  return lines.length ? `\n${lines.join("\n")}` : "";
}

/** The name a saved revision is written under (see the header for what each format can carry). */
export function savedRevisionName(name: string, fmt: WorksheetExportFormat): string {
  return fmt === "xlsx" ? `${name.slice(0, 23).trimEnd()} (saved)` : `${name} (saved revision)`;
}
