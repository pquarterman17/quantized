// A save that has to wait (a slow drive, a write still travelling, an old
// lock that is slow to be given back) while the person goes on working.
// Every race is forced with a held answer; nothing here waits on a clock.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setShell } from "../test/fakeShell";

import * as codecLazy from "../lib/workspaceCodecLazy";
import { createDesktopLockProvider } from "../lib/desktopLockProvider";
import { needsReplaceConfirm, replaceConfirmMessage, replaceWorkspace } from "../lib/openWorkspaceReplace";
import { CHECKING_DRIVE, statusTitle } from "../lib/statusLine";
import type { DataStruct } from "../lib/types";
import type { LoadedWorkspace } from "../lib/workspace";
import { useProjectLock } from "./projectLock";
import { useRecentProjects } from "./recentProjects";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";
import { workflowPrefsSlot } from "../lib/workflowPrefs";
import { useWorkingPaths } from "./workingPaths";

const data: DataStruct = { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} };
const A = { name: "a.dwk", path: "/proj/a.dwk" };
const B = { name: "b.dwk", path: "/proj/b.dwk" };
const X = { name: "x.dwk", path: "/local/x.dwk" };
const B_WORKSPACE = {
  datasets: [{ id: "b", name: "b.dat", data }],
  folders: [], activeId: "b", selectedIds: [], expandedFolders: [], originFigures: [],
  originFidelity: [], reports: [], figureDocs: [], editableFigures: [], migrationWarnings: [],
} as unknown as LoadedWorkspace;

/** Room for a cold lazy chunk; a pass does not wait this long. */
const PATIENCE = { timeout: 8000 };

