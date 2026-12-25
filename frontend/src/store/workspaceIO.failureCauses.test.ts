// A desktop save that fails says why, in the bridge's own cause, and never
// blames another window or a change that did not happen. Through the real
// HTTP bridge and the real desktop lock provider (test/fakeShell).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setShell } from "../test/fakeShell";

import { createDesktopLockProvider } from "../lib/desktopLockProvider";
import { saveBlob } from "../lib/download";
import type { DataStruct } from "../lib/types";
import { useProjectLock } from "./projectLock";
import { useRecentProjects } from "./recentProjects";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";
import { statusTitle } from "../lib/statusLine";
import { useWorkingPaths } from "./workingPaths";

vi.mock("../lib/download", () => ({ saveBlob: vi.fn() }));

const data: DataStruct = { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} };
const P = { name: "run.dwk", path: "/work/proj/run.dwk" };
const TOKEN = "mine";

const status = () => useApp.getState().status;
const toasts = () => useToasts.getState().toasts;

function holding(): void {
  useApp.getState().setCurrentProject(P);
  useProjectLock.setState({
    path: P.path,
    status: "held-by-me",
    openedAsCopy: false,
    needsSaveDialog: false,
    record: { instanceId: useProjectLock.getState().instanceId, token: TOKEN, acquiredAt: Date.now(), heartbeatAt: Date.now() },
  });
  useApp.getState().markProjectDirty();
}

beforeEach(() => {
  vi.clearAllMocks();
  setShell(null);
  localStorage.clear();
  useWorkingPaths.setState({ paths: [], current: "" });
  useRecentProjects.setState({ recentProjects: [] });
  useToasts.setState({ toasts: [] });
  useProjectLock.setState({
    status: "unlocked",
    record: null,
    path: null,
    openedAsCopy: false,
    needsSaveDialog: false,
    unverifiableHeartbeats: 0,
    provider: createDesktopLockProvider(),
  });
  useApp.setState({
    datasets: [{ id: "a", name: "a.dat", data }],
    activeId: "a",
    plotWindows: [],
    focusedWindowId: null,
    currentProject: null,
    projectDirty: false,
    status: "",
  });
});

afterEach(() => setShell(null));

// The reason first and the file's name: a long path in front cut both off.
const CAUSES: [string, RegExp][] = [
  ["read only", /^save failed — read-only file: run\.dwk\. Clear the mark or use Save As; the file on disk is unchanged$/],
  ["no access", /^save failed — open in another program, or a locked folder: run\.dwk\. Try Save As; the file on disk is unchanged$/],
  ["in use", /^save failed — another program has it open: run\.dwk\. Close it there, or use Save As; the file on disk is unchanged$/],
  ["disk full", /^save failed — drive full: run\.dwk\. Free some space, or use Save As to another drive/],
  ["path too long", /^save failed — path too long: run\.dwk\. Use Save As with a shorter name or folder; nothing was written$/],
  ["folder missing", /^save failed — folder gone: run\.dwk\. Use Save As; nothing was written$/],
];

describe("Ctrl+S when the write fails", () => {
  it.each(CAUSES)("says the cause (%s), keeps the project unsaved, asks and downloads nothing", async (cause, text) => {
    const ask = vi.fn();
    setShell({
      save_file_dialog: ask,
      write_project_file: async () => ({ ok: false, error: "[WinError 5] Access is denied: 'C:\\\\x\\\\.qz-write-ab12'", cause }),
    });
    holding();
    await useApp.getState().saveWorkspace();

    expect(status()).toMatch(text);
    expect(status()).not.toMatch(/WinError|qz-write/); // never the raw error
    expect(toasts().map((t) => t.kind)).toEqual(["danger"]);
    expect(useApp.getState().statusDanger).toBe(status()); // the status dot is red, not green
    expect(useApp.getState().projectDirty).toBe(true);
    expect(useApp.getState().currentProject).toEqual(P);
    expect(useProjectLock.getState()).toMatchObject({ path: P.path, status: "held-by-me" }); // still ours: a retry writes
    expect(ask).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
  });

  it("keeps the plain words when the bridge names no cause", async () => {
    setShell({ write_project_file: async () => ({ ok: false, error: "[Errno 5] Input/output error" }) });
    holding();
    const timers = vi.spyOn(window, "setTimeout");
    await useApp.getState().saveWorkspace();
    expect(timers.mock.calls.map((c) => c[1])).toContain(10_000); // the toast stays long enough to read
    timers.mockRestore();
    expect(status()).toBe("save failed — could not write run.dwk. Try Save As; the file on disk is unchanged");
    expect(statusTitle(status())).toBe(`${status()}\n${P.path}`); // the whole path: the line's tooltip
  });
});

