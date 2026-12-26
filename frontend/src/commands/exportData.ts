// "Export data…" (GUI redesign step 3.6): the ONE data export dialog. It asks
// what to write (worksheet, active / selected / all datasets, the graph's curves,
// a waterfall stack), the format and the options that apply, and says what will
// be written before it writes it. The old data export command ids open the same
// dialog on their own preset (EXPORT_DATA_PRESETS). Lazy: click-only.

import { askParams } from "../components/overlays/ParamDialog";
import { stageActions } from "../components/Stage/stageActionsBridge";
import { exportConsolidated, exportHdf5, exportXrdCsv } from "../lib/api";
import { stemFromName, type StoreGet } from "../lib/exportActive";
import type { ParamField, ParamValues } from "../lib/params";
import { toast } from "../store/toasts";
import { runExportConsolidated, runExportHdf5, runExportXrdCsv } from "./fileCommandsLazy";
import { prepareWorksheetExport, worksheetTargets, type WorksheetExportScope } from "./worksheetExportPrepare";

export type ExportWhat = "worksheet" | "active" | "selected" | "all" | "curves" | "waterfall";

export interface ExportDataPreset {
  what: ExportWhat;
  /** The format answer of that choice, when the old command named one. */
  format?: string;
}

const XRD = "CSV (XRD layout)";
const HDF5 = "HDF5 (.h5)";
const CURVE_FORMATS = ["CSV (comma-separated)", "TSV (tab-separated)"];

/** Command id -> what the dialog opens on. Every old data export id is here. */
export const EXPORT_DATA_PRESETS: Readonly<Record<string, ExportDataPreset>> = {
  "export-data": { what: "worksheet" },
  "export-worksheet": { what: "worksheet" },
  "export-csv": { what: "active", format: XRD },
  "export-hdf5": { what: "active", format: HDF5 },
  "export-consolidated": { what: "all" },
};

const WHAT_LABELS: Record<ExportWhat, string> = {
  worksheet: "Worksheet, with its header rows",
  active: "Active dataset",
  selected: "Selected datasets",
  all: "All datasets",
  curves: "The graph's curves, as plotted",
  waterfall: "Waterfall stack of several datasets",
};
const WHATS = Object.keys(WHAT_LABELS) as ExportWhat[];

const count = (n: number): string => `${n} dataset${n === 1 ? "" : "s"}`;

function refuse(s: StoreGet, msg: string): void {
  s().setStatus(msg);
  toast(msg, "danger");
}

export async function runExportData(s: StoreGet, id: string, scope: WorksheetExportScope = {}): Promise<void> {
  const st = s();
  const all = st.datasets;
  const selected = all.filter((d) => st.selectedIds.includes(d.id)).map((d) => d.id);
  const active = all.find((d) => d.id === st.activeId);
  const ids = worksheetTargets(s, scope);
  const named = EXPORT_DATA_PRESETS[id] ?? EXPORT_DATA_PRESETS["export-data"];
  // "Export data…" with data but nothing active has no worksheet to open on: offer all datasets instead of refusing.
  const preset: ExportDataPreset = id === "export-data" && !ids.length && all.length ? { what: "all" } : named;
  if (preset.what === "worksheet" && ids.length === 0) return refuse(s, "no worksheet to export");
  if (preset.what === "active" && !active) return refuse(s, "no dataset to export");
  if (all.length === 0) return refuse(s, "no datasets to export");
  const sheet = ids.length ? await prepareWorksheetExport(s, ids, scope) : null;

  const off: Partial<Record<ExportWhat, string>> = {};
  if (!sheet) off.worksheet = "No worksheet is active";
  if (!active) off.active = "No dataset is active";
  if (selected.length < 2) off.selected = "Select two or more datasets in the Library";
  if (!stageActions()?.saveData || !active) off.curves = "No graph is showing";

  const when = (what: ExportWhat) => ({ key: "what", is: [what] });
  const summary = (v: ParamValues): string => {
    const stem = active ? stemFromName(active.name) : "data";
    switch (v.what as ExportWhat) {
      case "worksheet": return sheet?.summary(v) ?? "";
      case "active": return v.activeFormat === HDF5 ? `Writes ${stem}.h5: ${active?.name}, raw and corrected values.` : `Writes ${stem}.csv: ${active?.name}.`;
      case "selected": return `Writes consolidated.csv: ${count(selected.length)} side by side.`;
      case "all": return `Writes consolidated.csv: ${count(all.length)} side by side.`;
      case "curves": return `Writes ${stem}_curves.${v.curveFormat === CURVE_FORMATS[1] ? "tsv" : "csv"}: the X column and every curve on the graph.`;
      default: return "Nothing is written yet: Export opens the waterfall tool, where you choose the datasets and the offset.";
    }
  };
  const fields: ParamField[] = [
    { key: "what", label: "What", type: "radio", default: preset.what, options: WHATS, optionLabels: WHAT_LABELS, disabledOptions: off, preview: summary, previewPrefix: "" },
    ...(sheet ? sheet.fields.map((f) => ({ ...f, showIf: when("worksheet") })) : []),
    { key: "activeFormat", label: "Format", type: "select", default: preset.format ?? XRD, options: [XRD, HDF5], showIf: when("active") },
    { key: "curveFormat", label: "Format", type: "select", default: CURVE_FORMATS[0], options: CURVE_FORMATS, showIf: when("curves") },
    { key: "manyFormat", label: "Format", type: "select", default: "CSV (one consolidated file)", options: ["CSV (one consolidated file)"], showIf: { key: "what", is: ["selected", "all"] } },
  ];
  const answer = await askParams("Export data", fields, { confirmLabel: "Export" });
  if (!answer) return;
  const what = (answer.what ?? preset.what) as ExportWhat;
  if (off[what]) return refuse(s, off[what]);
  switch (what) {
    case "worksheet": return sheet?.write(answer);
    case "active": return (answer.activeFormat ?? preset.format) === HDF5 ? runExportHdf5(s, exportHdf5) : runExportXrdCsv(s, exportXrdCsv);
    case "selected": return runExportConsolidated(s, exportConsolidated, selected);
    case "all": return runExportConsolidated(s, exportConsolidated);
    case "curves": {
      const stage = stageActions();
      if (!stage) return refuse(s, "No graph is showing");
      return stage.saveData?.(answer.curveFormat === CURVE_FORMATS[1] ? "tsv" : "csv");
    }
    case "waterfall": return s().setWaterfallOpen(true);
  }
}

