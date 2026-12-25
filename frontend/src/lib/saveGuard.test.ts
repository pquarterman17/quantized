// The Save / Don't save / Cancel question: what counts as unsaved, that it
// comes before the file picker on every path, and that a stale answer is asked
// again at the commit.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildFileCommands } from "../commands/fileCommands";
import { memoryBackend } from "./autosaveBackend";
import { setAutosaveBackend } from "./autosave";
import { closeProject } from "./closeProject";
import { openDroppedWorkspace } from "./dropWorkspace";
import { openFilePicker } from "./openFilePicker";
import { askToLoseWork, hasUnsavedWork, mayReplace } from "./saveGuard";
import { workflowPrefsSlot } from "./workflowPrefs";
import { isProjectEdit } from "../store/autosaveTrigger";
import { maybeUnsaved } from "../store/project";
import { useConfirm } from "../store/confirmDialog";
import { saveOnce, waitingSave } from "../store/saveOnce";
import { useApp } from "../store/useApp";
import { setShell } from "../test/fakeShell";
import "../store/moreActionsReady";

vi.mock("./openFilePicker", async (orig) => ({ ...(await orig<object>()), openFilePicker: vi.fn() }));

const dataset = {
  id: "d1",
  name: "run",
  data: { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} },
};
const save = vi.fn(async () => {});
const run = (id: string) => buildFileCommands(useApp.getState).find((c) => c.id === id)!.run();
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => void fireEvent.click(button));
};
const question = () => screen.queryByRole("alertdialog");
const settle = () => act(async () => void (await vi.dynamicImportSettled()));

/** A project with a file name and one unsaved edit. */
function edited(): void {
  useApp.setState({ datasets: [dataset], activeId: "d1", currentProject: { name: "a.dwk", path: "/p/a.dwk" } });
  useApp.getState().markProjectDirty();
}

