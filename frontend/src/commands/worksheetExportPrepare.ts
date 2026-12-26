// The worksheet part of "Export data…" — the worksheet (or the selected sheets /
// rows) as CSV, TSV, Excel or PDF, with Long Name and Units header rows
// (worksheet audit #8): its option fields, and writing the answered file.
// Lazy with the dialog (commands/exportData.ts), so neither the dialog wiring
// nor the table layout costs the eager bundle anything. The cells come from `worksheet/worksheetTable.ts` — the
// plan ⧉ Copy uses too — and the file is written by io/table_export.py.

import type { ParamField, ParamValues } from "../lib/params";
import { stemFromName, type StoreGet } from "../lib/exportActive";
import { exportWorksheetTable, type WorksheetExportFormat } from "../lib/api/worksheetExport";
import { excludedSet } from "../lib/rowstate";
import { worksheetTableWire } from "../components/Stage/worksheet/worksheetTable";
import { worksheetNotesWire } from "../components/Stage/worksheet/worksheetNotesWire";
import { CELL_FORMULAS_KEY } from "../lib/rowSidecars";
import { type FormulaPlan, formulaSummary, worksheetFormulasWire } from "../components/Stage/worksheet/worksheetFormulasWire";
import { mergeCellCount, mergesOf } from "../lib/cellMerges";
import { worksheetLooksWire } from "../components/Stage/worksheet/worksheetLooksWire";
import { worksheetLabelRowsWire } from "../components/Stage/worksheet/worksheetLabelRowsWire";
import { noteCount } from "../lib/cellNotes";
import { allMasked } from "../lib/cellMask";
import { hiddenRowSet } from "../lib/cellMask";
import { toast } from "../store/toasts";
import { isReport, kindKey, kindLines, loadKindRules, savedRevisionName, sheetKind } from "./worksheetExportKinds";
import { preflightExport } from "./worksheetExportPreflight";
import { allRows, rowScopeLines, rowScopes, withoutFiltered } from "./worksheetExportRows";
import { sheetNames, writtenLabel } from "./worksheetExportSelection";

export const WORKSHEET_FORMATS: Record<string, WorksheetExportFormat> = {
  "CSV (comma-separated)": "csv",
  "TSV (tab-separated)": "tsv",
  "Excel workbook (.xlsx)": "xlsx",
  "PDF table (.pdf)": "pdf",
};

export interface WorksheetExportScope {
  /** The sheets to export; default: the Library selection, else the active one. */
  ids?: string[];
  /** Source rows of a single sheet (the worksheet's row selection); default all. */
  rows?: number[];
}

export function worksheetTargets(s: StoreGet, scope: WorksheetExportScope): string[] {
  if (scope.ids?.length) return scope.ids;
  const st = s();
  const selected = st.selectedIds.filter((id) => st.datasets.some((d) => d.id === id));
  return selected.length > 0 ? selected : st.activeId ? [st.activeId] : [];
}

/** The dialog's line on cell notes: Excel carries them as comments, CSV and TSV cannot. Empty without notes. */
function noteLine(s: StoreGet, ids: string[]): string {
  const n = ids.reduce((sum, id) => sum + noteCount(s().datasets.find((d) => d.id === id)?.data.metadata), 0);
  return n ? ` ${n} cell note${n === 1 ? " is" : "s are"} included in Excel (.xlsx) as comments; CSV, TSV and PDF cannot carry them.` : "";
}

/** Does any of the worksheets hold a cell formula? Then the dialog offers the formulas themselves. */
const hasFormulas = (s: StoreGet, ids: string[]): boolean => ids.some((id) => s().datasets.find((d) => d.id === id)?.data.metadata?.[CELL_FORMULAS_KEY] !== undefined);

export interface WorksheetExport {
  /** The dialog's worksheet options; the format is `format`, over WORKSHEET_FORMATS. */
  fields: ParamField[];
  /** What the file(s) will be, as the dialog's current answers make them. */
  summary: (answer: ParamValues) => string;
  /** Write the answered file(s): preflight, then one download each. */
  write: (answer: ParamValues) => Promise<void>;
}

/** A spreadsheet's own sheet name ("Run2") over the dataset's ("run.xlsx:Run2"). */
function plainName(ds: { name: string; data: { metadata?: Record<string, unknown> | null } }): string {
  const sheet = ds.data.metadata?.sheet_name;
  return typeof sheet === "string" && sheet ? sheet : stemFromName(ds.name);
}

