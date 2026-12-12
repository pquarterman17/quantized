// The worksheet export's preflight: settle the WHOLE selection before a file is written. Every sheet resolves (or
// is named as left out, with the user's confirmation), a stale linked fit report is updated or exported as a saved
// revision on purpose, and all of it is re-checked at dispatch, so a sheet removed, or a report that turned stale
// or was updated while a dialog was open, is asked about again and never exported in the other state.
// Writes nothing; the caller writes only what this returns.

import { askParams } from "../components/overlays/ParamDialog";
import type { StoreGet } from "../lib/exportActive";
import type { Dataset } from "../lib/types";
import { askConfirm } from "../store/confirmDialog";
import { reportUpdateTarget } from "../lib/fitReportUpdateGate";
import { isOutOfDate, isReport, kindKey, sheetKind, type KindRules, type SheetKind } from "./worksheetExportKinds";
import { checkSelection, confirmPartialExport, missingMessage, removedSince, type MissingSheet } from "./worksheetExportSelection";

/** The update lives in the Fit report chunk (FitReportSection.tsx re-exports fitReportSheetWrite.ts), already a lazy chunk. */
const updateReport = async (...args: Parameters<typeof import("../components/workshops/curvefit/FitReportSection").updateFitReportSheet>) =>
  (await import("../components/workshops/curvefit/FitReportSection")).updateFitReportSheet(...args);

export type Preflight =
  | { stop: string; danger: boolean }
  | { sheets: Dataset[]; missing: MissingSheet[]; /** Stale reports the user chose to export as saved revisions: id -> why they are old. */ saved: Map<string, string> };

const UPDATE = "Update report";
const SAVED = "Export saved revision";

type OutOfDate = { ds: Dataset; kind: Extract<SheetKind, { state: "stale" | "unavailable" }> };

/** The one dialog for out-of-date reports: Update report / Export saved revision / Cancel (null). */
async function askOutOfDate(stale: OutOfDate[]): Promise<"update" | "saved" | null> {
  const blocked = stale.filter((r) => r.kind.update !== null);
  const reason = blocked.map((r) => (stale.length > 1 ? `"${r.ds.name}": ` : "") + r.kind.update).join("; ");
  const answer = await askParams(
    stale.length === 1 ? `"${stale[0]!.ds.name}" is out of date` : `${stale.length} fit reports are out of date`,
    [{
      key: "action", label: "What to do", type: "select", default: blocked.length ? SAVED : UPDATE, options: [UPDATE, SAVED],
      ...(blocked.length ? { disabledOptions: { [UPDATE]: reason } } : {}),
      hint: `Update report recalculates the fit from its saved recipe and rewrites the report sheet (one undo step), then exports your sheets in the format you chose. ${SAVED} writes the saved values as they are and marks the file as a saved revision; no cell is changed. Cancel writes nothing.`,
    }],
    {
      confirmLabel: "Continue",
      message: stale.map((r) => `"${r.ds.name}": ${r.kind.reason}.`).join("\n"),
    },
  );
  if (!answer) return null;
  if (answer.action !== UPDATE) return "saved";
  return blocked.length ? null : "update"; // a disabled Update cannot be chosen; if it somehow is, nothing is written
}

/** Resolve and settle `ids`. `seen` holds each report's kind key as the export dialog showed it (a fresh one needs no question unless it changes). */
export async function preflightExport(s: StoreGet, ids: string[], names: Map<string, string>, seen: Map<string, string>, rules: KindRules): Promise<Preflight> {
  let check = await checkSelection(s, ids, names);
  const settled = new Map(seen);
  const saved = new Map<string, string>();
  let partialFor = "";
  for (;;) {
    if (check.missing.length > 0) {
      const none = check.sheets.length === 0;
      const key = check.missing.map((m) => m.id).join("\n");
      if (none || (key !== partialFor && !(await confirmPartialExport(check.missing, check.sheets)))) {
        const msg = none ? `worksheet export failed: ${missingMessage(check.missing)}` : "worksheet export cancelled; nothing was written";
        return { stop: msg, danger: none };
      }
      partialFor = key;
    }
    // Re-check at dispatch: a sheet removed since (e.g. while a question was open) is reported, never dropped silently.
    const gone = removedSince(s, check.sheets);
    if (gone.length > 0) {
      const goneIds = new Set(gone.map((d) => d.id));
      check = {
        sheets: check.sheets.filter((d) => !goneIds.has(d.id)),
        missing: [...check.missing, ...gone.map((d) => ({ id: d.id, name: names.get(d.id) ?? d.name, reason: "it is no longer in the project" }))],
      };
      continue;
    }
    const reports = check.sheets.filter((d) => isReport(sheetKind(s, d.id, rules)));
    const stale: OutOfDate[] = [];
    const moved: Dataset[] = [];
    for (const ds of reports) {
      const kind = sheetKind(s, ds.id, rules);
      if (settled.get(ds.id) === kindKey(s, ds.id, rules)) continue;
      if (isOutOfDate(kind)) stale.push({ ds, kind });
      else moved.push(ds);
    }
    if (stale.length > 0) {
      const shown = new Map(stale.map((r) => [r.ds.id, kindKey(s, r.ds.id, rules)])); // the state the user is asked about, not the state after answering
      const choice = await askOutOfDate(stale);
      if (choice === null) return { stop: "worksheet export cancelled; nothing was written", danger: false };
      if (choice === "saved") {
        for (const r of stale) { settled.set(r.ds.id, shown.get(r.ds.id)!); saved.set(r.ds.id, r.kind.reason); }
      } else {
        for (const r of stale) {
          const target = reportUpdateTarget(s().analysisResults, s().datasets, r.ds.id);
          const done = "blocked" in target ? { ok: false as const, reason: target.blocked } : await updateReport(s, target);
          if (!done.ok) return { stop: `worksheet export cancelled; "${r.ds.name}" could not be updated: ${done.reason}`, danger: true };
          saved.delete(r.ds.id);
          if (!isOutOfDate(sheetKind(s, r.ds.id, rules))) settled.set(r.ds.id, kindKey(s, r.ds.id, rules)); // still out of date: asked again, never exported as if current
        }
        check = await checkSelection(s, ids, names); // the updated sheets, read again
      }
      continue;
    }
    if (moved.length > 0) {
      const list = moved.map((d) => `"${d.name}"`).join(", ");
      if (!(await askConfirm("A fit report changed", `${list} ${moved.length === 1 ? "was" : "were"} updated or recalculated while this export was open; the file would hold the current values, not the ones you were shown.`, "Export the current values", false))) {
        return { stop: "worksheet export cancelled; nothing was written", danger: false };
      }
      for (const d of moved) { settled.set(d.id, kindKey(s, d.id, rules)); saved.delete(d.id); }
      check = await checkSelection(s, ids, names);
      continue;
    }
    return { sheets: check.sheets, missing: check.missing, saved };
  }
}