beforeEach(() => {
  localStorage.clear();
  setAutosaveBackend(memoryBackend());
  useApp.setState(useApp.getInitialState(), true);
  vi.mocked(openFilePicker).mockReset();
  save.mockReset();
  useApp.setState({ saveWorkspace: save });
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("what counts as unsaved", () => {
  it("a named project only after an edit; an unnamed one as soon as it holds anything", () => {
    expect(hasUnsavedWork()).toBe(false);
    useApp.setState({ datasets: [dataset] });
    expect(hasUnsavedWork()).toBe(true); // in no file, edited or not
    useApp.setState({ browserFileName: "a.dwk" });
    expect(hasUnsavedWork()).toBe(false);
    useApp.getState().markProjectDirty();
    expect(hasUnsavedWork()).toBe(true);
    expect(maybeUnsaved(useApp.getState())).toBe(true);
  });

  it("selecting rows and opening folders is not an edit; data and views are", () => {
    const prev = useApp.getState();
    const after = (patch: object) => ({ ...prev, ...patch });
    for (const nav of [{ selectedIds: ["d1"] }, { expandedFolders: ["f"] }, { expandedWorkbookIds: ["w"] }])
      expect(isProjectEdit(after(nav), prev)).toBe(false);
    expect(isProjectEdit(after({ datasets: [dataset] }), prev)).toBe(true);
    expect(isProjectEdit(after({ xLim: [0, 1] }), prev)).toBe(true);
    expect(isProjectEdit(after({ selectedIds: ["d1"], projectNotes: [] }), prev)).toBe(true);
  });
});

describe("the question", () => {
  it.each(["open-workspace", "open-workspace-safe"])("%s asks before the picker; Cancel opens none", async (id) => {
    edited();
    run(id);
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Save changes to a.dwk?");
    expect(openFilePicker).not.toHaveBeenCalled();
    await press("Cancel");
    await settle();
    expect(openFilePicker).not.toHaveBeenCalled();
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("Don't save goes on to the picker without saving", async () => {
    edited();
    run("open-workspace");
    await press("Don't save");
    await waitFor(() => expect(vi.mocked(openFilePicker).mock.calls.length).toBe(1));
    expect(save).not.toHaveBeenCalled();
  });

  it("Save goes on only when the save happened", async () => {
    edited();
    const first = askToLoseWork();
    await press("Save");
    expect(await first).toBeNull(); // the save left it dirty (failed or cancelled)
    save.mockImplementationOnce(async () => useApp.getState().markProjectClean());
    const second = askToLoseWork();
    await press("Save");
    expect(await second).not.toBeNull();
  });

  it("a clean project opens the picker in the click itself, with no question", () => {
    edited();
    useApp.getState().markProjectClean();
    run("open-workspace");
    expect(openFilePicker).toHaveBeenCalledTimes(1);
    expect(question()).toBeNull();
  });

  it("appending asks nothing", () => {
    edited();
    run("append-workspace");
    expect(openFilePicker).toHaveBeenCalledTimes(1);
  });

  it("asks again at the commit when the project changed after the answer", async () => {
    edited();
    const first = askToLoseWork();
    await press("Don't save");
    const accepted = (await first)!;
    expect(await mayReplace({}, accepted)).toBe(true); // unchanged: no second question
    useApp.getState().markProjectDirty();
    const commit = mayReplace({}, accepted);
    await press("Cancel");
    expect(await commit).toBe(false);
  });

  it("the preference turns it off for opens, never for Close project", async () => {
    workflowPrefsSlot.save({ ...workflowPrefsSlot.load(), confirmReplaceWorkspace: false });
    edited();
    expect(await askToLoseWork({ opening: true })).not.toBeNull();
    expect(question()).toBeNull();
    const closing = closeProject("close project");
    await press("Cancel");
    expect(await closing).toBe(false);
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("a dropped project asks first", async () => {
    edited();
    openDroppedWorkspace([new File(["{}"], "b.dwk")]);
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    await press("Cancel");
    expect(useApp.getState().datasets).toHaveLength(1);
  });
});

describe("review fixes", () => {
  afterEach(() => {
    setShell(null);
    Reflect.deleteProperty(navigator, "userActivation");
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const activation = (isActive: boolean) => Object.defineProperty(navigator, "userActivation", { value: { isActive }, configurable: true });
  const saves = () => save.mockImplementationOnce(async () => useApp.getState().markProjectClean());

  it("a Save still waiting for an earlier one asks whatever the preference says", async () => {
    workflowPrefsSlot.save({ ...workflowPrefsSlot.load(), confirmReplaceWorkspace: false });
    edited();
    const doc = useApp.getState().docEpoch;
    let release = () => {};
    const revision = () => useApp.getState().dirtyRevision;
    const first = saveOnce("doc", revision, () => new Promise<void>((done) => (release = done)), { docEpoch: doc, name: "a.dwk" });
    useApp.getState().markProjectDirty(); // an edit, then Save again: it waits
    const second = saveOnce("doc", revision, async () => {}, { docEpoch: doc, name: "a.dwk" });
    expect(waitingSave(doc)).toBe("a.dwk");
    const asking = askToLoseWork({ opening: true });
    await press("Cancel");
    expect(await asking).toBeNull();
    release();
    await Promise.all([first, second]);
  });

  it("in a browser tab, a save that outlived the click asks to continue to the picker", async () => {
    activation(false);
    edited();
    saves();
    const asking = askToLoseWork({ picker: true });
    await press("Save");
    await waitFor(() => expect(useConfirm.getState().title).toBe("Project saved"));
    const { resolve, close } = useConfirm.getState();
    resolve?.(true);
    close();
    expect(await asking).not.toBeNull();
  });

  it("the desktop app's own file dialog needs no such click: nothing more is asked", async () => {
    setShell({});
    activation(false);
    edited();
    saves();
    const asking = askToLoseWork({ picker: true });
    await press("Save");
    expect(await asking).not.toBeNull();
    expect(useConfirm.getState().title).toBeNull();
  });

  it("the question about replacing a project says nothing about jobs and does not ask the server for them", async () => {
    vi.useFakeTimers();
    const asked = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ jobs: [{ id: "j", status: "running", progress: 0, label: "Batch fit" }] })));
    const { openUnsavedCloseDialog } = await import("../components/overlays/UnsavedCloseDialog");
    type Asked = ReturnType<typeof openUnsavedCloseDialog>;
    const open = async (question: Parameters<typeof openUnsavedCloseDialog>[0]): Promise<Asked> => {
      let asked!: Asked;
      await act(async () => void (asked = openUnsavedCloseDialog(question)));
      return asked;
    };
    const replacing = await open({ unsaved: true, name: "a.dwk", jobs: [], message: "There are changes that have not been saved to a file." });
    expect(question()).toHaveTextContent("Save changes to a.dwk?");
    await act(async () => void (await vi.advanceTimersByTimeAsync(3_000)));
    expect(asked).not.toHaveBeenCalled();
    expect(question()).not.toHaveTextContent("Closing stops");
    // The window-close question (no `message`) still watches the jobs, and takes the first one's place.
    const closing = await open({ unsaved: true, name: "a.dwk", jobs: [] });
    expect(await replacing.choice).toBe("cancel");
    await act(async () => void (await vi.advanceTimersByTimeAsync(3_000)));
    expect(asked).toHaveBeenCalled();
    expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
    expect(question()).toHaveTextContent("Batch fit is still running. Closing stops it.");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
    expect(await closing.choice).toBe("cancel");
  });
});

describe("Close project", () => {
  it("empties the project as one step, and Undo brings it back under its name", async () => {
    edited();
    const closing = closeProject("close project");
    await press("Don't save");
    expect(await closing).toBe(true);
    let s = useApp.getState();
    expect([s.datasets.length, s.currentProject, s.projectDirty]).toEqual([0, null, false]);
    await act(async () => void s.undo());
    await settle();
    s = useApp.getState();
    expect(s.datasets).toHaveLength(1);
    expect(s.currentProject?.name).toBe("a.dwk");
  });

  it("asks nothing for a project with no changes", async () => {
    edited();
    useApp.getState().markProjectClean();
    expect(await closeProject("new project")).toBe(true);
    expect(question()).toBeNull();
    expect(useApp.getState().datasets).toHaveLength(0);
  });
});
