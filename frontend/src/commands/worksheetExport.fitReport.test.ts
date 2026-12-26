// The worksheet export and linked fit reports (workbench audit 1.2, second half): a stale report is never exported
// as if current. Fresh sheet + stale generated report + an unresolved lazy sheet, through the real store, the real
// freshness rule (lib/fitReportSheet.reportSheetStatus) and the real report commit; only the file download and the
// dialogs are doubled. Update itself is covered in fitReportSheetWrite.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { updateFitReportSheet } from "../components/workshops/curvefit/FitReportSection";
import { commitFitReportSheet } from "../components/workshops/curvefit/fitReportSheetWrite";
import type { AnalysisResult } from "../lib/analysisResult";
import type { FitReportResult } from "../lib/api/fitReport";
import { replaceBlockedReason } from "../lib/committedOutputReopen";
import { FIT_REPORT_PRODUCER, findReportResult } from "../lib/fitReportSheet";
import { REPORT_PRODUCER_ID } from "../lib/fitReportUpdateGate";
import { exportWorksheetTable } from "../lib/api/worksheetExport";
import type { Dataset } from "../lib/types";
import { askConfirm } from "../store/confirmDialog";
import { useApp } from "../store/useApp";
import { runExportWorksheet } from "./worksheetExport";

vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../lib/api/worksheetExport", () => ({ exportWorksheetTable: vi.fn() }));
vi.mock("../store/confirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../components/workshops/curvefit/FitReportSection", () => ({ default: () => null, updateFitReportSheet: vi.fn() }));

const REP: FitReportResult = {
  level: 0.95, parameters: [{ value: 2, error: 0.1, t: 20, prob: 1e-9, lcl: 1.8, ucl: 2.2 }], anova: [],
  covariance: null, correlation: null, stats: { n: 4, dof: 3, rss: 0.3, reducedChiSq: 0.1, R2: 0.94, adjR2: 0.92, rootMSE: 0.316 },
};
const NEWER: FitReportResult = { ...REP, parameters: [{ ...REP.parameters[0]!, value: 2.5 }] };

const plain = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2], values: [[10], [20]], labels: ["R"], units: ["Ohm"], metadata: { x_column_name: "T", x_column_unit: "K" } },
} as Dataset);
const SRC = { ...plain("src"), fitSpec: { model: "Linear", xKey: null, yKey: 0, params: [2, 1] } } as Dataset;
const FIT: AnalysisResult = {
  version: 1, id: "fit1", name: "Linear fit", producer: { id: "curvefit", label: "Curve fit", version: 1 },
  sources: [{ datasetId: "src", role: "input" }], outputs: [], settingsRef: { datasetId: "src", field: "fitSpec" }, warnings: [], createdAt: "2026-12-12T00:00:00Z",
};

const resolve = vi.fn(async (id: string) => (id === "z" ? undefined : useApp.getState().datasets.find((d) => d.id === id)));
/** The report the Fit report section writes: replaces this fit's earlier report in place, as its button does. */
const write = (rep: FitReportResult) => {
  const st = useApp.getState();
  const existing = findReportResult(st.analysisResults, "src", 0);
  const blocked = existing ? replaceBlockedReason(existing, st.datasets.find((x) => x.id === existing.outputs[0]?.datasetId)) : null;
  commitFitReportSheet({ dataset: st.datasets.find((d) => d.id === "src")!, model: "Linear", paramNames: ["m"], params: [2, 1], yKey: 0, xKey: null, rep, weighted: false, existing, blocked });
};
const reportId = () => useApp.getState().datasets.find((d) => d.name.endsWith("fit report"))!.id;
const valueOf = (cells: unknown[]) => cells;
const markStale = (on: boolean) => useApp.setState({ staleDatasets: on ? [reportId()] : [] });
const sheetsOf = () => vi.mocked(exportWorksheetTable).mock.calls.map((c) => c[0]);
const fmtAnswer = (format: string) => ({ format, header: true, skipMasked: false, skipDisregard: false });
const stalePrompt = () => vi.mocked(askParams).mock.calls.filter((c) => c[1][0]?.key === "action");

