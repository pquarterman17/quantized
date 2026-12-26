// The desktop Open and Import dialogs: no start folder on a drive that does not
// answer (the dialog call would wait on it with nothing shown), and a word
// before falling back to the basic file picker when the Open dialog fails.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setShell } from "../test/fakeShell";

import { useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";
import { useWorkingPaths } from "../store/workingPaths";
import { chooseImportSources } from "./importEntry";
import { openNativeWorkspace } from "./openWorkspaceNative";
import { CHECKING_DRIVE } from "./slowStatus";

vi.mock("./openFilePicker", () => ({ IMPORT_ACCEPT: ".dat", openFilePicker: vi.fn() }));

const FOLDER = "/net/proj";
const open = (viaPicker: () => void = vi.fn()) =>
  openNativeWorkspace(useApp.getState, "open", "Opening workspace…", vi.fn(), viaPicker);

beforeEach(() => {
  localStorage.clear();
  useToasts.setState({ toasts: [] });
  useWorkingPaths.setState({ paths: [], current: FOLDER });
  useApp.setState({ status: "" });
});
afterEach(() => {
  vi.useRealTimers();
  setShell(null);
});

describe("the working folder is on a share that does not answer", () => {
  function deadShare() {
    let answer!: () => void;
    const api = {
      path_status: vi.fn(() => new Promise((resolve) => (answer = () => resolve({ state: "offline", path: FOLDER })))),
      open_project_file: vi.fn(async (_directory?: string) => ({ path: null })),
      pick_files: vi.fn(async (_directory?: string) => ({ paths: [] })),
    };
    setShell(api);
    return { api, answer: () => answer() };
  }

  it("File > Open says it is checking, then opens its dialog with no start folder", async () => {
    const { api, answer } = deadShare();
    const opening = open();
    await vi.waitFor(() => expect(useApp.getState().status).toBe(CHECKING_DRIVE), { timeout: 8000 });
    expect(api.open_project_file).not.toHaveBeenCalled();
    answer();
    await opening;
    expect(api.open_project_file).toHaveBeenCalledWith("", undefined, true);
  });

  it("Import does the same", async () => {
    const { api, answer } = deadShare();
    const picking = chooseImportSources(vi.fn());
    await vi.waitFor(() => expect(useApp.getState().status).toBe(CHECKING_DRIVE), { timeout: 8000 });
    expect(api.pick_files).not.toHaveBeenCalled();
    answer();
    await picking;
    expect(api.pick_files).toHaveBeenCalledWith("", true);
  });
});

describe("the Open dialog fails", () => {
  const said = () => [useApp.getState().status, ...useToasts.getState().toasts.map((t) => t.msg)];

  it("says so before the basic file picker", async () => {
    setShell({ open_project_file: async () => Promise.reject(new Error("boom")) });
    const viaPicker = vi.fn(() => expect(said()).toContain("The Open dialog could not open. Choose the file with the basic file picker instead."));
    await open(viaPicker);
    expect(viaPicker).toHaveBeenCalledTimes(1);
    expect(useToasts.getState().toasts).toHaveLength(1);
  });

  const PICKED = "/net/proj/run.dwk";
  const retry = "Choose the file with the basic file picker instead.";
  it.each([
    ["the bridge's reason", { path: PICKED, error: "denied" }, `run.dwk could not be read (denied). ${retry}`],
    ["no reason", { path: PICKED }, `run.dwk could not be read. ${retry}`],
  ])("names a picked project that could not be read, with %s, and offers the basic picker", async (_name, reply, said) => {
    setShell({
      path_status: async () => ({ state: "ok" }),
      open_project_file: async () => ({ path: null, project_path: PICKED }),
      open_picked_project: async () => reply,
      forget_picked_project: async () => ({ ok: true }),
    });
    const viaPicker = vi.fn();
    await open(viaPicker);
    await vi.waitFor(() => expect(useApp.getState().status).toBe(said), { timeout: 8000 });
    expect(viaPicker).toHaveBeenCalledTimes(1);
  });

  it("gives the reason for an appended file that could not be read", async () => {
    setShell({ path_status: async () => ({ state: "ok" }), open_project_file: async () => ({ path: PICKED, error: "denied" }) });
    const viaPicker = vi.fn();
    await openNativeWorkspace(useApp.getState, "append", "Appending workspace…", vi.fn(), viaPicker);
    expect(useApp.getState().status).toBe(`run.dwk could not be read (denied). ${retry}`);
    expect(viaPicker).toHaveBeenCalledTimes(1);
  });

  it("says nothing when the person cancels", async () => {
    setShell({ path_status: async () => ({ state: "ok" }), open_project_file: async () => ({ path: null }) });
    const viaPicker = vi.fn();
    await open(viaPicker);
    expect(viaPicker).not.toHaveBeenCalled();
    expect(useToasts.getState().toasts).toHaveLength(0);
  });
});

describe("a declined pick", () => {
  it("is not dropped when a newer Open replaced it: the bridge holds the newer pick", async () => {
    let drops = 0;
    setShell({
      path_status: async () => ({ state: "ok" }),
      open_project_file: async () => ({ path: null, project_path: "/net/proj/run.dwk" }),
      forget_picked_project: async () => ({ ok: true, n: ++drops }),
    });
    const declines: (() => void)[] = [];
    const hold = (_open: unknown, declined?: () => void) => void declines.push(declined!);
    const pick = () => openNativeWorkspace(useApp.getState, "open", "Opening workspace…", vi.fn(), vi.fn(), hold);
    await pick();
    await pick();
    declines[0]!(); // the older question, answered "Cancel" by the newer one
    declines[1]!();
    await vi.waitFor(() => expect(drops).toBeGreaterThan(0), { timeout: 8000 });
    await vi.dynamicImportSettled();
    expect(drops).toBe(1);
  });
});

describe("appending a workspace", () => {
  it("reads the file as data, so the bridge grants no write to it", async () => {
    const open_project_file = vi.fn(async (_directory?: string, _append?: boolean) => ({ path: null }));
    setShell({ path_status: async () => ({ state: "ok" }), open_project_file });
    await openNativeWorkspace(useApp.getState, "append", "Appending workspace…", vi.fn(), vi.fn());
    expect(open_project_file).toHaveBeenCalledWith(FOLDER, true, undefined);
  });
});