async function settle(): Promise<void> {
  for (let i = 0; i < 40; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

/** An answer the test gives when it chooses. */
function held<T = unknown>() {
  let give!: (value: T) => void;
  const answer = new Promise<T>((resolve) => (give = resolve));
  return { answer, give };
}

type Out = Record<string, unknown>;
type Gate = { answer: Promise<unknown> };

/** A bridge with a real lock table; any step can be held. */
function bridge() {
  const locks = new Map<string, Out>();
  const calls: string[] = [];
  let seq = 0;
  const hold = {
    status: new Map<string, Gate>(),
    release: new Map<string, Gate>(),
    write: new Map<string, Gate>(),
    read: new Map<string, Gate>(),
    dialog: null as null | Gate,
  };
  const api = {
    path_status: vi.fn(async (path: string): Promise<Out> => (hold.status.get(path)?.answer as Promise<Out> | undefined) ?? { state: "ok", path }),
    save_file_dialog: vi.fn(async (_name?: string, _directory?: string): Promise<Out> => {
      calls.push("dialog");
      await hold.dialog?.answer;
      return { path: chosen.path };
    }),
    project_lock_read: vi.fn(async (path: string): Promise<Out> => {
      await hold.read.get(path)?.answer;
      return { record: locks.get(path) ?? null };
    }),
    project_lock_acquire: vi.fn(async (path: string): Promise<Out> => {
      calls.push(`acquire ${path}`);
      const there = locks.get(path);
      if (there) return { acquired: false, record: there };
      const record = { version: 1, token: `token-${++seq}`, instanceId: "this-process", hostname: "h", pid: 1, acquiredAt: Date.now(), heartbeatAt: Date.now() };
      locks.set(path, record);
      return { acquired: true, record };
    }),
    project_lock_release: vi.fn(async (path: string, token: string): Promise<Out> => {
      calls.push(`release ${path}`);
      await hold.release.get(path)?.answer;
      if (locks.get(path)?.token !== token) return { released: false };
      locks.delete(path);
      calls.push(`released ${path}`);
      return { released: true };
    }),
    write_project_file: vi.fn(async (path: string, _content: string, token?: string): Promise<Out> => {
      calls.push(`write ${path}`);
      const forced = (await hold.write.get(path)?.answer) as Out | undefined;
      if (forced) return forced;
      if (token && locks.get(path)?.token !== token) return { ok: false, error: "lock lost" };
      calls.push(`wrote ${path}`);
      return { ok: true, path };
    }),
  };
  const chosen = { path: X.path as string | null };
  setShell(api);
  return { api, locks, calls, hold, chosen };
}

const state = () => useApp.getState();
const open = (project: typeof B) => expect(replaceWorkspace(useApp.getState, B_WORKSPACE, project)).toBe(true);

/** `project` is open, saved here, locked and edited. */
async function holding(project = A): Promise<void> {
  await useProjectLock.getState().openProject(project.path);
  state().setCurrentProject(project);
  state().markProjectDirty();
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useWorkingPaths.setState({ paths: [], current: "" });
  useRecentProjects.setState({ recentProjects: [] });
  useToasts.setState({ toasts: [] });
  useProjectLock.setState({ status: "unlocked", record: null, path: null, openedAsCopy: false, needsSaveDialog: false, unverifiableHeartbeats: 0, provider: createDesktopLockProvider() });
  useApp.setState({ datasets: [{ id: "a", name: "a.dat", data }], activeId: "a", plotWindows: [], focusedWindowId: null, currentProject: null, projectDirty: false, status: "" });
});

afterEach(() => setShell(null));

describe("another project is opened while a Save As is still waiting", () => {
  const CANCELLED_MSG = "save cancelled — the project was replaced or cleared before a.dwk was written";

  it("during the drive check: no dialog opens", async () => {
    const shell = bridge();
    await holding();
    const drive = held<Out>();
    shell.hold.status.set(A.path, drive);
    const saving = state().saveWorkspaceToFile();
    await vi.waitFor(() => expect(shell.api.path_status).toHaveBeenCalled(), PATIENCE);
    open(B);
    drive.give({ state: "ok", path: A.path });
    await saving;
    expect(shell.api.save_file_dialog).not.toHaveBeenCalled();
    expect(shell.api.write_project_file).not.toHaveBeenCalled();
    expect(state().status).toBe(CANCELLED_MSG);
    expect(state().currentProject).toEqual(B);
  });

  it("while the dialog is up: nothing is written", async () => {
    const shell = bridge();
    await holding();
    const dialog = held();
    shell.hold.dialog = dialog;
    const saving = state().saveWorkspaceToFile();
    await vi.waitFor(() => expect(shell.calls).toContain("dialog"), PATIENCE);
    open(B);
    dialog.give(undefined);
    await saving;
    expect(shell.api.write_project_file).not.toHaveBeenCalled();
    expect(shell.api.project_lock_read).not.toHaveBeenCalledWith(X.path); // not even its lock is looked at
    expect(state().status).toBe(CANCELLED_MSG);
  });

  it("while the chosen file is being locked: nothing is written, and that lock is given back", async () => {
    const shell = bridge();
    await holding();
    const read = held<unknown>();
    shell.hold.read.set(X.path, read);
    const saving = state().saveWorkspaceToFile();
    await vi.waitFor(() => expect(shell.api.project_lock_read).toHaveBeenCalledWith(X.path), PATIENCE);
    open(B);
    read.give(undefined);
    await saving;
    await settle();
    expect(shell.api.write_project_file).not.toHaveBeenCalled();
    expect(shell.locks.has(X.path)).toBe(false);
    expect(state().status).toBe(CANCELLED_MSG);
  });

  it("while Ctrl+S is asking whether the file may be written: no Save dialog for the new project", async () => {
    const shell = bridge();
    await holding();
    const read = held<unknown>();
    shell.hold.read.set(A.path, read);
    shell.api.project_lock_read.mockImplementationOnce(async () => {
      await read.answer;
      return { record: null, writable: false };
    });
    const saving = state().saveWorkspace();
    await vi.waitFor(() => expect(shell.api.project_lock_read).toHaveBeenCalledTimes(2), PATIENCE);
    open(B);
    read.give(undefined);
    await saving;
    expect(shell.api.save_file_dialog).not.toHaveBeenCalled();
    expect(state().status).toBe(CANCELLED_MSG);
  });
});

describe("giving an old lock back does not hold up 'saved'", () => {
  it("Save As is confirmed while the old lock's release has not answered", async () => {
    const shell = bridge();
    await holding();
    const release = held();
    shell.hold.release.set(A.path, release);
    await state().saveWorkspaceToFile();
    expect(state().status).toBe(`saved project to ${X.path} — 1 dataset`);
    expect(state().currentProject).toEqual(X);
    expect(state().projectDirty).toBe(false);
    expect(useProjectLock.getState()).toMatchObject({ path: X.path, status: "held-by-me" });
    release.give(undefined);
    await vi.waitFor(() => expect(shell.locks.has(A.path)).toBe(false), PATIENCE);
  });

  it("Save As straight back onto the old file waits for that release, and then holds the lock", async () => {
    const shell = bridge();
    await holding();
    const release = held();
    shell.hold.release.set(A.path, release);
    await state().saveWorkspaceToFile();
    shell.chosen.path = A.path;
    const back = state().saveWorkspaceToFile();
    await settle();
    expect(shell.calls.filter((c) => c === `write ${A.path}`)).toEqual([]);
    release.give(undefined);
    await back;
    expect(state().currentProject).toEqual(A);
    expect(state().status).toBe(`saved project to ${A.path} — 1 dataset`);
    await settle();
    expect(shell.locks.has(A.path)).toBe(true);
    expect(useProjectLock.getState()).toMatchObject({ path: A.path, status: "held-by-me" });
  });

  it("Save As is confirmed while a Ctrl+S of the old file is still running", async () => {
    const shell = bridge();
    await holding();
    const write = held<unknown>();
    shell.hold.write.set(A.path, write);
    const first = state().saveWorkspace();
    await vi.waitFor(() => expect(shell.calls).toContain(`write ${A.path}`), PATIENCE);
    await state().saveWorkspaceToFile();
    expect(state().status).toBe(`saved project to ${X.path} — 1 dataset`);
    expect(state().currentProject).toEqual(X);
    expect(shell.locks.has(A.path)).toBe(true); // the running write still needs it
    // Ctrl+S on the new file does not queue behind the old one.
    state().markProjectDirty();
    await state().saveWorkspace();
    expect(shell.calls.filter((c) => c === `wrote ${X.path}`)).toHaveLength(2);
    write.give(undefined);
    await first;
    await vi.waitFor(() => expect(shell.locks.has(A.path)).toBe(false), PATIENCE);
    expect(shell.calls).toContain(`wrote ${A.path}`);
    expect(state().currentProject).toEqual(X);
    expect(useProjectLock.getState()).toMatchObject({ path: X.path, status: "held-by-me" });
  });

  it("an old file's write that fails afterwards neither opens a dialog nor touches the new lock", async () => {
    const shell = bridge();
    await holding();
    const write = held<Out>();
    shell.hold.write.set(A.path, write);
    const first = state().saveWorkspace();
    await vi.waitFor(() => expect(shell.calls).toContain(`write ${A.path}`), PATIENCE);
    await state().saveWorkspaceToFile();
    write.give({ ok: false, error: "lock lost" });
    await first;
    expect(useProjectLock.getState()).toMatchObject({ path: X.path, status: "held-by-me", needsSaveDialog: false });
    expect(shell.api.save_file_dialog).toHaveBeenCalledTimes(1);
  });
});

describe("one save looks at the drive once", () => {
  it("a Save As pressed while Ctrl+S is still checking uses the same answer", async () => {
    const shell = bridge();
    await holding();
    const drive = held<Out>();
    shell.hold.status.set(A.path, drive);
    const quick = state().saveWorkspace();
    await vi.waitFor(() => expect(shell.api.path_status).toHaveBeenCalled(), PATIENCE);
    const saveAs = state().saveWorkspaceToFile();
    await settle();
    drive.give({ state: "ok", path: A.path });
    await Promise.all([quick, saveAs]);
    expect(shell.api.path_status).toHaveBeenCalledTimes(1);
  });
});

describe("a project whose lock is not taken yet", () => {
  it("is not said to be open in another instance", async () => {
    const shell = bridge();
    await holding();
    const write = held<unknown>();
    shell.hold.write.set(A.path, write);
    const first = state().saveWorkspace();
    await vi.waitFor(() => expect(shell.calls).toContain(`write ${A.path}`), PATIENCE);
    open(B);
    state().markProjectDirty();
    await state().saveWorkspace();
    expect(state().status).toBe("read-only for a moment — this project is still being opened for editing; save again shortly");
    expect(state().projectDirty).toBe(true);
    write.give(undefined);
    await first;
    await vi.waitFor(() => expect(useProjectLock.getState()).toMatchObject({ path: B.path, status: "held-by-me" }), PATIENCE);
    await state().saveWorkspace();
    expect(shell.calls).toContain(`wrote ${B.path}`);
  });
});

describe("Save As after the project's folder was deleted", () => {
  it("writes into the re-made folder with a new lock", async () => {
    const shell = bridge();
    await holding();
    shell.api.path_status.mockResolvedValue({ state: "missing", path: A.path, folder_missing: true });
    shell.locks.delete(A.path); // the lock file went with the folder
    shell.chosen.path = A.path;
    await state().saveWorkspaceToFile();
    expect(state().status).toBe(`saved project to ${A.path} — 1 dataset`);
    expect(state().projectDirty).toBe(false);
    expect(useProjectLock.getState()).toMatchObject({ path: A.path, status: "held-by-me" });
  });
});

// -- round four ---------------------------------------------------------------

const status = () => state().status;
const shows = (text: string) => vi.waitFor(() => expect(status()).toBe(text), PATIENCE);

describe("the drive note stays while any step of the command waits for the drive", () => {
  it("Ctrl+S: from the path check on into the lock's read, with no gap", async () => {
    const shell = bridge();
    await holding(A);
    const drive = held();
    const read = held();
    shell.hold.status.set(A.path, drive);
    shell.hold.read.set(A.path, read);
    const saving = state().saveWorkspace();
    await shows(CHECKING_DRIVE);
    const said: string[] = [];
    const stop = useApp.subscribe((s) => void said.push(s.status));
    drive.give({ state: "ok", path: A.path });
    await vi.waitFor(() => expect(shell.api.project_lock_read).toHaveBeenCalled(), PATIENCE);
    await settle();
    expect(status()).toBe(CHECKING_DRIVE);
    expect(said.filter((s) => s !== CHECKING_DRIVE)).toEqual([]);
    stop();
    read.give(null);
    await saving;
    expect(status()).toBe(`saved project to ${A.path} — 1 dataset`);
  });

  it("taking the lock after an open says it too", async () => {
    const shell = bridge();
    const read = held();
    shell.hold.read.set(B.path, read);
    open(B);
    await shows(CHECKING_DRIVE);
    read.give(null);
    await vi.waitFor(() => expect(useProjectLock.getState().status).toBe("held-by-me"), PATIENCE);
    expect(status()).not.toBe(CHECKING_DRIVE);
  });
});

describe("a second Ctrl+S is still waiting when the project is replaced", () => {
  async function twoSaves() {
    const shell = bridge();
    await holding(A);
    const first = held();
    shell.hold.write.set(A.path, first);
    const saving = state().saveWorkspace();
    await vi.waitFor(() => expect(shell.api.write_project_file).toHaveBeenCalled(), PATIENCE);
    state().addDataset({ id: "later", name: "later.dat", data });
    state().markProjectDirty();
    const again = state().saveWorkspace();
    return { shell, land: () => first.give(undefined), done: Promise.all([saving, again]) };
  }

  it("the question names it, whatever the preference says", async () => {
    const { land, done } = await twoSaves();
    workflowPrefsSlot.save({ ...workflowPrefsSlot.load(), confirmReplaceWorkspace: false });
    expect(needsReplaceConfirm(useApp.getState)).toBe(true);
    expect(replaceConfirmMessage(2)).toContain("A second save of a.dwk is still waiting");
    land();
    await done;
    expect(needsReplaceConfirm(useApp.getState)).toBe(false);
    expect(replaceConfirmMessage(2)).not.toContain("second save");
  });

  it("replaced anyway: says the earlier save landed and the later changes did not", async () => {
    const { shell, land, done } = await twoSaves();
    open(B);
    land();
    await done;
    expect(shell.api.write_project_file).toHaveBeenCalledTimes(1);
    expect(status()).toBe(
      "the earlier save of a.dwk finished, but the changes made after it were not saved: the project was replaced or cleared first",
    );
    expect(statusTitle(status())).toContain(A.path);
    expect(useToasts.getState().toasts.some((t) => t.msg === status() && t.kind === "danger")).toBe(true);
  });
});

describe("the other window has closed, and its save changed the file meanwhile", () => {
  it("says so and asks where to save; the read-only line is gone", async () => {
    const shell = bridge();
    const other = { version: 1, token: "t", instanceId: "other", hostname: "h", pid: 2, acquiredAt: Date.now(), heartbeatAt: Date.now() };
    shell.locks.set(A.path, other);
    await useProjectLock.getState().openProject(A.path);
    state().setCurrentProject(A);
    state().markProjectDirty();
    state().setStatus("read-only — another instance has this project open for editing");
    shell.locks.delete(A.path);
    shell.api.project_lock_read.mockImplementation(async (path: string) =>
      path === A.path ? { record: shell.locks.get(path) ?? null, writable: false, reason: "changed on disk" } : { record: null },
    );
    const said: string[] = [];
    const stop = useApp.subscribe((s) => void said.push(s.status));
    await state().saveWorkspace();
    stop();
    expect(shell.api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(said.some((s) => /a\.dwk was changed by another window or program/.test(s))).toBe(true);
    expect(status()).not.toContain("another instance");
    expect(shell.calls).not.toContain(`write ${A.path}`);
  });
});

describe("Save As waiting on the chosen file's lock", () => {
  it("says it is checking the drive", async () => {
    const shell = bridge();
    const read = held();
    shell.hold.read.set(X.path, read);
    const saving = state().saveWorkspaceToFile();
    await shows(CHECKING_DRIVE);
    read.give(null);
    await saving;
    expect(status()).toBe(`saved project to ${X.path} — 1 dataset`);
  });
});

/** The next call of `mock` answers with `answer`; `asked` resolves once it has been made. */
function holdNext<T>(mock: { mockImplementationOnce: (f: () => Promise<T>) => unknown }, answer: Promise<T>) {
  const asked = held<void>();
  mock.mockImplementationOnce(() => {
    asked.give();
    return answer;
  });
  return asked.answer;
}

describe("a second Ctrl+S with nothing new, and the project replaced", () => {
  it("does not say that changes were lost", async () => {
    const shell = bridge();
    await holding();
    await state().saveWorkspace();
    const drive = held<Out>();
    const asked = holdNext(shell.api.path_status, drive.answer);
    const again = state().saveWorkspace();
    await asked;
    open(B);
    drive.give({ state: "ok", path: A.path });
    await again;
    expect(status()).toBe("the earlier save of a.dwk finished; this save was cancelled: the project was replaced or cleared first");
  });
});

describe("Save As while a slow Ctrl+S is still preparing", () => {
  const SAVED = `saved project to ${X.path} — 1 dataset`;
  const quiet = () => expect(useToasts.getState().toasts.filter((t) => t.kind === "danger")).toEqual([]);

  it("while it asks about the old file: no false cancel message", async () => {
    const shell = bridge();
    await holding();
    const read = held<Out>();
    const asked = holdNext(shell.api.project_lock_read, read.answer);
    const quick = state().saveWorkspace();
    await asked;
    await state().saveWorkspaceToFile();
    read.give({ record: shell.locks.get(A.path) ?? null });
    await quick;
    expect(status()).toBe(SAVED);
    quiet();
  });

  it("while it serializes: the old file is not written and the new one is not marked clean", async () => {
    const shell = bridge();
    await holding();
    const codec = await codecLazy.workspaceCodecOrReport("save", () => undefined);
    const slow = held<typeof codec>();
    const spy = vi.spyOn(codecLazy, "workspaceCodecOrReport");
    const asked = holdNext(spy, slow.answer);
    const quick = state().saveWorkspace();
    await asked;
    await state().saveWorkspaceToFile();
    state().markProjectDirty();
    slow.give(codec);
    await quick;
    spy.mockRestore();
    expect(shell.calls).not.toContain(`write ${A.path}`);
    expect(state().projectDirty).toBe(true);
    expect(status()).toBe(SAVED);
    quiet();
  });
});

describe("a lock file that cannot be read", () => {
  it("is named at the open, without another instance, and Ctrl+S does not repeat it", async () => {
    const shell = bridge();
    const unread = { record: null, unverifiable: true, error: "corrupt lock file" };
    shell.api.project_lock_read.mockResolvedValue(unread);
    shell.api.project_lock_acquire.mockResolvedValue({ acquired: false, ...unread });
    shell.chosen.path = null; // the Save dialog is backed out of
    open(B);
    const msgs = () => useToasts.getState().toasts.map((t) => t.msg);
    const about = () => msgs().filter((m) => /lock file|another instance/.test(m));
    await vi.waitFor(() => expect(about()).toHaveLength(1), PATIENCE);
    expect(about()[0]).toContain("could not read the lock file b.dwk.lock");
    expect(about()[0]).toContain("delete that file");
    useToasts.setState({ toasts: [] });
    state().markProjectDirty();
    await state().saveWorkspace();
    await state().saveWorkspace();
    await settle();
    expect(shell.api.save_file_dialog).toHaveBeenCalledTimes(2);
    expect(about()).toEqual([]);
  });
});