/** The format dialog answers `format`; the out-of-date dialog answers `choice` (null = Cancel). */
function answers(format: string, choice: string | null, between?: () => void) {
  vi.mocked(askParams).mockImplementation(async (_t, fields) => {
    if (fields[0]?.key === "action") { between?.(); return choice === null ? null : { action: choice }; }
    return fmtAnswer(format);
  });
}

let ids: string[];
beforeEach(() => {
  for (const m of [vi.mocked(exportWorksheetTable), vi.mocked(askParams), vi.mocked(askConfirm), vi.mocked(updateFitReportSheet)]) m.mockReset();
  vi.mocked(exportWorksheetTable).mockResolvedValue(undefined);
  vi.mocked(askConfirm).mockResolvedValue(true); // the partial export of the unresolved "z"
  useApp.setState({ datasets: [plain("a"), SRC, plain("z")], analysisResults: [FIT], staleDatasets: [], resolveDataset: resolve, activeId: "a", status: "" });
  write(REP);
  ids = ["a", reportId(), "z"];
  useApp.setState({ selectedIds: ids });
});

/** The dialog's live "what will be written" line, as the answers stand by default. */
function summaryOf(call: number): string {
  const fields = vi.mocked(askParams).mock.calls[call]![1];
  return fields.find((f) => f.key === "what")!.preview!(Object.fromEntries(fields.map((f) => [f.key, f.default])));
}

