// Ctrl+S on a project opened from disk writes that file with no question; a
// file imported from is never written: the dialog says why and opens again.
// The bridge's own refusals are tests/test_desktop_project_open.py.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setShell } from "../test/fakeShell";

import { createDesktopLockProvider } from "../lib/desktopLockProvider";
import { replaceWorkspace } from "../lib/openWorkspaceReplace";
import type { DataStruct } from "../lib/types";
import type { LoadedWorkspace } from "../lib/workspace";
import { useProjectLock } from "./projectLock";
import { useRecentProjects } from "./recentProjects";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

const data: DataStruct = { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} };
const P = { name: "run.dwk", path: "/proj/run.dwk" };
const WORKSPACE = {
  datasets: [{ id: "a", name: "a.dat", data }],
  folders: [], activeId: "a", selectedIds: [], expandedFolders: [], originFigures: [],
  originFidelity: [], reports: [], figureDocs: [], editableFigures: [], migrationWarnings: [],
} as unknown as LoadedWorkspace;
const PATIENCE = { timeout: 8000 };
const REFUSED = "refusing to save — scan.json is a file you imported from. Choose another name.";

type Out = Record<string, unknown>;

/** The bridge as the server answers it for an opened project. */
function bridge(over: Partial<Record<"look" | "lock", Out>> = {}) {
  const api = {
    path_status: vi.fn(async () => ({ state: "ok" })),
    project_lock_read: vi.fn(async (): Promise<Out> => over.look ?? { record: null }),
    project_lock_acquire: vi.fn(async (): Promise<Out> => ({
      acquired: true,
      record: { token: "t1", instanceId: "me", hostname: "h", pid: 1, acquiredAt: Date.now(), heartbeatAt: Date.now() },
    })),
    project_lock_release: vi.fn(async () => ({ released: true })),
    save_file_dialog: vi.fn(async (_name?: string): Promise<Out> => ({ path: null })),
    write_project_file: vi.fn(async (path: string): Promise<Out> => ({ ok: true, path })),
  };
  setShell(api);
  return api;
}

const state = () => useApp.getState();

/** File > Open of `P`, through to its lock being settled. */
async function openIt(api: ReturnType<typeof bridge>): Promise<void> {
  expect(replaceWorkspace(useApp.getState, WORKSPACE, P)).toBe(true);
  await vi.waitFor(() => expect(api.project_lock_read).toHaveBeenCalled(), PATIENCE);
  await vi.waitFor(() => expect(useProjectLock.getState().status === "held-by-other-live" && useProjectLock.getState().record === null).toBe(false), PATIENCE);
  state().markProjectDirty();
}

beforeEach(() => {
  localStorage.clear();
  useRecentProjects.setState({ recentProjects: [] });
  useToasts.setState({ toasts: [] });
  useProjectLock.setState({ status: "unlocked", record: null, path: null, openedAsCopy: false, needsSaveDialog: false, unverifiableHeartbeats: 0, provider: createDesktopLockProvider() });
  useApp.setState({ datasets: [], activeId: null, plotWindows: [], focusedWindowId: null, currentProject: null, projectDirty: false, status: "", history: [], future: [] });
});
afterEach(() => setShell(null));

describe("Ctrl+S on a project opened from disk", () => {
  it("writes that file once and asks nothing", async () => {
    const api = bridge();
    await openIt(api);
    await state().saveWorkspace();
    expect(api.save_file_dialog).not.toHaveBeenCalled();
    expect(api.write_project_file).toHaveBeenCalledTimes(1);
    expect(state().status).toBe(`saved workspace to ${P.path} — 1 dataset`);
    expect(state().projectDirty).toBe(false);
  });

  it("asks when another program changed it", async () => {
    const api = bridge();
    await openIt(api);
    api.project_lock_read.mockResolvedValue({ record: null, writable: false, reason: "changed on disk" });
    await state().saveWorkspace();
    expect(api.write_project_file).not.toHaveBeenCalled();
    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(state().status).toContain("was changed by another window or program");
  });

  it("is read-only while another window holds it", async () => {
    const other = { token: "", instanceId: "other", hostname: "h", pid: 2, acquiredAt: Date.now(), heartbeatAt: Date.now() };
    const api = bridge({ look: { record: other } });
    await openIt(api);
    await state().saveWorkspace();
    expect(api.save_file_dialog).not.toHaveBeenCalled();
    expect(api.write_project_file).not.toHaveBeenCalled();
    expect(state().status).toBe("read-only — another instance has this project open for editing");
  });

  it("says it cannot write there and offers Save As", async () => {
    const api = bridge({ look: { record: null, writable: false, reason: "cannot write" } });
    await openIt(api);
    await state().saveWorkspace();
    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(state().status).toBe("run.dwk cannot be saved where it is: the file or its folder is read-only. Choose where to save.");
    expect(useToasts.getState().toasts.some((t) => /another instance/.test(t.msg))).toBe(false);
  });
});

describe("a workspace that came from importing", () => {
  beforeEach(() => useApp.setState({ datasets: [{ id: "a", name: "scan.opj", data }], activeId: "a" }));

  it("Ctrl+S opens Save As with a .dwk name", async () => {
    const api = bridge();
    await state().saveWorkspace();
    expect(api.save_file_dialog.mock.calls[0]![0]).toBe("scan.dwk");
    expect(api.write_project_file).not.toHaveBeenCalled();
  });

  it.each(["saveWorkspace", "saveWorkspaceToFile"] as const)("%s: a refused pick is said and the dialog opens again", async (action) => {
    const api = bridge();
    const said: string[] = [];
    api.save_file_dialog
      .mockResolvedValueOnce({ path: null, error: REFUSED, choose_again: true })
      .mockImplementationOnce(async () => {
        said.push(state().status);
        return { path: "/proj/new.dwk" };
      });
    await state()[action]();
    expect(said).toEqual([`save refused — ${REFUSED.slice("refusing to save — ".length)}`]);
    expect(api.write_project_file.mock.calls.map((c) => c[0])).toEqual(["/proj/new.dwk"]);
  });

  it("a failed dialog is not asked again", async () => {
    const api = bridge();
    api.save_file_dialog.mockResolvedValue({ path: null, error: "no window attached" });
    await state().saveWorkspaceToFile();
    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(state().status).toBe("save failed — no window attached");
  });
});
