// Folder-level bulk operations (project-organization plan item 8). The ops are
// module-level helpers over useApp.getState(), so they test without rendering:
// seed the store, call the op, assert the store/api effect.

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  applyActiveCorrectionsToFolder,
  exportDatasets,
  exportFolderCsv,
  folderContents,
  openFolderProperties,
  runTemplateOnFolder,
  selectFolderContents,
} from "./folderOps";
import { requestLibraryDelete } from "../../lib/datasetRemoval";
import { applyCorrections as applyCorrectionsApi, exportConsolidated, fitModel, reportEmit } from "../../lib/api";
import type { Dataset, DataStruct, FolderNode } from "../../lib/types";
import { usePendingOps } from "../../store/pendingOps";
import { useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import { askParams } from "../overlays/ParamDialog";

vi.mock("../../lib/api", () => ({
  applyCorrections: vi.fn(),
  exportConsolidated: vi.fn(),
  fitModel: vi.fn(),
  reportEmit: vi.fn(),
}));
vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const raw: DataStruct = {
  time: [1, 2, 3],
  values: [[10], [20], [30]],
  labels: ["m"],
  units: ["emu"],
  metadata: {},
};

const fld = (id: string, parentId: string | null = null, order = 0): FolderNode => ({
  id,
  name: id,
  parentId,
  order,
});
const ds = (id: string, folderId?: string, extra?: Partial<Dataset>): Dataset => ({
  id,
  name: `${id}.dat`,
  data: raw,
  ...(folderId ? { folderId } : {}),
  ...extra,
});

/** Two-folder tree: "grp" ── "sub"; d1 in grp, d2 in sub, d3 at the root. */
function seed() {
  useApp.setState({
    datasets: [ds("d1", "grp"), ds("d2", "sub"), ds("d3")],
    folders: [fld("grp"), fld("sub", "grp")],
    activeId: "d3",
    selectedIds: ["d3"],
    reports: [],
    status: "",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  seed();
});

describe("folderContents / selectFolderContents", () => {
  it("resolves the whole subtree (sub-folder members included, outsiders not)", () => {
    expect(folderContents("grp").map((d) => d.id)).toEqual(["d2", "d1"]);
  });

  it("replaces the selection with the folder contents without moving the plot", () => {
    selectFolderContents(fld("grp"));
    const s = useApp.getState();
    expect(s.selectedIds).toEqual(["d2", "d1"]);
    expect(s.activeId).toBe("d3"); // plot unaffected
  });
});

describe("exportFolderCsv", () => {
  it("sends the subtree datasets to the consolidated exporter, named for the folder", async () => {
    vi.mocked(exportConsolidated).mockResolvedValue(undefined);
    await exportFolderCsv({ ...fld("grp"), name: "My Group" });
    expect(exportConsolidated).toHaveBeenCalledWith({
      datasets: [
        { dataset: raw, name: "d2.dat" },
        { dataset: raw, name: "d1.dat" },
      ],
      filename: "My_Group.csv",
       }, expect.any(AbortSignal));
  });

  it("is a no-op on an empty folder", async () => {
    useApp.setState({ folders: [fld("empty")] });
    await exportFolderCsv(fld("empty"));
    expect(exportConsolidated).not.toHaveBeenCalled();
  });

  it("surfaces a failed export in the status bar instead of throwing", async () => {
    vi.mocked(exportConsolidated).mockRejectedValue(new Error("boom"));
    await exportFolderCsv(fld("grp"));
    expect(useApp.getState().status).toContain("export failed: boom");
  });
});

describe("applyActiveCorrectionsToFolder", () => {
  it("copies the active dataset's corrections onto every folder member", async () => {
    useApp.setState({
      datasets: [
        ds("d1", "grp"),
        ds("d2", "sub"),
        ds("d3", undefined, { corrections: { xOff: 5 }, raw }),
      ],
    });
    vi.mocked(applyCorrectionsApi).mockResolvedValue(raw);
    await applyActiveCorrectionsToFolder(fld("grp"));
    // One api call per member (d2, d1), each carrying the source's params.
    expect(applyCorrectionsApi).toHaveBeenCalledTimes(2);
    const params = vi
      .mocked(applyCorrectionsApi)
      .mock.calls.map((c) => (c[0] as { params: unknown }).params);
    expect(params).toEqual([{ xOff: 5 }, { xOff: 5 }]);
  });

  it("never toasts success for a member whose correction failed", async () => {
    useToasts.setState({ toasts: [] });
    useApp.setState({
      datasets: [ds("d1", "grp"), ds("d2", "sub"), ds("d3", undefined, { corrections: { xOff: 5 }, raw })],
    });
    vi.mocked(applyCorrectionsApi).mockResolvedValueOnce(raw).mockRejectedValueOnce(new Error("boom"));
    await applyActiveCorrectionsToFolder(fld("grp"));
    const toasts = useToasts.getState().toasts;
    expect(toasts.some((t) => t.kind === "danger" && t.msg.includes("1 of 2"))).toBe(true);
    expect(toasts.some((t) => t.msg.includes("applied corrections to 2"))).toBe(false);
  });

  it("does nothing when the active dataset has no corrections", async () => {
    await applyActiveCorrectionsToFolder(fld("grp"));
    expect(applyCorrectionsApi).not.toHaveBeenCalled();
  });
});

describe("runTemplateOnFolder", () => {
  const template = {
    version: 1,
    name: "T",
    steps: [{ id: "", kind: "fit", label: "Fit Linear", code: "qz.fit()", params: { model: "Linear" } }],
    outputs: ["a", "b", "R2"],
  };

  beforeEach(() => {
    localStorage.setItem("qz.analysisTemplates", JSON.stringify([template]));
  });

  it("runs the picked template over every folder member and lands a summary", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "T" });
    vi.mocked(fitModel).mockResolvedValue({ params: [1, 2], R2: 0.9 });
    vi.mocked(reportEmit).mockResolvedValue({ report: { title: "t", sections: [] } });
    await runTemplateOnFolder(fld("grp"));

    const s = useApp.getState();
    expect(fitModel).toHaveBeenCalledTimes(2); // d2 + d1
    const summary = s.datasets.find((d) => d.name.startsWith("T — grp"));
    expect(summary).toBeDefined();
    expect(summary!.data.values).toEqual([
      [1, 2, 0.9],
      [1, 2, 0.9],
    ]);
    expect(s.reports).toHaveLength(2); // one #36 report per member
    // C9 (audit row 30): the summary records every member it ran on, no X range.
    expect(summary!.data.metadata.inputs).toMatchObject({
      total: 2,
      items: [{ channelCount: 1, rows: 3, xRange: null }, { channelCount: 1, rows: 3, xRange: null }],
    });
    expect(s.pipelineRunning).toBe(false); // released even on success
  });

  it("records each member's input as it was BEFORE the template ran (a step that adds a column in place)", async () => {
    localStorage.setItem("qz.analysisTemplates", JSON.stringify([{
      ...template,
      steps: [{ id: "", kind: "expression", label: "double", code: "", params: { name: "dbl", expr: "A*2" } }],
      outputs: ["R2"],
    }]));
    vi.mocked(askParams).mockResolvedValue({ template: "T" });
    await runTemplateOnFolder(fld("grp"));
    const s = useApp.getState();
    // The step really did append a computed column to the member itself.
    expect(s.datasets.find((d) => d.id === "d1")!.data.labels.length).toBeGreaterThan(1);
    const summary = s.datasets.find((d) => d.name.startsWith("T — grp"))!;
    expect(summary.data.metadata.inputs).toMatchObject({ total: 2, items: [{ channelCount: 1 }, { channelCount: 1 }] });
  });

  it("X from a metadata field: sorted summary, blank row reported in the toast", async () => {
    useApp.setState({ datasets: [
      ds("d1", "grp", { data: { ...raw, metadata: { Temperature: "300 K" } } }),
      ds("d2", "sub"), // no Temperature
      ds("d3"),
    ] });
    vi.mocked(askParams).mockResolvedValue({ template: "T", xFrom: "Metadata field", xName: "Temperature", xSort: true });
    vi.mocked(fitModel).mockResolvedValue({ params: [1, 2], R2: 0.9 });
    vi.mocked(reportEmit).mockResolvedValue({ report: { title: "t", sections: [] } });
    await runTemplateOnFolder(fld("grp"));
    const summary = useApp.getState().datasets.find((d) => d.name.startsWith("T — grp"))!;
    expect(summary.data.time[0]).toBe(300);
    expect(summary.data.time[1]).toBeNaN();
    expect(summary.data.metadata.files).toEqual(["d1.dat", "d2.dat"]);
    const msg = useToasts.getState().toasts.at(-1)?.msg ?? "";
    expect(msg).toContain("X left blank for 1: d2.dat: no Temperature");
  });

  // Audit 2026-12-26 D1 (the folder twin): the first member's fit is held on the server, the project is
  // replaced by the store action File ▸ Open uses, then the fit is released.
  it("another project opened while it runs: nothing is written there, and the user is told once", async () => {
    await import("../../store/moreActionsReady"); // loadWorkspace's body
    vi.mocked(askParams).mockResolvedValue({ template: "T" });
    vi.mocked(reportEmit).mockResolvedValue({ report: { title: "t", sections: [] } });
    let entered!: () => void;
    let release!: (v: { params: number[]; R2: number }) => void;
    const parked = new Promise<void>((r) => { entered = r; });
    vi.mocked(fitModel).mockImplementationOnce(() => (entered(), new Promise((r) => { release = r; })));
    useToasts.setState({ toasts: [] });
    const running = runTemplateOnFolder(fld("grp"));
    await parked;
    useApp.getState().loadWorkspace({ datasets: [{ id: "other", name: "other", data: raw }] });
    const opened = useApp.getState();
    release({ params: [1, 2], R2: 0.9 });
    await expect(running).resolves.toBeUndefined();
    const now = useApp.getState();
    expect(now.datasets).toBe(opened.datasets);
    expect(now.reports).toBe(opened.reports);
    expect(now.history).toBe(opened.history);
    expect(now.pipelineRunning).toBe(false);
    expect(fitModel).toHaveBeenCalledTimes(1); // the second member never runs
    const said = useToasts.getState().toasts.filter((t) => t.msg.includes("another project was opened"));
    expect(said).toHaveLength(1);
    expect(said[0].msg).toMatch(/2 of 2 datasets were not processed/);
    expect(useToasts.getState().toasts.some((t) => t.msg.includes("folder run done"))).toBe(false);
  });

  it("a cancelled picker runs nothing", async () => {
    vi.mocked(askParams).mockResolvedValue(null);
    await runTemplateOnFolder(fld("grp"));
    expect(fitModel).not.toHaveBeenCalled();
  });

  it("a failing member yields a NaN-flagged row, not a dead run", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "T" });
    vi.mocked(fitModel)
      .mockRejectedValueOnce(new Error("no convergence"))
      .mockResolvedValueOnce({ params: [1, 2], R2: 0.9 });
    vi.mocked(reportEmit).mockResolvedValue({ report: { title: "t", sections: [] } });
    await runTemplateOnFolder(fld("grp"));
    const summary = useApp.getState().datasets.find((d) => d.name.startsWith("T — grp"));
    // Row 1 failed → all-NaN; row 2 succeeded. NaN-flagged, both rows present.
    expect(summary!.data.values).toHaveLength(2);
    expect(summary!.data.values[0].every(Number.isNaN)).toBe(true);
    expect(summary!.data.values[1]).toEqual([1, 2, 0.9]);
  });
});