export async function prepareWorksheetExport(s: StoreGet, ids: string[], scope: WorksheetExportScope): Promise<WorksheetExport> {
  const rules = await loadKindRules();
  const names = sheetNames(s, ids); // before any dialog, so a sheet deleted meanwhile is still named
  // The reports that are up to date as this dialog shows them: one that changes while it is open is asked about again.
  const seen = new Map(ids.filter((id) => { const k = sheetKind(s, id, rules); return isReport(k) && k.state === "fresh"; }).map((id) => [id, kindKey(s, id, rules)]));
  const scopes = await rowScopes(s, ids);
  const several = ids.length > 1;
  const what = several ? "the selected worksheets" : scope.rows?.length ? `the ${scope.rows.length} selected rows` : "every row";
  const fields: ParamField[] = [
      { key: "format", label: "Format", type: "select", default: "CSV (comma-separated)", options: Object.keys(WORKSHEET_FORMATS),
        hint: several ? "Excel puts every worksheet on its own tab; CSV and TSV write one file each." : undefined },
      { key: "header", label: "Long Name and Units rows", type: "boolean", default: true },
      { key: "comments", label: "Comments row", type: "boolean", default: false, hint: "Adds a row of the columns' comments under the units (line breaks kept); needs the header rows" },
      { key: "labelRows", label: "The label rows this sheet shows", type: "boolean", default: false, hint: "Writes the rows chosen in the worksheet's Label rows menu (its parameters too), in that order, instead of Long Name, Units and the Comments row above" },
      ...(ids.some((id) => mergeCellCount(mergesOf(s().datasets.find((d) => d.id === id)?.data.metadata)) > 0)
        ? [{ key: "mergeCells", label: "Merge cells as in the worksheet", type: "boolean" as const, default: false, hint: "Excel (.xlsx) only; Excel keeps only the first value of each merged block, so the other cells' values are not in the file" }]
        : []),
      { key: "skipMasked", label: "Leave out masked rows", type: "boolean", default: false, hint: "Also writes masked cells as blanks; without it a masked cell is written with its number" },
      ...(scopes.size ? [{ key: "skipFiltered", label: "Leave out filtered rows", type: "boolean" as const, default: false, hint: "Writes only the rows the worksheet's filter keeps (CSV, TSV, Excel and PDF); without it every row is written, as fits and statistics never see them" }] : []),
      { key: "skipDisregard", label: "Leave out Disregard columns", type: "boolean", default: false },
      ...(hasFormulas(s, ids) ? [{ key: "formulas", label: "Formulas instead of values", type: "boolean" as const, default: false, hint: "Excel (.xlsx) only: the file holds no computed values until Excel opens it, so other programs read those cells as empty; a formula Excel might compute differently is written as its value, and the message after the export says how many and why" }] : []),
  ];
  const summary = (answer: ParamValues): string => {
    const fmt = WORKSHEET_FORMATS[String(answer.format)] ?? "csv";
    const picked = ids.map((id) => s().datasets.find((d) => d.id === id)).filter((d) => d !== undefined);
    const file = fmt === "xlsx" || fmt === "pdf" ? `${several ? "worksheets" : picked[0] ? plainName(picked[0]) : "worksheet"}.${fmt}`
      : several ? `${picked.length} .${fmt} files` : `${picked[0] ? plainName(picked[0]) : "worksheet"}.${fmt}`;
    return `Writes ${file}: ${what}, every column in place (text columns included).${rowScopeLines(scopes, names, several)}${noteLine(s, ids)}${kindLines(s, ids, names, rules)}`;
  };
  const write = async (answer: ParamValues): Promise<void> => {
    const fmt = WORKSHEET_FORMATS[String(answer.format)] ?? "csv";
    const header = answer.header === true;
    try {
      // Resolve and settle the WHOLE selection first (missing sheets, out-of-date fit reports); nothing is written until it is.
      const pre = await preflightExport(s, ids, names, seen, rules);
      if ("stop" in pre) {
        s().setStatus(pre.stop);
        toast(pre.stop, pre.danger ? "danger" : undefined);
        return;
      }
      const check = pre;
      const sheets = [];
      let hiddenN = 0;
      let hiddenRowsN = 0;
      let leftFiltered = 0; // filtered-out rows left out of the files (only when asked)
      const formulaPlans: FormulaPlan[] = []; // what became of the cell formulas (only when asked for, Excel only)
      let blankedMasks = 0; // masked cells written as blanks (only when masked rows are left out)
      for (const ds of check.sheets) {
        hiddenN += ds.hiddenCols?.length ?? 0; // hiding is view-only: those columns are written too
        hiddenRowsN += hiddenRowSet(ds.data.metadata).size; // and so are hidden rows
        const masked = answer.skipMasked === true ? excludedSet(ds) : new Set<number>();
        let rows = (scope.rows?.length && !several ? scope.rows : allRows(ds)).filter((r) => !masked.has(r));
        if (answer.skipFiltered === true) {
          const f = withoutFiltered(ds, rows);
          rows = f.rows;
          leftFiltered += f.left;
        }
        const plain = plainName(ds);
        // A stale report exported on purpose says so in the file, in the name only (worksheetExportKinds.ts).
        const name = check.saved.has(ds.id) ? savedRevisionName(plain, fmt) : plain;
        const skip = answer.skipDisregard === true;
        if (answer.skipMasked === true) {
          const kept = new Set(rows);
          blankedMasks += allMasked(ds.data).filter((c) => kept.has(c.row)).length;
        }
        const chosen = header && answer.labelRows === true ? worksheetLabelRowsWire(ds, skip) : null; // null: the usual header rows
        const columns = worksheetTableWire(ds, rows, skip, header && (chosen ? chosen.comments : answer.comments === true), answer.skipMasked === true);
        const looks = fmt === "xlsx" ? worksheetLooksWire(ds, rows, skip, { merges: answer.mergeCells === true }) : undefined;
        const plan = fmt === "xlsx" && answer.formulas === true ? worksheetFormulasWire(ds, rows, { columns, merges: looks?.merges }, skip) : null; // judged on the cells the file will hold
        if (plan) formulaPlans.push(plan);
        sheets.push({ name, columns: chosen && !chosen.units ? columns.map((c) => ({ ...c, unit: "" })) : columns, ...(chosen?.rows.length ? { label_rows: chosen.rows } : {}), notes: fmt === "xlsx" ? worksheetNotesWire(ds, rows, skip) : [], formulas: plan?.live ?? [], looks });
      }
      if (fmt === "xlsx" || fmt === "pdf") {
        await exportWorksheetTable({ sheets, fmt, header, filename: sheets.length > 1 ? "worksheets" : sheets[0].name });
      } else {
        for (const sheet of sheets) {
          await exportWorksheetTable({ sheets: [sheet], fmt, header, filename: sheet.name });
        }
      }
      // The file name(s) written; where they land is the browser's or app's download setting, which the app never learns.
      const files = fmt === "xlsx" || fmt === "pdf" ? [`${sheets.length > 1 ? "worksheets" : sheets[0].name}.${fmt}`] : sheets.map((x) => `${x.name}.${fmt}`);
      const fileNote = files.length === 1 ? ` as ${files[0]}` : ` as ${files.length} files`;
      const revision = check.saved.size ? `; saved revision (out of date): ${[...check.saved.keys()].map((id) => `"${names.get(id) ?? id}"`).join(", ")}` : "";
      const left = check.missing.length ? `; left out: ${check.missing.map((m) => `"${m.name}"`).join(", ")}` : "";
      const formulas = formulaSummary(formulaPlans);
      const msg = `exported ${writtenLabel(sheets.map((x) => x.name))}${fileNote}${left}${revision}${hiddenN ? ` (includes ${hiddenN} hidden column${hiddenN === 1 ? "" : "s"})` : ""}${hiddenRowsN ? ` (includes ${hiddenRowsN} hidden row${hiddenRowsN === 1 ? "" : "s"})` : ""}${leftFiltered ? `; ${leftFiltered} filtered row${leftFiltered === 1 ? "" : "s"} left out` : ""}${blankedMasks ? `; ${blankedMasks} masked cell${blankedMasks === 1 ? " is" : "s are"} written as blank${blankedMasks === 1 ? "" : "s"}` : ""}${formulas ? `; ${formulas}` : ""}`;
      s().setStatus(msg);
      toast(msg, "ok");
    } catch (e) {
      const msg = `worksheet export failed: ${e instanceof Error ? e.message : "unknown error"}`;
      s().setStatus(msg);
      toast(msg, "danger");
    }
  };
  return { fields, summary, write };
}