describe("worksheet export and linked fit reports", () => {
  it("the light gate names the same producer as the report writer", () => {
    expect(REPORT_PRODUCER_ID).toBe(FIT_REPORT_PRODUCER.id);
  });

  it("shows each report's and snapshot's kind in the dialog, and nothing for ordinary sheets", async () => {
    useApp.setState((s) => ({ datasets: [...s.datasets, { ...plain("frozen"), data: { ...plain("frozen").data, metadata: { frozenFrom: { resultId: "r" } } } } as Dataset] }));
    useApp.setState({ selectedIds: [...ids, "frozen"] });
    markStale(true);
    answers("Excel workbook (.xlsx)", null);
    await runExportWorksheet(useApp.getState);
    const message = summaryOf(0);
    expect(message).toContain('"src.csv — Linear fit report": linked fit report, out of date (the data changed since this fit).');
    expect(message).toContain('"frozen.csv": frozen snapshot, exported as saved.');
    expect(message).not.toContain('"a.csv"');
    markStale(false);
    await runExportWorksheet(useApp.getState);
    expect(summaryOf(2)).toContain("linked fit report, up to date");
  });

  it("Cancel on the out-of-date dialog writes nothing and recalculates nothing", async () => {
    markStale(true);
    answers("Excel workbook (.xlsx)", null);
    await runExportWorksheet(useApp.getState);
    expect(exportWorksheetTable).not.toHaveBeenCalled();
    expect(updateFitReportSheet).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe("worksheet export cancelled; nothing was written");
  });

  it("Update report recalculates the report, then exports the SAME selection in the SAME format with the new values", async () => {
    markStale(true);
    vi.mocked(updateFitReportSheet).mockImplementation(async (_get, target) => {
      expect(exportWorksheetTable).not.toHaveBeenCalled(); // recalculated before anything is written
      useApp.setState({ staleDatasets: [] });
      write(NEWER);
      expect(target).toEqual({ reportResultId: findReportResult(useApp.getState().analysisResults, "src", 0)!.id, fitResultId: "fit1" });
      return { ok: true };
    });
    answers("Excel workbook (.xlsx)", "Update report");
    await runExportWorksheet(useApp.getState);
    expect(updateFitReportSheet).toHaveBeenCalledTimes(1);
    expect(stalePrompt()).toHaveLength(1);
    const [body] = sheetsOf();
    expect(exportWorksheetTable).toHaveBeenCalledTimes(1);
    expect(body!.fmt).toBe("xlsx");
    expect(body!.sheets.map((x) => x.name)).toEqual(["a", "Linear fit report"]); // "z" stays left out, as confirmed
    const value = body!.sheets[1]!.columns.find((c) => c.name === "Value")!.cells;
    expect(value).toContain(2.5);
    expect(useApp.getState().status).not.toContain("saved revision");
  });

  it("a failed update writes nothing and says why", async () => {
    markStale(true);
    vi.mocked(updateFitReportSheet).mockResolvedValue({ ok: false, reason: "no finite X/Y pairs are available to fit" });
    answers("Excel workbook (.xlsx)", "Update report");
    await runExportWorksheet(useApp.getState);
    expect(exportWorksheetTable).not.toHaveBeenCalled();
    expect(useApp.getState().status).toContain("could not be updated: no finite X/Y pairs are available to fit");
  });

  it("an update that leaves the report out of date is asked about again, never exported as current", async () => {
    markStale(true);
    vi.mocked(updateFitReportSheet).mockResolvedValue({ ok: true }); // claims success; the report is still stale
    let n = 0;
    answers("Excel workbook (.xlsx)", "Export saved revision");
    vi.mocked(askParams).mockImplementation(async (_t, fields) => (fields[0]?.key === "action" ? { action: n++ === 0 ? "Update report" : "Export saved revision" } : fmtAnswer("Excel workbook (.xlsx)")));
    await runExportWorksheet(useApp.getState);
    expect(stalePrompt()).toHaveLength(2);
    expect(sheetsOf()[0]!.sheets.map((x) => x.name)).toEqual(["a", "Linear fit report (saved)"]);
  });

  describe("Export saved revision", () => {
    const original = () => (useApp.getState().datasets.find((d) => d.id === reportId())!.data);

    it("XLSX: the saved values go out unchanged and the tab name says saved; the report is untouched", async () => {
      markStale(true);
      const before = structuredClone(original());
      answers("Excel workbook (.xlsx)", "Export saved revision");
      await runExportWorksheet(useApp.getState);
      expect(updateFitReportSheet).not.toHaveBeenCalled();
      const [body] = sheetsOf();
      expect(body!.sheets.map((x) => x.name)).toEqual(["a", "Linear fit report (saved)"]);
      expect(valueOf(body!.sheets[1]!.columns.find((c) => c.name === "Value")!.cells)).toContain(2);
      expect(original()).toEqual(before);
      expect(useApp.getState().status).toContain('saved revision (out of date): "src.csv — Linear fit report"');
    });

    it("CSV: one file each, the report's file name ends (saved revision), its cells are the saved values", async () => {
      markStale(true);
      answers("CSV (comma-separated)", "Export saved revision");
      await runExportWorksheet(useApp.getState);
      const calls = sheetsOf();
      expect(calls.map((c) => c.filename)).toEqual(["a", "Linear fit report (saved revision)"]);
      expect(calls[1]!.sheets[0]!.columns.find((c) => c.name === "Value")!.cells).toContain(2);
    });

    it("PDF: the page title (the sheet name) ends (saved revision)", async () => {
      markStale(true);
      answers("PDF table (.pdf)", "Export saved revision");
      await runExportWorksheet(useApp.getState);
      expect(sheetsOf()[0]!.fmt).toBe("pdf");
      expect(sheetsOf()[0]!.sheets.map((x) => x.name)).toEqual(["a", "Linear fit report (saved revision)"]);
    });

    it("a fresh report is exported under its own name, with no revision mark", async () => {
      answers("Excel workbook (.xlsx)", null);
      await runExportWorksheet(useApp.getState);
      expect(stalePrompt()).toHaveLength(0);
      expect(sheetsOf()[0]!.sheets.map((x) => x.name)).toEqual(["a", "Linear fit report"]);
    });
  });

  it("Update is disabled, with the reason, when the fit cannot be recalculated; saved revision stays available", async () => {
    markStale(true);
    useApp.setState({ analysisResults: useApp.getState().analysisResults.filter((r) => r.id !== "fit1") });
    answers("Excel workbook (.xlsx)", "Export saved revision");
    await runExportWorksheet(useApp.getState);
    const field = stalePrompt()[0]![1][0]!;
    expect(field.default).toBe("Export saved revision");
    expect(field.disabledOptions?.["Update report"]).toContain("not in the results list");
    expect(sheetsOf()[0]!.sheets.map((x) => x.name)).toContain("Linear fit report (saved)");
  });

  it("a report whose source worksheet is gone is named unavailable, and offers only the saved revision", async () => {
    useApp.setState((s) => ({ datasets: s.datasets.filter((d) => d.id !== "src") }));
    answers("Excel workbook (.xlsx)", "Export saved revision");
    await runExportWorksheet(useApp.getState);
    expect(summaryOf(0)).toContain("out of date, its source is gone");
    expect(stalePrompt()[0]![1][0]!.disabledOptions?.["Update report"]).toBe("the worksheet this fit was made on is gone");
  });

  it("a report that turned stale while the export dialog was open is asked about, not exported as current", async () => {
    vi.mocked(askParams).mockImplementation(async (_t, fields) => {
      if (fields[0]?.key === "action") return { action: "Export saved revision" };
      markStale(true); // the data changes while the format dialog is open
      return fmtAnswer("Excel workbook (.xlsx)");
    });
    await runExportWorksheet(useApp.getState);
    expect(stalePrompt()).toHaveLength(1);
    expect(sheetsOf()[0]!.sheets.map((x) => x.name)).toContain("Linear fit report (saved)");
  });

  it("a report that changed again while the out-of-date dialog was open is asked about again", async () => {
    markStale(true);
    let asked = 0;
    vi.mocked(askParams).mockImplementation(async (_t, fields) => {
      if (fields[0]?.key !== "action") return fmtAnswer("Excel workbook (.xlsx)");
      asked++;
      if (asked === 1) useApp.setState((s) => ({ analysisResults: s.analysisResults.map((r) => (r.producer.id === "curvefit-report" ? { ...r, updatedAt: "2026-12-12T01:00:00Z" } : r)) }));
      return { action: "Export saved revision" };
    });
    await runExportWorksheet(useApp.getState);
    expect(asked).toBe(2);
    expect(exportWorksheetTable).toHaveBeenCalledTimes(1);
  });

  it("a report updated while the out-of-date dialog was open is confirmed, never silently exported in the other state", async () => {
    markStale(true);
    answers("Excel workbook (.xlsx)", "Export saved revision", () => { useApp.setState({ staleDatasets: [] }); write(NEWER); });
    vi.mocked(askConfirm).mockResolvedValueOnce(true).mockResolvedValueOnce(false); // partial export of "z", then the changed report
    await runExportWorksheet(useApp.getState);
    const changed = vi.mocked(askConfirm).mock.calls.find((c) => c[0] === "A fit report changed");
    expect(changed).toBeDefined();
    expect(exportWorksheetTable).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe("worksheet export cancelled; nothing was written");
  });

  it("confirming the changed report exports its current values, not marked as a saved revision", async () => {
    markStale(true);
    answers("Excel workbook (.xlsx)", "Export saved revision", () => { useApp.setState({ staleDatasets: [] }); write(NEWER); });
    await runExportWorksheet(useApp.getState);
    const [body] = sheetsOf();
    expect(body!.sheets.map((x) => x.name)).toEqual(["a", "Linear fit report"]);
    expect(body!.sheets[1]!.columns.find((c) => c.name === "Value")!.cells).toContain(2.5);
  });
});
