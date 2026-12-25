// "Open workspace (.dwk)…" REPLACES the entire library — datasets, folders,
// reports, figure docs, saved specs, macro steps, windows. It used to do that
// on one click with no confirm AND no undo entry, while the strictly LESS
// destructive "Remove all…" in the same menu both confirmed and recorded
// undo. The 800ms autosave debounce then overwrote the discarded session's
// autosave record, so the loss was total within about a second.
//
// The guard lives on the COMMAND, not inside `loadWorkspace`, because that
// action has two legitimate non-interactive callers: `clearAll` (confirmed at
// its own call site) and the startup autosave restore. The last test here is
// the one that matters for that choice — a restore must never prompt.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildFileCommands } from "./fileCommands";
import { askConfirm } from "../components/overlays/ConfirmDialog";
import { createFigureDocument } from "../lib/figureDocument";
import { openFilePicker } from "../lib/openFilePicker";
import { createPageDocument } from "../lib/pageDocumentActions";
import { defaultPlotView } from "../lib/plotview";
import { WORKSPACE_FORMAT } from "../lib/workspace";
import { useApp } from "../store/useApp";
import { useImportBatch } from "../store/importBatch";
import type { DataStruct, Dataset } from "../lib/types";
import { answer, openUnsavedCloseDialog as asked } from "../test/saveQuestion";

vi.mock("../components/overlays/UnsavedCloseDialog", () => import("../test/saveQuestion"));
vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../lib/openFilePicker", async (orig) => ({
  ...(await orig<typeof import("../lib/openFilePicker")>()),
  openFilePicker: vi.fn(),
}));

const data: DataStruct = {
  time: [0, 1],
  values: [[1], [2]],
  labels: ["y"],
  units: [""],
  metadata: {},
};
const ds = (id: string): Dataset => ({ id, name: `${id}.dat`, data });

/** Drive the picker's callback with a one-file .dwk payload, then let the
 *  whole async chain settle: file.text() -> dispatch -> askConfirm -> apply. */
async function pickWorkspaceFile(json: string) {
  // Unsaved work: the question is answered before the picker opens.
  await vi.dynamicImportSettled();
  for (let i = 0; i < 6; i++) await Promise.resolve();
  const cb = vi.mocked(openFilePicker).mock.calls.at(-1)?.[0];
  // "Cancel" on the question: no picker opens at all, which is the whole answer.
  if (!cb && asked.mock.calls.length) return;
  if (!cb) throw new Error("openFilePicker was never called");
  cb([{ text: () => Promise.resolve(json) } as unknown as File]);
  // The no-Worker parse fallback loads the `.dwk` parse core with a dynamic
  // import (bundle headroom slice 9) — settle it before counting ticks.
  await vi.dynamicImportSettled();
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

const WS = JSON.stringify({
  format: WORKSPACE_FORMAT,
  version: 3,
  datasets: [],
  folders: [],
});

function openWorkspace() {
  const cmd = buildFileCommands(useApp.getState).find((c) => c.id === "open-workspace");
  if (!cmd) throw new Error("open-workspace command not registered");
  cmd.run();
}

beforeEach(() => {
  asked.mockReset().mockImplementation(() => answer("discard"));
  vi.mocked(askConfirm).mockReset();
  vi.mocked(openFilePicker).mockReset();
  useImportBatch.setState({ running: false });
  useApp.setState({
    datasets: [ds("a"), ds("b")],
    activeId: "a",
    selectedIds: [],
    currentProject: null,
    projectDirty: false,
  });
});

describe("Open project — confirms before replacing the library", () => {
  it("does not replace the project when an import starts while confirmation is open", async () => {
    asked.mockImplementation(() => {
      useImportBatch.setState({ running: true });
      return answer("discard");
    });
    openWorkspace();
    await pickWorkspaceFile(WS);
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a", "b"]);
  });

  it("asks before discarding a non-empty library", async () => {
    asked.mockImplementation(() => answer("cancel"));
    openWorkspace();
    await pickWorkspaceFile(WS);
    expect(asked).toHaveBeenCalledOnce();
  });

  it("declining keeps every dataset", async () => {
    asked.mockImplementation(() => answer("cancel"));
    openWorkspace();
    await pickWorkspaceFile(WS);
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a", "b"]);
  });

  it("counts what would be lost, so the prompt is not generic", async () => {
    asked.mockImplementation(() => answer("cancel"));
    openWorkspace();
    await pickWorkspaceFile(WS);
    expect(asked.mock.calls[0]![0].message).toContain("2 datasets");
  });

  it("does NOT prompt when the library is already empty (nothing to lose)", async () => {
    useApp.setState({ datasets: [], activeId: null, selectedIds: [] });
    openWorkspace();
    await pickWorkspaceFile(WS);
    expect(asked).not.toHaveBeenCalled();
  });

  it("records an undo entry so the replace is recoverable", async () => {
    asked.mockImplementation(() => answer("discard"));
    const before = useApp.getState().history.length;
    openWorkspace();
    await pickWorkspaceFile(WS);
    expect(useApp.getState().history.length).toBeGreaterThan(before);
    expect(useApp.getState().history.at(-1)?.label).toBe("open project");
  });

  it("clears the project identity — a browser-picked file has no durable path (P1.2 box 1)", async () => {
    asked.mockImplementation(() => answer("discard"));
    useApp.getState().setCurrentProject({ name: "old.dwk", path: "/old.dwk" });
    openWorkspace();
    await pickWorkspaceFile(WS);
    expect(useApp.getState().currentProject).toBeNull();
  });

  it("the autosave restore path still calls loadWorkspace WITHOUT prompting", () => {
    // The reason the guard is on the command and not in the store action.
    useApp.getState().loadWorkspace({ datasets: [ds("restored")], folders: [] });
    expect(asked).not.toHaveBeenCalled();
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["restored"]);
  });
});

