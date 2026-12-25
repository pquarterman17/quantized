// File ▸ Export Origin project (.opj)… — the /api/export/opj route's only
// frontend caller. Pins which datasets become workbooks, that each is
// resolved to full data first (#38: never the lazy-book preview), the book
// names the user sees in the Library, the cancel contract, and that the body
// stays out of the eager bundle.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportOriginProject, type OriginProjectResult } from "../lib/api/originProject";
import type { Dataset } from "../lib/types";
import { usePendingOps } from "../store/pendingOps";
import { useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";
import { buildFileCommands } from "./fileCommands";
import { runExportOriginProject } from "./originProjectExport";

vi.mock("../lib/api/originProject", () => ({ exportOriginProject: vi.fn() }));
const exportMock = vi.mocked(exportOriginProject);

const data = (v: number, label = "M") => ({
  time: [0, 1],
  values: [[v], [v + 1]],
  labels: [label],
  units: ["emu"],
  metadata: {},
});

type Body = Parameters<typeof exportOriginProject>[0];
const lastBody = (): Body => exportMock.mock.calls.at(-1)![0];

beforeEach(() => {
  exportMock.mockReset();
  exportMock.mockResolvedValue({ matrixFallbacks: 0, droppedTextColumns: "" });
  usePendingOps.setState({ ops: [] });
  useToasts.setState({ toasts: [] });
  useApp.setState({
    datasets: [
      { id: "d1", name: "loopA.dat", data: data(1) },
      { id: "d2", name: "loopB.dat", data: data(2) },
      { id: "d3", name: "rocking", data: data(3) },
    ],
    activeId: "d1",
    selectedIds: ["d1"],
    status: "",
    opjWriteMatrices: false,
  });
});

describe("runExportOriginProject", () => {
  it("leaves one notice for the one saved file", async () => {
    exportMock.mockImplementation(async () => {
      useToasts.getState().push("Downloaded project.opj", "ok", { replaces: "file-saved" }); // what saveBlob says
      return { matrixFallbacks: 0, droppedTextColumns: "" };
    });
    await runExportOriginProject(useApp.getState);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual([expect.stringContaining("exported Origin project")]);
  });

  it("exports every loaded dataset as a named book when nothing is multi-selected", async () => {
    await runExportOriginProject(useApp.getState);
    expect(exportMock).toHaveBeenCalledTimes(1);
    expect(lastBody().datasets.map((d) => d.name)).toEqual(["loopA", "loopB", "rocking"]);
    // error_roles always travels ([] = no error columns), so the backend never
    // falls back to guessing error columns from label keywords.
    expect(lastBody().datasets[2].dataset).toEqual({ ...data(3), metadata: { error_roles: [] } });
    expect(lastBody().filename).toBe("project");
    expect(useApp.getState().status).toBe("exported Origin project (3 books)");
    expect(useToasts.getState().toasts.map((t) => [t.msg, t.kind])).toEqual([
      ["exported Origin project (3 books)", "ok"],
    ]);
  });

  it("sends the worksheets of one Library workbook as the sheets of one book (re-audit #5)", async () => {
    useApp.setState({
      datasets: [
        { id: "s1", name: "TwoSheets:Book1", workbookId: "w1", data: { ...data(1), metadata: { origin_book: "Book1" } } },
        { id: "s2", name: "TwoSheets:Book1@2", workbookId: "w1", data: { ...data(2), metadata: { origin_book: "Book1@2" } } },
        { id: "m1", name: "TwoSheets:MBook1", workbookId: "w2", data: { ...data(3), metadata: { origin_matrix: {} } } },
      ],
      workbooks: [
        { id: "w1", name: "Two sheets", originBook: "Book1" },
        { id: "w2", name: "MBook1" },
      ],
      selectedIds: ["s1"],
    });
    exportMock.mockResolvedValue({ matrixFallbacks: 1, droppedTextColumns: "" }); // what the writer reports
    await runExportOriginProject(useApp.getState);
    expect(lastBody().matrices_as_matrix).toBeUndefined(); // default: X/Y/Z columns
    const sent = lastBody().datasets;
    expect(sent.map((d) => [d.group, d.book])).toEqual([
      ["w1", "Book1"],
      ["w1", "Book1"],
      [undefined, undefined], // alone in its workbook: its own book, as before
    ]);
    const toasts = useToasts.getState().toasts.map((t) => t.msg);
    expect(toasts).toContain("exported Origin project (2 books, 3 sheets)");
    expect(toasts).toContain(
      "1 matrix book was written as X/Y/Z worksheet columns — turn on Preferences ▸ Write matrix books as Origin matrices (not yet verified in Origin) to write them as matrices",
    );
  });

  it("asks for Origin matrices only when the preference is on, and says why one still fell back", async () => {
    useApp.setState({
      datasets: [{ id: "m1", name: "M:MBook1", data: { ...data(3), metadata: { origin_matrix: {} } } }],
      selectedIds: [],
      opjWriteMatrices: true,
    });
    exportMock.mockResolvedValue({ matrixFallbacks: 1, droppedTextColumns: "" });
    await runExportOriginProject(useApp.getState);
    expect(lastBody().matrices_as_matrix).toBe(true);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toContain(
      "1 matrix book was written as X/Y/Z worksheet columns — complex, edited, or sharing a workbook, so not as an Origin matrix",
    );
  });

  it("says nothing about matrices when the writer wrote every one as a matrix", async () => {
    useApp.setState({
      datasets: [{ id: "m1", name: "M:MBook1", data: { ...data(3), metadata: { origin_matrix: {} } } }],
      selectedIds: [],
      opjWriteMatrices: true,
    });
    await runExportOriginProject(useApp.getState);
    expect(useToasts.getState().toasts.map((t) => t.msg).join(" ")).not.toMatch(/matrix/);
  });

  it("exports only a multi-selection, in Library order", async () => {
    useApp.setState({ selectedIds: ["d3", "d1"] });
    await runExportOriginProject(useApp.getState);
    expect(lastBody().datasets.map((d) => d.name)).toEqual(["loopA", "rocking"]);
  });

  it("resolves full data first instead of sending a lazy preview", async () => {
    const full = data(9, "Moment");
    const resolveDatasets = vi.fn(async (ids: string[]) =>
      ids.map((id) => ({ id, name: `${id}.opju`, data: full })),
    );
    useApp.setState({ resolveDatasets });
    await runExportOriginProject(useApp.getState);
    expect(resolveDatasets).toHaveBeenCalledWith(["d1", "d2", "d3"]);
    const sent = { ...full, metadata: { error_roles: [] } };
    expect(lastBody().datasets.map((d) => d.dataset)).toEqual([sent, sent, sent]);
  });

  it("sends each book's live error bindings as error_roles", async () => {
    const live = [{ channel: 0, target: 0, axis: "y" as const, side: "both" as const }];
    const book: Dataset = { id: "d1", name: "loopA.dat", data: data(1), errorRoles: live };
    // An earlier test swaps in a resolveDatasets mock; resolve to this book.
    useApp.setState({ datasets: [book], selectedIds: [], resolveDatasets: async () => [book] });
    await runExportOriginProject(useApp.getState);
    expect(lastBody().datasets[0].dataset.metadata.error_roles).toEqual(live);
  });

  it("names the file after the open project", async () => {
    useApp.setState({ currentProject: { name: "MOKE survey.dwk", path: "/p/MOKE survey.dwk" } });
    await runExportOriginProject(useApp.getState);
    expect(lastBody().filename).toBe("MOKE survey");
    useApp.setState({ currentProject: null });
  });

  it("names the file after a single exported book when no project is open", async () => {
    useApp.setState({ datasets: [{ id: "d1", name: "loopA.dat", data: data(1) }], selectedIds: [] });
    await runExportOriginProject(useApp.getState);
    expect(lastBody().filename).toBe("loopA");
  });

  it("reports an empty session without calling the route", async () => {
    useApp.setState({ datasets: [], selectedIds: [], activeId: null });
    await runExportOriginProject(useApp.getState);
    expect(exportMock).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe("no datasets to export");
  });

  it("Cancel aborts the request with a status line and no error toast", async () => {
    let signal: AbortSignal | undefined;
    exportMock.mockImplementation((_body, s) => {
      signal = s;
      return new Promise<OriginProjectResult>((_, reject) =>
        s?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
      );
    });
    const p = runExportOriginProject(useApp.getState);
    await vi.waitFor(() => expect(signal).toBeDefined());
    expect(usePendingOps.getState().ops.map((o) => o.label)).toEqual(["Exporting Origin project (3 books)…"]);
    usePendingOps.getState().ops[0].cancel?.();
    await p;
    expect(signal?.aborted).toBe(true);
    expect(useApp.getState().status).toBe("export cancelled");
    expect(useToasts.getState().toasts).toEqual([]);
    expect(usePendingOps.getState().ops).toEqual([]);
  });

  it("reports a route failure as a failure", async () => {
    exportMock.mockRejectedValue(new Error("opj_bytes needs at least one DataStruct"));
    await runExportOriginProject(useApp.getState);
    const msg = "export failed: opj_bytes needs at least one DataStruct";
    expect(useApp.getState().status).toBe(msg);
    expect(useToasts.getState().toasts.map((t) => [t.msg, t.kind])).toEqual([[msg, "danger"]]);
  });
});

describe("File ▸ Export Origin project (.opj)…", () => {
  it("is a File-menu command", () => {
    const cmd = buildFileCommands(useApp.getState).find((c) => c.id === "export-origin-project");
    expect(cmd?.group).toBe("File");
    expect(cmd?.label).toBe("Export Origin project (.opj)…");
  });

  it("reaches the route through the lazy chunk", async () => {
    buildFileCommands(useApp.getState).find((c) => c.id === "export-origin-project")!.run();
    await vi.waitFor(() => expect(useApp.getState().status).toBe("exported Origin project (3 books)"));
  });

  it("keeps the body out of the eager bundle", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(resolve(here, "fileCommands.ts"), "utf-8");
    expect(src).toContain('import("./originProjectExport")');
    expect(src).not.toMatch(/^import(?!\s+type)[^;]*from\s+"\.\/originProjectExport"/m);
    expect(src).not.toMatch(/^import(?!\s+type)[^;]*from\s+"\.\.\/lib\/api\/originProject"/m);
  });

  it("names the text columns the .opj dropped in the status and a toast", async () => {
    exportMock.mockResolvedValue({ matrixFallbacks: 0, droppedTextColumns: "loopA: Sample, Lot" });
    await runExportOriginProject(useApp.getState);
    expect(useApp.getState().status).toContain("text columns not exported: loopA: Sample, Lot");
    expect(useToasts.getState().toasts.map((t) => t.msg).join("\n")).toContain("Sample, Lot");
  });
});