describe("Save As when the write to the chosen file fails", () => {
  it("says the cause and points at another folder", async () => {
    setShell({
      save_file_dialog: async () => ({ path: "/usb/run.dwk" }),
      project_lock_read: async () => ({ record: null }),
      project_lock_acquire: async () => ({ acquired: true, record: { version: 1, token: "t", instanceId: "i", hostname: "h", pid: 1, acquiredAt: Date.now(), heartbeatAt: Date.now() } }),
      project_lock_release: async () => ({ released: true }),
      write_project_file: async () => ({ ok: false, error: "[Errno 28] No space left on device", cause: "disk full" }),
    });
    useApp.getState().markProjectDirty();
    await useApp.getState().saveWorkspaceToFile();
    expect(status()).toBe("save failed — drive full: run.dwk. Free some space, or use Save As to another drive; the file on disk is unchanged");
    expect(useApp.getState().currentProject).toBeNull();
    expect(useApp.getState().projectDirty).toBe(true);
    expect(saveBlob).not.toHaveBeenCalled();
  });
});

describe("a file that cannot be read is not said to have been changed", () => {
  it("when the write finds it unreadable: says so, then asks where to save", async () => {
    const ask = vi.fn(async () => ({ path: null }));
    setShell({ save_file_dialog: ask, write_project_file: async () => ({ ok: false, error: "cannot be read" }) });
    holding();
    await useApp.getState().saveWorkspace();

    expect(ask).toHaveBeenCalledTimes(1);
    expect(status()).toBe("run.dwk cannot be read right now: another program may have it open. Choose where to save, or close it there and save again.");
    expect(toasts().some((t) => /was changed by another window/.test(t.msg))).toBe(false);
    expect(useApp.getState().projectDirty).toBe(true);
  });

  it("when the look before the save finds it unreadable", async () => {
    const ask = vi.fn(async () => ({ path: null }));
    const write = vi.fn();
    setShell({
      save_file_dialog: ask,
      write_project_file: write,
      project_lock_read: async () => ({ record: null, writable: false, reason: "cannot be read" }),
    });
    holding();
    await useApp.getState().saveWorkspace();
    expect(write).not.toHaveBeenCalled();
    expect(status()).toMatch(/^run\.dwk cannot be read right now/);
  });

  it("a file that WAS changed is still said to be changed", async () => {
    setShell({ save_file_dialog: async () => ({ path: null }), write_project_file: async () => ({ ok: false, error: "changed on disk" }) });
    holding();
    await useApp.getState().saveWorkspace();
    expect(status()).toMatch(/^run\.dwk was changed by another window or program/);
  });
});

