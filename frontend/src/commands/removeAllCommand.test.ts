import { beforeEach, describe, expect, it, vi } from "vitest";

import { askConfirm } from "../components/overlays/ConfirmDialog";
import { createPageDocument } from "../lib/pageDocumentActions";
import { useImportBatch } from "../store/importBatch";
import { usePendingOps } from "../store/pendingOps";
import { createInMemoryLockProvider, useProjectLock } from "../store/projectLock";
import { useApp } from "../store/useApp";
import { answer, openUnsavedCloseDialog } from "../test/saveQuestion";
import { buildFileCommands } from "./fileCommands";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../components/overlays/UnsavedCloseDialog", () => import("../test/saveQuestion"));

/** Run the command, then let its lazy body (commands/fileCommandsLazy.ts)
 *  load (the "Loading Remove all…" busy op ends) and run up to its first
 *  real wait. */
async function runRemoveAll(): Promise<void> {
  const action = buildFileCommands(useApp.getState).find((item) => item.id === "remove-all");
  if (!action) throw new Error("remove-all command missing");
  action.run();
  await vi.waitFor(() => expect(usePendingOps.getState().ops).toHaveLength(0));
  await settle();
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("File ▸ Remove all", () => {
  beforeEach(() => {
    vi.mocked(askConfirm).mockReset();
    useImportBatch.setState({ running: false });
    usePendingOps.setState({ ops: [] });
    useApp.setState({
      datasets: [], folders: [], workbooks: [], pages: [], reports: [], figureDocs: [], editableFigures: [],
      macroSteps: [], techniqueViewMemory: {}, history: [], future: [],
    });
  });

  it("does not mistake a dataset-free project with other content for an empty project", async () => {
    useApp.setState({ pages: [createPageDocument({ id: "page-1", name: "Figure page" })] });
    vi.mocked(askConfirm).mockResolvedValue(false);
    await runRemoveAll();
    expect(askConfirm).toHaveBeenCalledOnce();
    expect(vi.mocked(askConfirm).mock.calls[0][1]).toContain("dataset-free project");
    expect(useApp.getState().pages).toHaveLength(1);
  });

  it("describes the real current-session undo behavior", async () => {
    useApp.setState({ datasets: [{ id: "d1", name: "data", data: { time: [], values: [], labels: [], units: [], metadata: {} } }] });
    vi.mocked(askConfirm).mockResolvedValue(false);
    await runRemoveAll();
    const message = vi.mocked(askConfirm).mock.calls[0][1];
    expect(message).toContain("Edit ▸ Undo brings them back while this delete is still in the undo history");
    expect(message).not.toContain("until you close the app"); // the history is bounded (undoDepth)
    expect(message).not.toContain("can't be undone");
  });

  it("does not clear the project while an import can still append results", async () => {
    useApp.setState({ datasets: [{ id: "d1", name: "data", data: { time: [], values: [], labels: [], units: [], metadata: {} } }] });
    useImportBatch.setState({ running: true });
    vi.mocked(askConfirm).mockResolvedValue(true);

    await runRemoveAll();

    expect(askConfirm).not.toHaveBeenCalled();
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("rechecks for an import that starts while confirmation is open", async () => {
    useApp.setState({ datasets: [{ id: "d1", name: "data", data: { time: [], values: [], labels: [], units: [], metadata: {} } }] });
    let confirm: ((ok: boolean) => void) | undefined;
    vi.mocked(askConfirm).mockReturnValue(new Promise((resolve) => { confirm = resolve; }));

    await runRemoveAll();
    expect(askConfirm).toHaveBeenCalledOnce();
    useImportBatch.setState({ running: true });
    confirm?.(true);
    await settle();

    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("releases the project lock, but only once the project has actually been cleared", async () => {
    useProjectLock.setState({ provider: createInMemoryLockProvider(useProjectLock.getState().instanceId), path: null, record: null, status: "unlocked", openedAsCopy: false });
    await useProjectLock.getState().openProject("/p/loaded.dwk");
    useApp.setState({
      datasets: [{ id: "d1", name: "data", data: { time: [], values: [], labels: [], units: [], metadata: {} } }],
      currentProject: { name: "loaded.dwk", path: "/p/loaded.dwk" },
    });
    // A clear that throws must leave the loaded project's lock in place, so
    // the lock may only be dropped after `clearAll` has returned.
    const clearAll = useApp.getState().clearAll;
    let lockDuringClear: string | null | undefined;
    useApp.setState({ clearAll: () => { lockDuringClear = useProjectLock.getState().path; clearAll(); } });
    vi.mocked(askConfirm).mockResolvedValue(true);
    try {
      await runRemoveAll();
    } finally {
      useApp.setState({ clearAll });
    }

    expect(lockDuringClear).toBe("/p/loaded.dwk");
    expect(useProjectLock.getState().path).toBeNull();
    expect(useApp.getState().currentProject).toBeNull();
  });

  it("undo restores recorded macro steps and technique-specific view memory", async () => {
    const macroStep = { op: "normalize", params: { datasetId: "d1" } } as never;
    const techniqueViewMemory = { "magnetometry.mvsh": { yScale: "log" } } as never;
    useApp.setState({
      datasets: [{ id: "d1", name: "data", data: { time: [], values: [], labels: [], units: [], metadata: {} } }],
      macroSteps: [macroStep], techniqueViewMemory,
    });
    vi.mocked(askConfirm).mockResolvedValue(true);

    await runRemoveAll();
    expect(useApp.getState().macroSteps).toEqual([]);
    expect(useApp.getState().techniqueViewMemory).toEqual({});

    useApp.getState().undo();
    expect(useApp.getState().macroSteps).toEqual([macroStep]);
    expect(useApp.getState().techniqueViewMemory).toEqual(techniqueViewMemory);
  });
});

// Redesign 6.6 + 3.4: Ctrl+N and File ▸ New ▸ Project are one command, behind the project model's
// Save / Don't save / Cancel question.
describe("File ▸ New ▸ Project", () => {
  const run = async () => {
    buildFileCommands(useApp.getState).find((item) => item.id === "new-project")!.run();
    await vi.waitFor(() => expect(usePendingOps.getState().ops).toHaveLength(0));
    await vi.dynamicImportSettled();
    await settle();
  };
  const one = { id: "d1", name: "data", data: { time: [], values: [], labels: [], units: [], metadata: {} } };

  beforeEach(() => {
    vi.mocked(openUnsavedCloseDialog).mockClear();
    useImportBatch.setState({ running: false });
    usePendingOps.setState({ ops: [] });
    useApp.setState({ datasets: [one], history: [], future: [], currentProject: { name: "p.dwk", path: "/p.dwk" }, projectDirty: true });
  });

  it("asks first, and keeps everything on Cancel", async () => {
    vi.mocked(openUnsavedCloseDialog).mockReturnValueOnce(answer("cancel"));
    await run();
    expect(openUnsavedCloseDialog).toHaveBeenCalledOnce();
    expect(vi.mocked(openUnsavedCloseDialog).mock.calls[0][0].name).toBe("p.dwk");
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(useApp.getState().currentProject).not.toBeNull();
  });

  it("empties the project, unbinds its file, and Undo brings both back", async () => {
    await run(); // the stand-in answers "Don't save"
    await vi.waitFor(() => expect(useApp.getState().datasets).toHaveLength(0));
    // Save must not write the empty project over the old file.
    expect(useApp.getState().currentProject).toBeNull();
    useApp.getState().undo();
    expect(useApp.getState().datasets).toHaveLength(1);
    await vi.waitFor(() => expect(useApp.getState().currentProject?.path).toBe("/p.dwk"));
  });
});
