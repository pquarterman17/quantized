// What the desktop save says and does when the project's place is gone, slow,
// or the Save dialog cannot open. Through the real HTTP bridge (test/fakeShell).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setShell } from "../test/fakeShell";

import { saveBlob } from "../lib/download";
import { CHECKING_DRIVE } from "../lib/slowStatus";
import type { DataStruct } from "../lib/types";
import { useProjectLock } from "./projectLock";
import { useRecentProjects } from "./recentProjects";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";
import { useWorkingPaths } from "./workingPaths";

vi.mock("../lib/download", () => ({ saveBlob: vi.fn() }));

const data: DataStruct = { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} };
const OLD = { name: "run.dwk", path: "/work/proj/run.dwk" };
const OLD_TOKEN = "token-of-the-deleted-lock-file";

const status = () => useApp.getState().status;
const toasts = () => useToasts.getState().toasts;

/** A project this window saved and holds the lock of. */
function holding(project = OLD): void {
  useApp.getState().setCurrentProject(project);
  useProjectLock.setState({
    path: project.path,
    status: "held-by-me",
    openedAsCopy: false,
    needsSaveDialog: false,
    record: { instanceId: useProjectLock.getState().instanceId, token: OLD_TOKEN, acquiredAt: Date.now(), heartbeatAt: Date.now() },
  });
  useApp.getState().markProjectDirty();
}

beforeEach(async () => {
  vi.clearAllMocks();
  setShell(null);
  localStorage.clear();
  useWorkingPaths.setState({ paths: [], current: "" });
  useRecentProjects.setState({ recentProjects: [] });
  useToasts.setState({ toasts: [] });
  const { createInMemoryLockProvider } = await import("./inMemoryLockProvider");
  useProjectLock.setState({
    status: "unlocked",
    record: null,
    path: null,
    openedAsCopy: false,
    needsSaveDialog: false,
    unverifiableHeartbeats: 0,
    provider: createInMemoryLockProvider(useProjectLock.getState().instanceId),
  });
  useApp.setState({
    datasets: [{ id: "a", name: "a.dat", data }],
    activeId: "a",
    plotWindows: [],
    focusedWindowId: null,
    currentProject: null,
    projectDirty: false,
    browserFileName: null,
    status: "",
  });
});

afterEach(() => {
  vi.useRealTimers();
  setShell(null);
});

describe("Ctrl+S after the project's folder was deleted (the drive is there)", () => {
  /** The folder and the lock file in it are gone: a write with the old token can only be refused. */
  function folderGone(chosen: string | null) {
    const api = {
      path_status: vi.fn(async () => ({ state: "missing", path: OLD.path, folder_missing: true })),
      project_lock_read: vi.fn(async () => ({ record: null })),
      save_file_dialog: vi.fn(async (_name?: string, _directory?: string) => ({ path: chosen })),
      write_project_file: vi.fn(async (path: string, _content: string, token?: string) =>
        token === OLD_TOKEN ? { ok: false, error: "lock lost" } : { ok: true, path },
      ),
    };
    setShell(api);
    holding();
    return api;
  }

  it("says the folder is gone and opens Save As at once, without trying the old file", async () => {
    const api = folderGone("/work/elsewhere/run.dwk");
    await useApp.getState().saveWorkspace();

    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(api.save_file_dialog).toHaveBeenCalledWith("run.dwk", "/work/proj"); // the bridge opens the nearest folder left
    expect(toasts().map((t) => t.msg)).toContain("The folder that held run.dwk is gone (/work/proj). Choose where to save.");
    expect(toasts().some((t) => /lock was lost|another instance/.test(t.msg))).toBe(false);
    expect(api.write_project_file).toHaveBeenCalledTimes(1);
    expect(api.write_project_file.mock.calls[0]![0]).toBe("/work/elsewhere/run.dwk");
    expect(useApp.getState().currentProject).toEqual({ name: "run.dwk", path: "/work/elsewhere/run.dwk" });
    expect(useApp.getState().projectDirty).toBe(false);
    expect(useProjectLock.getState()).toMatchObject({ path: "/work/elsewhere/run.dwk", status: "held-by-me" });
    expect(status()).toBe("saved workspace to /work/elsewhere/run.dwk — 1 dataset");
  });

  it("looks at the drive once for that save", async () => {
    const api = folderGone("/work/elsewhere/run.dwk");
    await useApp.getState().saveWorkspace();
    expect(api.path_status).toHaveBeenCalledTimes(1);
  });

  it("saves back into a folder of the same name with a new lock, not the one that is gone", async () => {
    const api = folderGone(OLD.path); // the person made the folder again in the dialog
    await useApp.getState().saveWorkspace();

    expect(api.write_project_file).toHaveBeenCalledTimes(1);
    const token = api.write_project_file.mock.calls[0]![2];
    expect(token).toBeTruthy();
    expect(token).not.toBe(OLD_TOKEN);
    expect(useApp.getState().projectDirty).toBe(false);
    expect(useProjectLock.getState()).toMatchObject({ path: OLD.path, status: "held-by-me", needsSaveDialog: false });
  });

  it("stays unsaved when that dialog is cancelled, still saying why, and asks again next time", async () => {
    const api = folderGone(null);
    await useApp.getState().saveWorkspace();

    expect(api.write_project_file).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().projectDirty).toBe(true);
    expect(useApp.getState().currentProject).toEqual(OLD);
    expect(status()).toBe("The folder that held run.dwk is gone (/work/proj). Choose where to save.");
    // No lock is claimed on a file that is not there.
    expect(useProjectLock.getState()).toMatchObject({ path: OLD.path, status: "unlocked", record: null, needsSaveDialog: true });

    await useApp.getState().saveWorkspace();
    expect(api.save_file_dialog).toHaveBeenCalledTimes(2);
  });

  it("still writes a file that was only deleted from a folder that is there", async () => {
    const write = vi.fn(async (path: string) => ({ ok: true, path }));
    const ask = vi.fn();
    setShell({ path_status: async () => ({ state: "missing", path: OLD.path }), save_file_dialog: ask, write_project_file: write });
    holding();
    await useApp.getState().saveWorkspace();
    expect(ask).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith(OLD.path, expect.any(String), OLD_TOKEN, true);
  });
});

