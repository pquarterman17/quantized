// Opening another project while a save of the current one is still travelling.
// The write carries the lock's token, so the lock must not be given up before
// the write has landed: it was, the write was refused as "lock lost", and the
// project missed the edit the person had just saved. The race is forced with a
// held write; nothing here waits on a clock (docs/testing.md).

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
const A = { name: "a.dwk", path: "/proj/a.dwk" };
const B = { name: "b.dwk", path: "/proj/b.dwk" };
const B_WORKSPACE = {
  datasets: [{ id: "b", name: "b.dat", data }],
  folders: [], activeId: "b", selectedIds: [], expandedFolders: [], originFigures: [],
  originFidelity: [], reports: [], figureDocs: [], editableFigures: [], migrationWarnings: [],
} as unknown as LoadedWorkspace;

/** Lets everything already queued run. Each step here is a resolved promise or a cached import, never I/O. */
async function settle(): Promise<void> {
  for (let i = 0; i < 25; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

/** A bridge with a real lock table: a write is refused, as the server refuses it, when its lock is gone. */
function bridge() {
  const locks = new Map<string, Record<string, unknown>>();
  const order: string[] = [];
  let seq = 0;
  let land!: () => void;
  let started!: () => void;
  const writing = new Promise<void>((resolve) => (started = resolve));
  const api = {
    path_status: async (path: string) => ({ state: "ok", path }),
    project_lock_read: async (path: string) => ({ record: locks.get(path) ?? null }),
    project_lock_acquire: async (path: string) => {
      const held = locks.get(path);
      if (held) return { acquired: false, record: held };
      const record = { version: 1, token: `token-${++seq}`, instanceId: "this-process", hostname: "h", pid: 1, acquiredAt: Date.now(), heartbeatAt: Date.now() };
      locks.set(path, record);
      return { acquired: true, record };
    },
    project_lock_release: async (path: string, token: string) => {
      order.push(`release ${path}`);
      if (locks.get(path)?.token !== token) return { released: false };
      locks.delete(path);
      return { released: true };
    },
    write_project_file: (path: string, _content: string, token?: string) => {
      started();
      return new Promise<Record<string, unknown>>((resolve) => {
        land = () => {
          const ok = locks.get(path)?.token === token;
          order.push(ok ? `write lands ${path}` : `write refused ${path}`);
          resolve(ok ? { ok: true, path } : { ok: false, error: "lock lost" });
        };
      });
    },
  };
  setShell(api);
  return { locks, order, writing, land: () => land() };
}

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  useRecentProjects.setState({ recentProjects: [] });
  useToasts.setState({ toasts: [] });
  useProjectLock.setState({ status: "unlocked", record: null, path: null, openedAsCopy: false, needsSaveDialog: false, unverifiableHeartbeats: 0, provider: createDesktopLockProvider() });
  useApp.setState({ datasets: [{ id: "a", name: "a.dat", data }], activeId: "a", plotWindows: [], focusedWindowId: null, currentProject: null, projectDirty: false, status: "" });
});

afterEach(() => setShell(null));

describe("another project is opened while a save of this one is still running", () => {
  it("the save lands with its lock, and the lock is given up only then", async () => {
    const shell = bridge();
    await useProjectLock.getState().openProject(A.path);
    expect(useProjectLock.getState().status).toBe("held-by-me");
    useApp.getState().setCurrentProject(A);
    useApp.getState().markProjectDirty();

    const saving = useApp.getState().saveWorkspace();
    await shell.writing; // the write is on its way, A's token in it

    expect(replaceWorkspace(useApp.getState, B_WORKSPACE, B)).toBe(true); // File > Open of B
    await settle();
    expect(shell.order).toEqual([]); // A's lock is still there
    expect(shell.locks.has(A.path)).toBe(true);

    shell.land();
    await saving;
    await vi.waitFor(() => expect(shell.locks.has(A.path)).toBe(false));

    expect(shell.order).toEqual([`write lands ${A.path}`, `release ${A.path}`]);
    expect(useApp.getState().status).toBe(`saved the previous workspace to ${A.path} — 1 dataset`);
    expect(useToasts.getState().toasts.some((t) => /lock was lost|save refused/.test(t.msg))).toBe(false);
    expect(useApp.getState().currentProject).toEqual(B);
    // B then takes its own lock.
    await vi.waitFor(() => expect(useProjectLock.getState()).toMatchObject({ path: B.path, status: "held-by-me" }));
    expect(shell.locks.has(B.path)).toBe(true);
  });

  it("a release with no write running does not wait", async () => {
    const shell = bridge();
    await useProjectLock.getState().openProject(A.path);
    useApp.getState().setCurrentProject(A);
    expect(replaceWorkspace(useApp.getState, B_WORKSPACE, B)).toBe(true);
    await vi.waitFor(() => expect(shell.locks.has(A.path)).toBe(false));
    expect(shell.order).toEqual([`release ${A.path}`]);
  });
});
