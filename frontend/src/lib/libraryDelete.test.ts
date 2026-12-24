// The one Library delete path (GUI_REDESIGN_PLAN 3.5): 1 or N items to the Trash, one undo step, one question at
// most, and Restore puts things back where they were.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { trashEverything } from "../store/trashEverything";
import { trashEntryId } from "../store/trash";
import { useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";
import { purgeForever, requestDatasetRemoval, requestLibraryDelete } from "./datasetRemoval";
import { visibleTrash } from "./trashVisible";
import type { Dataset } from "./types";

vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const data = { time: [1, 2], values: [[1], [2]], labels: ["m"], units: [""], metadata: {} };
const ds = (id: string, extra: Partial<Dataset> = {}): Dataset => ({ id, name: `${id}.csv`, data, workbookId: `w-${id}`, ...extra });
const app = () => useApp.getState();
const ids = () => app().datasets.map((d) => d.id);
const listed = () => visibleTrash(app()).map(trashEntryId);

beforeEach(() => {
  vi.mocked(askParams).mockReset();
  useToasts.setState({ toasts: [] });
  useApp.setState({
    datasets: [ds("a"), ds("b", { folderId: "f" }), ds("c")],
    workbooks: [{ id: "w-a", name: "A" }, { id: "w-b", name: "B", folderId: "f" }, { id: "w-c", name: "C" }],
    folders: [{ id: "f", name: "F", parentId: null, order: 0 }],
    trash: [],
    history: [],
    future: [],
    activeId: "a",
    selectedIds: [],
    librarySelection: null,
    confirmRemove: false,
  });
});

describe("delete to Trash", () => {
  it("asks nothing, records one undo step, and Undo empties what the Trash lists", () => {
    requestDatasetRemoval(["a", "b"]);
    expect(askParams).not.toHaveBeenCalled();
    expect(ids()).toEqual(["c"]);
    expect(listed().sort()).toEqual(["dataset:a", "dataset:b"]);
    expect(app().history).toHaveLength(1);
    app().undo();
    expect(ids()).toEqual(["a", "b", "c"]);
    expect(listed()).toEqual([]);
    app().redo();
    expect(listed()).toHaveLength(2);
  });

  it("restores to the original position, workbook and folder", async () => {
    requestDatasetRemoval(["b"]);
    await app().restoreFromTrash("dataset:b");
    expect(ids()).toEqual(["a", "b", "c"]);
    expect(app().datasets[1].folderId).toBe("f");
    expect(app().workbooks.map((w) => w.id)).toEqual(["w-a", "w-b", "w-c"]);
    expect(app().workbooks[1]).toMatchObject({ name: "B", folderId: "f" });
  });

  it("restores to the root when the folder is gone", async () => {
    requestDatasetRemoval(["b"]);
    requestLibraryDelete({ kind: "folder", id: "f" });
    await app().restoreFromTrash("dataset:b");
    expect(app().datasets.find((d) => d.id === "b")?.folderId).toBeUndefined();
    expect(app().workbooks.find((w) => w.id === "w-b")?.folderId).toBeUndefined();
  });

  it("brings a folder deleted with its datasets back as one", async () => {
    requestLibraryDelete({ kind: "folder", id: "f", withContents: true });
    expect(ids()).toEqual(["a", "c"]);
    expect(app().history).toHaveLength(1);
    await app().restoreFromTrash("folder:f");
    expect(ids()).toEqual(["a", "b", "c"]);
    expect(app().datasets[1].folderId).toBe("f");
    expect(listed()).toEqual([]);
  });

  // Each row its own workbook, as imported files are: one gesture must still be one Trash batch.
  it.each(["rows", "folder"] as const)("keeps every item of one large delete (%s)", (how) => {
    let now = 1_000_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now++);
    const many = Array.from({ length: 300 }, (_, i) => ds(`m${i}`, { folderId: "f" }));
    useApp.setState({ datasets: many, workbooks: many.map((d) => ({ id: d.workbookId!, name: d.id, folderId: "f" })) });
    if (how === "rows") requestDatasetRemoval(many.map((d) => d.id));
    else requestLibraryDelete({ kind: "folder", id: "f", withContents: true });
    clock.mockRestore();
    expect(ids()).toEqual([]);
    expect(listed().filter((id) => id.startsWith("dataset:"))).toHaveLength(300);
    expect(app().history).toHaveLength(1);
  });

  const toastUndo = async (): Promise<void> => {
    await vi.waitFor(() => expect(useToasts.getState().toasts.some((t) => t.action?.label === "Undo")).toBe(true));
    useToasts.getState().toasts.find((t) => t.action?.label === "Undo")!.action!.onClick();
  };

  it("toast Undo then Redo leaves the dataset in the Trash", async () => {
    requestDatasetRemoval(["a"]);
    await toastUndo();
    expect(ids()).toEqual(["a", "b", "c"]);
    expect(listed()).toEqual([]);
    app().redo();
    expect(listed()).toEqual(["dataset:a"]);
  });

  it("toast Undo then Redo of a folder delete still restores its datasets", async () => {
    requestLibraryDelete({ kind: "folder", id: "f", withContents: true });
    await toastUndo();
    app().redo();
    await app().restoreFromTrash("folder:f");
    expect(ids()).toEqual(["a", "b", "c"]);
  });

  it("asks once for N items when the preference is on, and deletes nothing on Cancel", async () => {
    useApp.setState({ confirmRemove: true });
    vi.mocked(askParams).mockResolvedValueOnce(null);
    requestDatasetRemoval(["a", "c"]);
    await Promise.resolve();
    expect(ids()).toEqual(["a", "b", "c"]);
    vi.mocked(askParams).mockResolvedValueOnce({});
    requestDatasetRemoval(["a", "c"]);
    await vi.waitFor(() => expect(ids()).toEqual(["b"]));
    expect(askParams).toHaveBeenCalledTimes(2);
    expect(vi.mocked(askParams).mock.calls[1][0]).toBe("Delete 2 items?");
  });

  it("lists only the open project's items", () => {
    requestDatasetRemoval(["a"]);
    useApp.setState({ docEpoch: app().docEpoch + 1 });
    expect(listed()).toEqual([]);
  });

  it("Delete permanently takes the dataset out of undo history too", () => {
    requestDatasetRemoval(["a"]);
    purgeForever(visibleTrash(app()));
    app().undo();
    expect(ids()).not.toContain("a");
  });

  it("Delete all files everything in the Trash, and undo brings it back", () => {
    const after = trashEverything();
    app().clearAll();
    after();
    expect(ids()).toEqual([]);
    expect(listed().sort()).toEqual(["dataset:a", "dataset:b", "dataset:c", "folder:f"]);
    app().undo();
    expect(ids()).toEqual(["a", "b", "c"]);
    expect(listed()).toEqual([]);
  });
});
