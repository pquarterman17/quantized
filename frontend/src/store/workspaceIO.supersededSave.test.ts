// BUG-045: a save that lands after another project was opened writes its file and says so, but moves
// neither the current project, its lock, its dirty marker nor Recent Projects.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { SHELL_KINDS, setShellOf } from "../test/shellImpls";

import { useProjectLock } from "./projectLock";
import { useRecentProjects } from "./recentProjects";
import { useApp } from "./useApp";

const data = { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: {} };
const NEW = { name: "new.dwk", path: "/new/new.dwk" };

/** File > Open of another project while the write is still going. */
function openAnother(): void {
  useApp.getState().loadWorkspace({
    datasets: [{ id: "b", name: "b.dat", data }, { id: "c", name: "c.dat", data }],
    folders: [], activeId: "b", selectedIds: [], expandedFolders: [], originFigures: [],
    originFidelity: [], reports: [], figureDocs: [], editableFigures: [],
  });
  useApp.getState().setCurrentProject(NEW);
  useProjectLock.setState({ status: "held-by-me", path: NEW.path, record: { instanceId: "x", token: "t", acquiredAt: 0, heartbeatAt: 0 } });
}

beforeEach(() => {
  vi.clearAllMocks();
  useRecentProjects.setState({ recentProjects: [] });
  useProjectLock.setState({ status: "unlocked", record: null, path: null, openedAsCopy: false });
  useApp.setState({ datasets: [{ id: "a", name: "a.dat", data }], activeId: "a", plotWindows: [], focusedWindowId: null, currentProject: null, projectDirty: true });
});

describe.each(SHELL_KINDS)("%s shell: a save that lands after another project was opened", (kind) => {
  async function run(start: () => Promise<void>) {
    let land!: () => void;
    let started!: () => void;
    const writing = new Promise<void>((resolve) => (started = resolve));
    const write = vi.fn((path: string) => (started(), new Promise((resolve) => (land = () => resolve({ ok: true, path })))));
    setShellOf(kind, {
      save_file_dialog: async () => ({ path: "/old/copy.dwk" }),
      write_project_file: write,
      path_status: async () => ({ state: "available" }),
    });
    const saving = start();
    await writing;
    openAnother();
    useApp.getState().markProjectDirty(); // the new project has an edit of its own
    land();
    await saving;
    expect(useApp.getState().currentProject).toEqual(NEW);
    expect(useApp.getState().projectDirty).toBe(true);
    expect(useProjectLock.getState().path).toBe(NEW.path);
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
    expect(useApp.getState().status).toBe(`saved the previous workspace to ${write.mock.calls[0]![0]} — 1 dataset`);
  }

  it("quick Save writes nothing when another project opened before its content was taken", async () => {
    const write = vi.fn(async (path: string) => ({ ok: true, path }));
    let answer!: () => void;
    let started!: () => void;
    const asking = new Promise<void>((resolve) => (started = resolve));
    setShellOf(kind, { write_project_file: write, path_status: () => (started(), new Promise((r) => (answer = () => r({ state: "available" })))) });
    useApp.setState({ currentProject: { name: "old.dwk", path: "/old/old.dwk" } });
    useProjectLock.setState({ status: "held-by-me", path: "/old/old.dwk", record: { instanceId: useProjectLock.getState().instanceId, token: "o", acquiredAt: Date.now(), heartbeatAt: Date.now() } });
    const saving = useApp.getState().saveWorkspace();
    await asking;
    openAnother();
    answer();
    await saving;
    expect(write).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe("save cancelled — another project was opened before old.dwk was written");
  });

  it("Save As", () => run(() => useApp.getState().saveWorkspaceToFile()));

  it("quick Save", () => {
    useApp.setState({ currentProject: { name: "old.dwk", path: "/old/old.dwk" } });
    useProjectLock.setState({ status: "held-by-me", path: "/old/old.dwk", record: { instanceId: useProjectLock.getState().instanceId, token: "o", acquiredAt: Date.now(), heartbeatAt: Date.now() } });
    return run(() => useApp.getState().saveWorkspace());
  });
});
