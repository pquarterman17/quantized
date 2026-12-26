// "Export data…": every old data export id opens the one dialog on its own
// preset, the dialog says what it will write, and each choice writes that.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { publishStageActions } from "../components/Stage/stageActionsBridge";
import type { PlotStageActions } from "../components/Stage/usePlotStageActions";
import { exportConsolidated, exportHdf5, exportXrdCsv } from "../lib/api";
import { exportWorksheetTable } from "../lib/api/worksheetExport";
import type { ParamValues } from "../lib/params";
import { useApp } from "../store/useApp";
import { EXPORT_DATA_PRESETS, runExportData } from "./exportData";
import { buildFileCommands } from "./fileCommands";

vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../lib/api", async (original) => ({
  ...(await original<typeof import("../lib/api")>()),
  exportConsolidated: vi.fn(async () => {}),
  exportHdf5: vi.fn(async () => {}),
  exportXrdCsv: vi.fn(async () => {}),
}));
vi.mock("../lib/api/worksheetExport", () => ({ exportWorksheetTable: vi.fn(async () => {}) }));

const data = { time: [1, 2], values: [[10], [20]], labels: ["I"], units: ["cps"], metadata: {} };
const sheet = (id: string) => ({ id, name: `${id}.csv`, data });

/** Answer the dialog with its own defaults, `over` on top. */
const answer = (over: ParamValues = {}) =>
  vi.mocked(askParams).mockImplementation(async (_t, fields) => ({ ...Object.fromEntries(fields.map((f) => [f.key, f.default])), ...over }));
const fields = () => vi.mocked(askParams).mock.calls[0][1];
const what = () => fields().find((f) => f.key === "what")!;
const summary = (over: ParamValues = {}) => what().preview!({ ...Object.fromEntries(fields().map((f) => [f.key, f.default])), ...over });
const s = useApp.getState;

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({ datasets: [sheet("a"), sheet("b"), sheet("c")], activeId: "a", selectedIds: [] });
});

describe("Export data presets", () => {
  it("maps every old data export id to a preset", () => {
    expect(EXPORT_DATA_PRESETS).toEqual({
      "export-data": { what: "worksheet" },
      "export-worksheet": { what: "worksheet" },
      "export-csv": { what: "active", format: "CSV (XRD layout)" },
      "export-hdf5": { what: "active", format: "HDF5 (.h5)" },
      "export-consolidated": { what: "all" },
    });
    const ids = new Set(buildFileCommands(s).map((a) => a.id));
    for (const id of Object.keys(EXPORT_DATA_PRESETS)) expect(ids.has(id), id).toBe(true);
  });

  it.each(Object.entries(EXPORT_DATA_PRESETS))("%s opens the one dialog on its preset, and Cancel writes nothing", async (id, preset) => {
    vi.mocked(askParams).mockResolvedValue(null);
    await runExportData(s, id);
    const [title, , options] = vi.mocked(askParams).mock.calls[0];
    expect(title).toBe("Export data");
    expect(options.confirmLabel).toBe("Export");
    expect(what().default).toBe(preset.what);
    if (preset.format) expect(fields().find((f) => f.key === "activeFormat")!.default).toBe(preset.format);
    for (const write of [exportConsolidated, exportHdf5, exportXrdCsv, exportWorksheetTable]) expect(write).not.toHaveBeenCalled();
  });
});

describe("Export data choices", () => {
  it("says what will be written for each choice", async () => {
    vi.mocked(askParams).mockResolvedValue(null);
    useApp.setState({ selectedIds: ["a", "b"] });
    await runExportData(s, "export-data");
    expect(summary({ what: "active" })).toBe("Writes a.csv: a.csv.");
    expect(summary({ what: "active", activeFormat: "HDF5 (.h5)" })).toContain("a.h5");
    expect(summary({ what: "selected" })).toBe("Writes consolidated.csv: 2 datasets side by side.");
    expect(summary({ what: "all" })).toBe("Writes consolidated.csv: 3 datasets side by side.");
    expect(summary({ what: "curves" })).toContain("a_curves.csv");
    expect(summary({ what: "waterfall" })).toContain("Nothing is written yet");
    expect(summary({ what: "worksheet" })).toContain("Writes 2 .csv files");
  });

  it("offers each choice's own options only", async () => {
    vi.mocked(askParams).mockResolvedValue(null);
    await runExportData(s, "export-data");
    const shown = (w: string) => fields().filter((f) => f.showIf?.is.includes(w)).map((f) => f.key);
    expect(shown("active")).toEqual(["activeFormat"]);
    expect(shown("curves")).toEqual(["curveFormat"]);
    expect(shown("worksheet")).toEqual(expect.arrayContaining(["format", "header", "skipMasked"]));
    expect(shown("waterfall")).toEqual([]);
  });

  it("disables what cannot be written, with the reason", async () => {
    vi.mocked(askParams).mockResolvedValue(null);
    await runExportData(s, "export-data");
    expect(what().disabledOptions).toMatchObject({ selected: expect.stringContaining("two or more"), curves: "No graph is showing" });
  });

  it("writes the selected datasets only", async () => {
    useApp.setState({ selectedIds: ["b", "c"] });
    answer({ what: "selected" });
    await runExportData(s, "export-data");
    expect(vi.mocked(exportConsolidated).mock.calls[0][0].datasets.map((d) => d.name)).toEqual(["b.csv", "c.csv"]);
  });

  it("writes all datasets, the XRD CSV and HDF5 as the old commands did", async () => {
    answer();
    await runExportData(s, "export-consolidated");
    expect(vi.mocked(exportConsolidated).mock.calls[0][0].datasets).toHaveLength(3);
    await runExportData(s, "export-csv");
    expect(vi.mocked(exportXrdCsv).mock.calls[0][0].filename).toBe("a");
    await runExportData(s, "export-hdf5");
    expect(vi.mocked(exportHdf5).mock.calls[0][0].filename).toBe("a");
  });

  it("writes the graph's curves in the chosen format", async () => {
    const saveData = vi.fn(async () => {});
    const withdraw = publishStageActions({ saveData } as unknown as PlotStageActions);
    answer({ what: "curves", curveFormat: "TSV (tab-separated)" });
    await runExportData(s, "export-data");
    expect(saveData).toHaveBeenCalledWith("tsv");
    withdraw();
  });

  it("opens the waterfall tool for a stack", async () => {
    answer({ what: "waterfall" });
    await runExportData(s, "export-data");
    expect(s().waterfallOpen).toBe(true);
    useApp.setState({ waterfallOpen: false });
  });

  it("opens on all datasets when nothing is active", async () => {
    vi.mocked(askParams).mockResolvedValue(null);
    useApp.setState({ activeId: null });
    await runExportData(s, "export-data");
    expect(what().default).toBe("all");
  });

  it("refuses with a reason, asking nothing, when there is nothing to export", async () => {
    useApp.setState({ datasets: [], activeId: null });
    await runExportData(s, "export-data");
    expect(s().status).toBe("no worksheet to export");
    expect(askParams).not.toHaveBeenCalled();
  });
});