describe("a drive that takes long to answer", () => {
  /** `path_status` that answers when told to. */
  function slowDrive(extra: Record<string, unknown> = {}) {
    let answer!: (out: Record<string, unknown>) => void;
    let given: Record<string, unknown> | null = null;
    let asked!: () => void;
    const asking = new Promise<void>((resolve) => (asked = resolve));
    const api = {
      // The first look waits to be answered; a later one gets the same answer at once.
      path_status: vi.fn(() => (asked(), given ? Promise.resolve(given) : new Promise<Record<string, unknown>>((resolve) => (answer = resolve)))),
      save_file_dialog: vi.fn(async (_name?: string, _directory?: string) => ({ path: null as string | null })),
      write_project_file: vi.fn(async (path: string) => ({ ok: true, path })),
      ...extra,
    };
    setShell(api);
    return { api, asking, answer: (out: Record<string, unknown>) => answer((given = out)) };
  }

  it("says it is checking the drive after one second, not before", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { api, asking, answer } = slowDrive();
    holding();
    const saving = useApp.getState().saveWorkspace();
    await asking;

    vi.advanceTimersByTime(999);
    expect(status()).not.toBe(CHECKING_DRIVE);
    vi.advanceTimersByTime(1);
    expect(status()).toBe("Checking the drive…");

    // The window is not held: an edit goes through while the drive is silent.
    useApp.getState().addDataset({ id: "b", name: "b.dat", data });
    expect(useApp.getState().datasets).toHaveLength(2);

    answer({ state: "offline", path: OLD.path });
    await saving;
    expect(status()).toMatch(/run\.dwk: the drive or share holding this project is not available right now/);
    expect(api.write_project_file).not.toHaveBeenCalled();
    expect(useApp.getState().projectDirty).toBe(true);
  });

  it("does not start a second check for a second Ctrl+S, with or without an edit in between", async () => {
    const { api, asking, answer } = slowDrive();
    holding();
    const first = useApp.getState().saveWorkspace();
    await asking;
    const second = useApp.getState().saveWorkspace();
    await new Promise((resolve) => setTimeout(resolve, 20)); // the second press has joined the first
    useApp.getState().markProjectDirty();
    const third = useApp.getState().saveWorkspace();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(api.path_status).toHaveBeenCalledTimes(1);

    answer({ state: "offline", path: OLD.path });
    await Promise.all([first, second]);
    expect(api.path_status).toHaveBeenCalledTimes(1);
    await third; // the edit's own save comes after, and asks for itself
    expect(api.path_status).toHaveBeenCalledTimes(2);
    expect(api.write_project_file).not.toHaveBeenCalled();
  });

  it("does not ask again for the Save dialog that follows", async () => {
    const { api, asking, answer } = slowDrive();
    holding();
    const saving = useApp.getState().saveWorkspace();
    await asking;
    answer({ state: "missing", path: OLD.path, folder_missing: true });
    await saving;
    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(api.path_status).toHaveBeenCalledTimes(1);
  });

  it("takes the note away when the save then goes through", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { api, asking, answer } = slowDrive();
    holding();
    const saving = useApp.getState().saveWorkspace();
    await asking;
    vi.advanceTimersByTime(1500);
    expect(status()).toBe(CHECKING_DRIVE);
    vi.useRealTimers();
    answer({ state: "ok", path: OLD.path });
    await saving;
    expect(api.write_project_file).toHaveBeenCalledTimes(1);
    expect(status()).toBe(`saved workspace to ${OLD.path} — 1 dataset`);
  });

  it("Save As checks first too, says so, and does not open its dialog on the silent drive", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    useWorkingPaths.setState({ current: "/work/proj" });
    const { api, asking, answer } = slowDrive();
    holding();
    const saving = useApp.getState().saveWorkspaceToFile();
    await asking;
    expect(api.save_file_dialog).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(status()).toBe(CHECKING_DRIVE);

    answer({ state: "offline", path: OLD.path });
    await saving; // the dialog was cancelled
    expect(api.path_status).toHaveBeenCalledTimes(1);
    expect(api.save_file_dialog).toHaveBeenCalledWith("run.dwk", "");
    expect(status()).toBe(""); // not left saying "Checking the drive…"
  });

  it("Save As next to a project on a drive that answers opens in its folder", async () => {
    const dialog = vi.fn(async (_name?: string, _directory?: string) => ({ path: null }));
    setShell({ path_status: async () => ({ state: "ok", path: OLD.path }), save_file_dialog: dialog, write_project_file: vi.fn() });
    holding();
    await useApp.getState().saveWorkspaceToFile();
    expect(dialog).toHaveBeenCalledWith("run.dwk", "/work/proj");
  });
});

