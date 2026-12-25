// Third review round: a declined Open is told to the bridge; another window's
// lock is read again before it is refused with; the browser's picker empties a
// chosen file, and the app says only what is true about that.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setShell } from "../test/fakeShell";

import { confirmReplaceWorkspace } from "../commands/fileCommandsLazy";
import { openRecentProject } from "../commands/recentProjectReopen";
import { commitOpened, resetBrowserFile } from "../lib/browserFileHandle";
import { createDesktopLockProvider } from "../lib/desktopLockProvider";
import { openNativeWorkspace } from "../lib/openWorkspaceNative";
import { replaceWorkspace } from "../lib/openWorkspaceReplace";
import { readFileNames } from "../lib/readFileNames";
import type { DataStruct } from "../lib/types";
import type { LoadedWorkspace } from "../lib/workspace";
import { useConfirm } from "./confirmDialog";
import { useProjectLock } from "./projectLock";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

const data: DataStruct = { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} };
const P = { name: "run.dwk", path: "/proj/run.dwk" };
const WORKSPACE = {
  datasets: [{ id: "a", name: "a.dat", data }],
  folders: [], workbooks: [], activeId: "a", selectedIds: [], expandedFolders: [], originFigures: [],
  originFidelity: [], reports: [], figureDocs: [], editableFigures: [], migrationWarnings: [],
} as unknown as LoadedWorkspace;
const PATIENCE = { timeout: 8000 };
const state = () => useApp.getState();

beforeEach(() => {
  localStorage.clear();
  readFileNames.clear();
  resetBrowserFile();
  useToasts.setState({ toasts: [] });
  useProjectLock.setState({ status: "unlocked", record: null, path: null, openedAsCopy: false, needsSaveDialog: false, unverifiableHeartbeats: 0, provider: createDesktopLockProvider() });
  useApp.setState({ datasets: [{ id: "a", name: "a.dat", data }], activeId: "a", plotWindows: [], focusedWindowId: null, currentProject: null, projectDirty: false, status: "", history: [], future: [] });
});
afterEach(() => {
  setShell(null);
  delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker;
});

describe("an Open that is not loaded is withdrawn", () => {
  function bridge(content = "{}") {
    const releases: [string, string][] = [];
    const release = async (path: string, token: string) => {
      releases.push([path, token]);
      return { released: false };
    };
    setShell({
      path_status: async () => ({ state: "ok" }),
      project_lock_release: release,
      read_project_file: async () => ({ path: P.path, content }),
      open_project_file: async () => ({ path: P.path, content }),
    });
    return releases;
  }
  const answer = async (ok: boolean) => {
    await vi.waitFor(() => expect(useConfirm.getState().title).not.toBeNull(), PATIENCE);
    const { resolve, close } = useConfirm.getState();
    resolve?.(ok);
    close();
  };
  const withdrawn = async (releases: ReturnType<typeof bridge>) => {
    await vi.waitFor(() => expect(releases).toContainEqual([P.path, ""]), PATIENCE);
  };

  it("on Cancel at File > Open", async () => {
    const releases = bridge();
    await confirmReplaceWorkspace(useApp.getState, WORKSPACE, P);
    await answer(false);
    await withdrawn(releases);
  });

  it("on a file that does not parse", async () => {
    const releases = bridge("not json");
    await openNativeWorkspace(useApp.getState, "open", "Opening workspace…", vi.fn(), vi.fn());
    await withdrawn(releases);
  });

  it.each(["not json", JSON.stringify({ format: "quantized-workspace", version: 4, datasets: [] })])("on a recent project that is not loaded (%s)", async (content) => {
    const releases = bridge(content);
    const reopening = openRecentProject(P.name, P.path);
    if (content !== "not json") await answer(false);
    expect(await reopening).not.toBe("applied");
    await withdrawn(releases);
  });
});