describe("Save As into a folder that takes no new files", () => {
  function folder(acquire: Record<string, unknown>) {
    const api = {
      save_file_dialog: vi.fn(async () => ({ path: "/readonly/run.dwk" })),
      project_lock_read: vi.fn(async () => ({ record: null })),
      project_lock_acquire: vi.fn(async () => acquire),
      write_project_file: vi.fn(async (path: string) => ({ ok: true, path })),
    };
    setShell(api);
    useApp.getState().markProjectDirty();
    return api;
  }

  it("says files cannot be created there, not that another instance has the project", async () => {
    const api = folder({ acquired: false, record: null, unverifiable: true, error: "[Errno 13] Permission denied: '/readonly/run.dwk.lock'", cause: "cannot create" });
    await useApp.getState().saveWorkspaceToFile();

    expect(status()).toBe("save failed — files cannot be created in the folder readonly (it may be read-only). Choose another folder.");
    expect(toasts().some((t) => /another instance/.test(t.msg))).toBe(false);
    expect(api.write_project_file).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().projectDirty).toBe(true);
    expect(useApp.getState().currentProject).toBeNull();
    expect(useProjectLock.getState().path).toBeNull();
  });

  // Was "open for editing in another instance": nothing says one does.
  it("refuses, naming the lock file, when the lock could not be verified", async () => {
    const api = folder({ acquired: false, record: null, unverifiable: true, error: "corrupt lock file" });
    await useApp.getState().saveWorkspaceToFile();
    expect(status()).toBe("save refused — could not read the lock file run.dwk.lock. If no other window has this project open, delete that file and save again, or choose another name.");
    expect(api.write_project_file).not.toHaveBeenCalled();
  });
});

describe("Save As onto this window's own lock after the store lost track of it", () => {
  it("writes with the lock that is on disk instead of calling it another instance's", async () => {
    const mine = { version: 1, token: "on-disk", instanceId: "this-process", hostname: "h", pid: 1, acquiredAt: Date.now(), heartbeatAt: Date.now() };
    const api = {
      save_file_dialog: vi.fn(async () => ({ path: P.path })),
      path_status: vi.fn(async () => ({ state: "ok", path: P.path })),
      project_lock_read: vi.fn(async () => ({ record: mine })),
      // The backend refuses to take a live lock twice, and hands back the holder: this window.
      project_lock_acquire: vi.fn(async () => ({ acquired: false, record: mine })),
      write_project_file: vi.fn(async (path: string, _content: string, token?: string) => (token === "on-disk" ? { ok: true, path } : { ok: false, error: "lock lost" })),
    };
    setShell(api);
    useApp.getState().setCurrentProject(P);
    // The drive was away: three heartbeats could not ask, and the window was demoted.
    useProjectLock.setState({
      path: P.path,
      status: "held-by-other-live",
      needsSaveDialog: true,
      instanceId: "this-process",
      record: { instanceId: "this-process", token: "on-disk", acquiredAt: Date.now(), heartbeatAt: Date.now() },
    });
    useApp.getState().markProjectDirty();

    await useApp.getState().saveWorkspace(); // the drive is back: Ctrl+S asks, and the same file is chosen

    expect(toasts().some((t) => /another instance/.test(t.msg))).toBe(false);
    expect(api.project_lock_acquire).not.toHaveBeenCalled();
    expect(api.write_project_file).toHaveBeenCalledWith(P.path, expect.any(String), "on-disk", false);
    expect(status()).toBe(`saved project to ${P.path} — 1 dataset`);
    expect(useApp.getState().projectDirty).toBe(false);
    expect(useProjectLock.getState()).toMatchObject({ path: P.path, status: "held-by-me", needsSaveDialog: false });
  });

  it("never does so for a record with no token (a file this window may not write)", async () => {
    const mine = { version: 1, token: "", instanceId: "this-process", hostname: "h", pid: 1, acquiredAt: Date.now(), heartbeatAt: Date.now() };
    const api = {
      save_file_dialog: vi.fn(async () => ({ path: P.path })),
      project_lock_read: vi.fn(async () => ({ record: mine })),
      project_lock_acquire: vi.fn(async () => ({ acquired: false, record: mine })),
      write_project_file: vi.fn(async (path: string) => ({ ok: true, path })),
    };
    setShell(api);
    useProjectLock.setState({ instanceId: "this-process" });
    useApp.getState().markProjectDirty();
    await useApp.getState().saveWorkspaceToFile();
    expect(api.project_lock_acquire).toHaveBeenCalledTimes(1);
    expect(api.write_project_file).not.toHaveBeenCalled();
  });
});
