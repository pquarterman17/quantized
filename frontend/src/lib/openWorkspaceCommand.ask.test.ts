// Open… asks about unsaved work AFTER the pick, and only for a project (owner decision "Ask after
// picking", 2026-12-26): a data file is added to the open project and replaces nothing.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildFileCommands } from "../commands/fileCommands";
import { setShell } from "../test/fakeShell";
import { useApp } from "../store/useApp";
import "../store/moreActionsReady";
import { memoryBackend } from "./autosaveBackend";
import { setAutosaveBackend } from "./autosave";
import { openFilePicker } from "./openFilePicker";
import { WORKSPACE_FORMAT } from "./workspace";
import { workflowPrefsSlot } from "./workflowPrefs";

vi.mock("./openFilePicker", async (orig) => ({ ...(await orig<object>()), openFilePicker: vi.fn() }));

const ds = (id: string) => ({ id, name: `${id}.dat`, data: { time: [1], values: [[1]], labels: ["y"], units: [""], metadata: {} } });
const WS = JSON.stringify({ format: WORKSPACE_FORMAT, version: 4, datasets: [ds("new")], folders: [] });
const A = { name: "a.dwk", path: "/p/a.dwk" };
const save = vi.fn(async () => {});
/** What was handed to the ordinary import: state to wait on. */
let imported: string[] = [];

const run = (id = "open-workspace") => buildFileCommands(useApp.getState).find((c) => c.id === id)!.run();
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => void fireEvent.click(button));
};
const question = () => screen.queryByRole("alertdialog");
const settle = () => act(async () => void (await vi.dynamicImportSettled()));
const ids = () => useApp.getState().datasets.map((d) => d.id);
const opened = () => waitFor(() => expect(ids()).toEqual(["new"]), { timeout: 8000 });
const saves = () => save.mockImplementation(async () => useApp.getState().markProjectClean());

function file(name: string) {
  const text = vi.fn(async () => WS);
  return { file: { name, size: WS.length, text } as unknown as File, text };
}
/** What the person picks in the last browser picker ([] = cancelled). */
const choose = (...files: File[]) => act(async () => void vi.mocked(openFilePicker).mock.calls.at(-1)![0](files));

function edited(): void {
  useApp.setState({ datasets: [ds("old")], activeId: "old", currentProject: A });
  useApp.getState().markProjectDirty();
}

beforeEach(() => {
  localStorage.clear();
  setAutosaveBackend(memoryBackend());
  useApp.setState(useApp.getInitialState(), true);
  vi.mocked(openFilePicker).mockReset();
  save.mockReset().mockResolvedValue(undefined);
  imported = [];
  const take = (names: string[]) => (imported.push(...names), Promise.resolve<string[]>([]));
  useApp.setState({
    saveWorkspace: save,
    importFiles: (files) => take(files.map((f) => f.name)),
    importPaths: (paths) => take(paths),
  });
});
afterEach(() => {
  setShell(null);
  cleanup();
  document.body.innerHTML = "";
});