// Sol's PR #152 review (P1): the confirm gate checked ONLY
// `datasets.length`, so a dataset-free session that still held folders,
// workbooks, frozen editable/publication figures, pages, reports, smart
// folders, saved graphs, macro steps, or saved ROIs got silently replaced —
// `replaceConfirmMessage` even NAMES some of those without ever gating on
// them. `hasWorkspaceContent` (lib/openWorkspaceReplace.ts) now covers every persisted,
// user-owned collection `loadWorkspace` resets unconditionally.
describe("Open project — confirms for a dataset-free project that still holds other content", () => {
  beforeEach(() => {
    useApp.setState({
      datasets: [],
      activeId: null,
      selectedIds: [],
      editableFigures: [
        createFigureDocument({ id: "fig-1", name: "Frozen figure", datasetId: null, view: defaultPlotView() }),
      ],
      pages: [createPageDocument({ id: "page-1", name: "Panel", rows: 1, cols: 1 })],
      reports: [{ id: "rep-1", name: "Report", datasetId: null, report: { title: "Report", sections: [] } }],
      analysisResults: [{
        version: 1, id: "result-1", name: "Saved result",
        producer: { id: "future", label: "Future analysis", version: 1 },
        sources: [], outputs: [], warnings: [], createdAt: "2026-10-08T00:00:00Z",
      }],
    });
  });

  it("asks before discarding it (0 datasets is NOT the same as an empty session)", async () => {
    asked.mockImplementation(() => answer("cancel"));
    openWorkspace();
    await pickWorkspaceFile(WS);
    expect(asked).toHaveBeenCalledOnce();
  });

  it("asks for a session holding only a note, in words that cover it", async () => {
    useApp.setState({ editableFigures: [], pages: [], reports: [], analysisResults: [], projectNotes: [{ id: "n1", name: "log", text: "t", created: 1, updated: 1 }] });
    asked.mockImplementation(() => answer("cancel"));
    openWorkspace();
    await pickWorkspaceFile(WS);
    expect(asked).toHaveBeenCalledOnce();
    expect(asked.mock.calls[0]![0].message).toContain("notes");
    useApp.setState({ projectNotes: [] });
  });

  it("declining preserves the figure, page, and report", async () => {
    asked.mockImplementation(() => answer("cancel"));
    openWorkspace();
    await pickWorkspaceFile(WS);
    const s = useApp.getState();
    expect(s.editableFigures).toHaveLength(1);
    expect(s.pages).toHaveLength(1);
    expect(s.reports).toHaveLength(1);
    expect(s.analysisResults).toHaveLength(1);
  });

  it("accepting replaces them (the incoming empty doc carries none)", async () => {
    asked.mockImplementation(() => answer("discard"));
    openWorkspace();
    await pickWorkspaceFile(WS);
    const s = useApp.getState();
    expect(s.editableFigures).toEqual([]);
    expect(s.pages).toEqual([]);
    expect(s.reports).toEqual([]);
    expect(s.analysisResults).toEqual([]);
  });
});