describe("another window's lock is read again on Ctrl+S", () => {
  const other = { token: "", instanceId: "other", hostname: "h", pid: 2, acquiredAt: Date.now(), heartbeatAt: Date.now() };

  it("opens Save As once the holder has gone", async () => {
    let record: typeof other | null = other;
    const api = {
      path_status: async () => ({ state: "ok" }),
      project_lock_read: vi.fn(async () => ({ record })),
      save_file_dialog: vi.fn(async () => ({ path: null })),
      write_project_file: vi.fn(async () => ({ ok: true })),
    };
    setShell(api);
    replaceWorkspace(useApp.getState, WORKSPACE, P);
    await vi.waitFor(() => expect(useProjectLock.getState().record).not.toBeNull(), PATIENCE);
    await state().saveWorkspace();
    expect(state().status).toBe("read-only — another instance has this project open for editing");
    expect(api.save_file_dialog).not.toHaveBeenCalled();
    record = null; // the other window closed
    await state().saveWorkspace();
    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(api.write_project_file).not.toHaveBeenCalled();
  });
});

describe("the browser empties a chosen file before the page sees it", () => {
  const WARNING = "Pick a new name: the browser empties a file as soon as you choose it";
  const EMPTY = "is now empty: the browser clears a file as soon as you choose it.";

  function handle(name: string, size: number, fail = false) {
    return {
      name,
      getFile: async () => ({ lastModified: 1, size }) as File,
      createWritable: async () => {
        if (fail) throw new Error("disk full");
        return { write: async () => undefined, close: async () => undefined };
      },
    };
  }
  const picker = (...picks: unknown[]) => {
    const said: string[] = [];
    const mock = vi.fn(async (_options?: unknown) => {
      said.push(state().status);
      return picks.shift() ?? handle("ok.dwk", 0);
    });
    (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker = mock;
    return { mock, said };
  };

  it("warns before the first pick of a workspace that came from importing, once", async () => {
    const { mock, said } = picker();
    await state().saveWorkspaceToFile();
    await state().saveWorkspaceToFile();
    expect(said).toEqual([WARNING, expect.not.stringContaining("empties")]);
    expect(mock.mock.calls[0]![0]).toMatchObject({ excludeAcceptAllOption: true });
  });

  it("warns for a named workspace too, whatever its dataset names look like", async () => {
    replaceWorkspace(useApp.getState, WORKSPACE); // a new document
    commitOpened("run.dwk");
    useApp.setState({ datasets: [{ id: "book", name: "stem:Book1", data }] });
    const { said } = picker();
    await state().saveWorkspaceToFile();
    expect(said).toEqual([WARNING]);
  });

  it.each([
    [0, `save refused — notes.txt is not a project file name (use .dwk). Choose another name. notes.txt ${EMPTY}`],
    [7, "save refused — notes.txt is not a project file name (use .dwk). Choose another name."],
  ])("says a refused pick was emptied only when it was (size %i)", async (size, line) => {
    const { said } = picker(handle("notes.txt", size));
    await state().saveWorkspaceToFile();
    expect(said[1]).toBe(line);
  });

  it.each([
    [0, "save failed — disk full. old.dwk is now empty: the browser clears a file as soon as you choose it"],
    [7, "save failed — disk full"],
  ])("after a failed write of a picked file never says it was not replaced (size %i)", async (size, line) => {
    picker(handle("old.dwk", size, true));
    await state().saveWorkspaceToFile();
    expect(state().status).toBe(line);
  });

  it("refuses the name of a file read as data that no dataset carries any more", async () => {
    readFileNames.add("b.dwk");
    const { said } = picker(handle("B.dwk", 7));
    await state().saveWorkspaceToFile();
    expect(said[1]).toBe("save refused — B.dwk is a file you imported from. Choose another name.");
  });

  it("an appended workspace and an uploaded file are remembered by name", async () => {
    const { appendLoadedWorkspace } = await import("../commands/fileCommandsLazy");
    await appendLoadedWorkspace(useApp.getState, { ...WORKSPACE, fileName: "Other.DWK" } as LoadedWorkspace);
    const { uploadFile } = await import("../lib/api");
    await uploadFile(new File(["x"], "Scan.json")).catch(() => undefined);
    expect([...readFileNames]).toEqual(["other.dwk", "scan.json"]);
  });
});