describe("browser picker", () => {
  it.each(["open-workspace", "open-workspace-safe"])("%s: the picker comes first, with no question; cancelling it does nothing", async (id) => {
    edited();
    run(id);
    expect(openFilePicker).toHaveBeenCalledTimes(1);
    await choose();
    await settle();
    expect(question()).toBeNull();
    expect(ids()).toEqual(["old"]);
  });

  it("data files are imported with no question", async () => {
    edited();
    run();
    await choose(file("x.csv").file, file("y.dat").file);
    await waitFor(() => expect(imported).toEqual(["x.csv", "y.dat"]));
    await settle();
    expect(question()).toBeNull();
    expect(ids()).toEqual(["old"]);
  });

  it.each(["p.dwk", "p.json", "no-extension"])("%s asks; Cancel reads nothing and changes nothing", async (name) => {
    edited();
    const picked = file(name);
    run();
    await choose(picked.file);
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Save changes to a.dwk?");
    await press("Cancel");
    await settle();
    expect(picked.text).not.toHaveBeenCalled();
    expect(ids()).toEqual(["old"]);
    expect(useApp.getState().currentProject).toEqual(A);
    expect(useApp.getState().projectDirty).toBe(true);
  });

  it.each(["open-workspace", "open-workspace-safe"])("%s: Don't save opens it, asking once", async (id) => {
    edited();
    run(id);
    await choose(file("p.dwk").file);
    await press("Don't save");
    await opened();
    expect(save).not.toHaveBeenCalled();
    expect(question()).toBeNull();
  });

  it("Save saves first, then opens", async () => {
    edited();
    const picked = file("p.dwk");
    save.mockImplementation(async () => {
      expect(picked.text).not.toHaveBeenCalled();
      expect(ids()).toEqual(["old"]);
      useApp.getState().markProjectClean();
    });
    run();
    await choose(picked.file);
    await press("Save");
    await opened();
    expect(save).toHaveBeenCalledTimes(1);
    expect(question()).toBeNull();
  });

  it("a Save that did not happen opens nothing", async () => {
    edited();
    const picked = file("p.dwk");
    run();
    await choose(picked.file);
    await press("Save");
    await settle();
    expect(picked.text).not.toHaveBeenCalled();
    expect(ids()).toEqual(["old"]);
  });

  it("a mix of a project and data files asks once, then opens the project only", async () => {
    edited();
    run();
    await choose(file("x.csv").file, file("p.dwk").file);
    await press("Don't save");
    await opened();
    expect(question()).toBeNull();
    expect(imported).toEqual([]);
  });

  it("an answer counts for its own pick only", async () => {
    edited();
    saves();
    run();
    await choose(file("p.dwk").file);
    await press("Don't save");
    await opened();
    useApp.getState().markProjectDirty();
    run();
    await choose(file("p.dwk").file);
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    await press("Cancel");
  });

  it("the preference turns the question off", async () => {
    workflowPrefsSlot.save({ ...workflowPrefsSlot.load(), confirmReplaceWorkspace: false });
    edited();
    run();
    await choose(file("p.dwk").file);
    await opened();
    expect(question()).toBeNull();
  });
});

describe("desktop dialog", () => {
  const B = "/p/b.dwk";
  function shell(picked: object) {
    const api = {
      path_status: vi.fn(async () => ({ state: "ok" })),
      open_project_file: vi.fn(async () => picked),
      open_picked_project: vi.fn(async (path: string) => ({ path, content: WS })),
      project_lock_release: vi.fn(async () => ({ released: false })),
    };
    setShell(api);
    return api;
  }
  const project = () => shell({ path: null, project_path: B });

  it("the dialog comes first; cancelling it asks nothing", async () => {
    const api = shell({ path: null });
    edited();
    run();
    await settle();
    await waitFor(() => expect(api.open_project_file.mock.calls).toHaveLength(1), { timeout: 8000 });
    await settle();
    expect(question()).toBeNull();
    expect(openFilePicker).not.toHaveBeenCalled();
    expect(ids()).toEqual(["old"]);
  });

  it("a data file is imported with no question", async () => {
    shell({ path: null, data_path: "/p/x.csv" });
    edited();
    run();
    await waitFor(() => expect(imported).toEqual(["/p/x.csv"]), { timeout: 8000 });
    expect(question()).toBeNull();
  });

  it("a project asks before it is read; Cancel never reads it", async () => {
    const api = project();
    edited();
    run();
    expect(await screen.findByRole("alertdialog", {}, { timeout: 8000 })).toHaveTextContent("Save changes to a.dwk?");
    expect(api.open_picked_project).not.toHaveBeenCalled();
    await press("Cancel");
    await settle();
    expect(api.open_picked_project).not.toHaveBeenCalled();
    expect(ids()).toEqual(["old"]);
  });

  it("Don't save reads and opens it, asking once", async () => {
    const api = project();
    edited();
    run();
    await press("Don't save");
    await opened();
    expect(api.open_picked_project).toHaveBeenCalledTimes(1);
    expect(useApp.getState().currentProject?.path).toBe(B);
    expect(question()).toBeNull();
  });

  it("Save writes before the picked project is read", async () => {
    const api = project();
    edited();
    save.mockImplementation(async () => {
      expect(api.open_picked_project).not.toHaveBeenCalled();
      useApp.getState().markProjectClean();
    });
    run();
    await press("Save");
    await opened();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("a project that cannot be read after the answer says so and keeps this one", async () => {
    const api = project();
    api.open_picked_project.mockResolvedValue({ path: B } as never);
    edited();
    run();
    await press("Don't save");
    await waitFor(() => expect(useApp.getState().status).toBe("open failed: b.dwk could not be read"), { timeout: 8000 });
    expect(ids()).toEqual(["old"]);
  });
});