describe("exportDatasets (shared export core, GUI_INTERACTION_PLAN #13 sub-item 3)", () => {
  it("sends an explicit id list to the consolidated exporter under the given filename", async () => {
    vi.mocked(exportConsolidated).mockResolvedValue(undefined);
    await exportDatasets(["d1", "d3"], "selection-2.csv", "");
    expect(exportConsolidated).toHaveBeenCalledWith({
      datasets: [
        { dataset: raw, name: "d1.dat" },
        { dataset: raw, name: "d3.dat" },
      ],
      filename: "selection-2.csv",
       }, expect.any(AbortSignal));
  });

  it("is a no-op on an empty id list", async () => {
    await exportDatasets([], "empty.csv", "");
    expect(exportConsolidated).not.toHaveBeenCalled();
  });

  // P3.4: consolidated CSV export is a StatusBar op with a Cancel; a
  // cancelled one saves nothing and raises no error toast.
  it("registers a cancellable op; Cancel aborts the request with no error toast", async () => {
    usePendingOps.setState({ ops: [] });
    useToasts.setState({ toasts: [] });
    useApp.setState({ status: "" });
    let inFlight: AbortSignal | undefined;
    vi.mocked(exportConsolidated).mockImplementationOnce((_body, signal) => {
      inFlight = signal;
      return new Promise((_, reject) => signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    });
    const p = exportDatasets(["d1", "d3"], "selection-2.csv", "");
    await vi.waitFor(() => expect(inFlight).toBeDefined());
    expect(usePendingOps.getState().ops.map((o) => o.label)).toEqual(["Exporting 2 datasets…"]);
    usePendingOps.getState().ops[0].cancel?.();
    await p;
    expect(inFlight?.aborted).toBe(true);
    expect(useApp.getState().status).toBe("export cancelled");
    expect(useToasts.getState().toasts).toEqual([]);
    expect(usePendingOps.getState().ops).toEqual([]);
  });
});

describe("openFolderProperties (GUI_INTERACTION_PLAN #13 sub-item 4)", () => {
  it("renames + patches notes/colour via updateFolder on confirm", async () => {
    vi.mocked(askParams).mockResolvedValue({
      name: "Renamed",
      notes: "  batch 3  ",
      color: "amber",
    });
    await openFolderProperties(fld("grp"));
    const f = useApp.getState().folders.find((x) => x.id === "grp")!;
    expect(f.name).toBe("Renamed");
    expect(f.notes).toBe("batch 3");
    expect(f.color).toBe("amber");
  });

  it("clears notes/colour back to unset when set to blank/(none)", async () => {
    useApp.setState({
      folders: [{ ...fld("grp"), notes: "old", color: "rose" }, fld("sub", "grp")],
    });
    vi.mocked(askParams).mockResolvedValue({ name: "grp", notes: "", color: "(none)" });
    await openFolderProperties(useApp.getState().folders[0]);
    const f = useApp.getState().folders.find((x) => x.id === "grp")!;
    expect(f.notes).toBeUndefined();
    expect(f.color).toBeUndefined();
  });

  // Undo-coverage audit (2026-10-01): with a blank name `renameFolder` never
  // ran, so the notes/colour change rode whatever entry came before it.
  it("one dialog is ONE undo step, even with a blank name (do -> undo -> compare)", async () => {
    useApp.setState({ history: [], future: [] });
    useApp.getState().moveDatasetToFolder("d3", "grp"); // an unrelated earlier edit
    const pre = useApp.getState().folders;
    vi.mocked(askParams).mockResolvedValue({ name: "", notes: "n", color: "amber" });
    await openFolderProperties(fld("grp"));
    useApp.getState().undo();
    expect(useApp.getState().folders).toEqual(pre);
    expect(useApp.getState().datasets.find((d) => d.id === "d3")?.folderId).toBe("grp");

    const depth = useApp.getState().history.length;
    vi.mocked(askParams).mockResolvedValue({ name: "Renamed", notes: "n", color: "amber" });
    await openFolderProperties(fld("grp"));
    expect(useApp.getState().history.map((h) => h.label).slice(depth)).toEqual(["edit folder properties"]);
    useApp.getState().undo();
    expect(useApp.getState().folders).toEqual(pre);
  });

  it("a cancelled dialog changes nothing", async () => {
    vi.mocked(askParams).mockResolvedValue(null);
    await openFolderProperties(fld("grp"));
    expect(useApp.getState().folders.find((x) => x.id === "grp")!.name).toBe("grp");
  });

  it("omits the default-template field when no analysis templates are saved", async () => {
    vi.mocked(askParams).mockResolvedValue({ name: "grp", notes: "", color: "(none)" });
    await openFolderProperties(fld("grp"));
    const fields = vi.mocked(askParams).mock.calls[0][1];
    expect(fields.some((f) => f.key === "defaultTemplate")).toBe(false);
  });

  it("offers + applies a default template when one is saved", async () => {
    localStorage.setItem(
      "qz.analysisTemplates",
      JSON.stringify([{ version: 1, name: "T", steps: [], outputs: [] }]),
    );
    vi.mocked(askParams).mockResolvedValue({
      name: "grp",
      notes: "",
      color: "(none)",
      defaultTemplate: "T",
    });
    await openFolderProperties(fld("grp"));
    expect(useApp.getState().folders.find((x) => x.id === "grp")!.defaultTemplate).toBe("T");
  });
});

describe("runTemplateOnFolder pre-selects the folder's default template", () => {
  const template = {
    version: 1,
    name: "T",
    steps: [{ id: "", kind: "fit", label: "Fit Linear", code: "qz.fit()", params: { model: "Linear" } }],
    outputs: ["a", "b", "R2"],
  };
  const template2 = { ...template, name: "T2" };

  it("passes the folder's defaultTemplate as the picker's default", async () => {
    localStorage.setItem("qz.analysisTemplates", JSON.stringify([template, template2]));
    vi.mocked(askParams).mockResolvedValue(null); // cancel — only checking the prompt args
    await runTemplateOnFolder({ ...fld("grp"), defaultTemplate: "T2" });
    const fields = vi.mocked(askParams).mock.calls[0][1];
    expect(fields[0].default).toBe("T2");
  });

  it("falls back to the first template when defaultTemplate names a stale/missing template", async () => {
    localStorage.setItem("qz.analysisTemplates", JSON.stringify([template, template2]));
    vi.mocked(askParams).mockResolvedValue(null);
    await runTemplateOnFolder({ ...fld("grp"), defaultTemplate: "gone" });
    const fields = vi.mocked(askParams).mock.calls[0][1];
    expect(fields[0].default).toBe("T");
  });
});

describe("delete folder and its datasets", () => {
  it("removes the folder subtree AND its datasets; outsiders survive", () => {
    requestLibraryDelete({ kind: "folder", id: "grp", withContents: true });
    const s = useApp.getState();
    expect(s.datasets.map((d) => d.id)).toEqual(["d3"]);
    expect(s.folders).toEqual([]); // grp + sub both gone (cascade)
  });
});