describe("the Save dialog call itself fails (not a cancel)", () => {
  function brokenDialog() {
    const api = {
      save_file_dialog: vi.fn(async () => {
        throw new Error("no window to parent the dialog");
      }),
      write_project_file: vi.fn(async (path: string) => ({ ok: true, path })),
    };
    setShell(api);
    return api;
  }

  it("says the dialog could not open and where the copy went, and never says saved", async () => {
    const api = brokenDialog();
    useApp.getState().markProjectDirty();
    await useApp.getState().saveWorkspaceToFile();

    expect(saveBlob).toHaveBeenCalledTimes(1);
    const [blob, file, quiet] = vi.mocked(saveBlob).mock.calls[0]!;
    expect(file).toBe("a.dwk");
    expect(quiet).toBe(true); // no "Downloaded a.dwk" ok toast beside the failure
    expect(JSON.parse(await blob.text())).toMatchObject({ format: "quantized-workspace" });
    expect(status()).toBe(
      "The Save dialog could not open, so the project is not saved. A copy was downloaded as a.dwk (normally into your Downloads folder). Try Save As again.",
    );
    expect(useApp.getState().statusDanger).toBe(status());
    expect(toasts().map((t) => t.kind)).toEqual(["danger"]);
    expect(toasts().some((t) => /^saved /.test(t.msg))).toBe(false);
    expect(api.write_project_file).not.toHaveBeenCalled();
  });

  it("leaves the project unsaved, unnamed and out of Recent", async () => {
    brokenDialog();
    useApp.getState().markProjectDirty();
    await useApp.getState().saveWorkspace(); // Ctrl+S on a workspace with no file yet

    expect(useApp.getState().projectDirty).toBe(true);
    expect(useApp.getState().currentProject).toBeNull();
    expect(useApp.getState().browserFileName).toBeNull();
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
    expect(useProjectLock.getState().path).toBeNull();
  });

  it("keeps a named project as it was when its Save As dialog fails", async () => {
    const api = brokenDialog();
    holding();
    await useApp.getState().saveWorkspaceToFile();

    expect(status()).toMatch(/^The Save dialog could not open/);
    expect(useApp.getState().currentProject).toEqual(OLD);
    expect(useApp.getState().projectDirty).toBe(true);
    expect(useProjectLock.getState()).toMatchObject({ path: OLD.path, status: "held-by-me" });
    expect(api.write_project_file).not.toHaveBeenCalled();
  });

  it("a cancel still does nothing at all", async () => {
    setShell({ save_file_dialog: async () => ({ path: null }), write_project_file: vi.fn() });
    useApp.getState().markProjectDirty();
    await useApp.getState().saveWorkspaceToFile();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(toasts()).toHaveLength(0);
    expect(status()).toBe("");
  });
});
