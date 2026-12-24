// Restore from Trash is as complete as Undo: what the delete cut in the things that stayed comes back, a folder comes
// back with everything it held, and the Trash never drops part of a delete.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { evictTrash, TRASH_MAX_BATCHES, trashEntryId, type TrashEntry } from "../store/trash";
import { trashEverything } from "../store/trashEverything";
import { useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";
import { createPlotWindowDocument, withPlotWindowDocument } from "../store/windowDocuments";
import { requestDatasetRemoval, requestLibraryDelete } from "./datasetRemoval";
import { defaultPlotView } from "./plotview";
import { visibleTrash } from "./trashVisible";
import type { Dataset } from "./types";

const data = { time: [1, 2], values: [[1], [2]], labels: ["m"], units: [""], metadata: {} };
const ds = (id: string, extra: Partial<Dataset> = {}): Dataset => ({ id, name: `${id}.csv`, data, workbookId: `w-${id}`, ...extra });
const app = () => useApp.getState();
const listed = () => visibleTrash(app()).map(trashEntryId);
/** Everything that can point at a dataset, plus what a folder holds. */
const LINKED = ["datasets", "workbooks", "folders", "reports", "figureDocs", "editableFigures", "plotWindows", "originFigures", "originFidelity", "quickPlotTemplates"] as const;
const snapshot = () => Object.fromEntries(LINKED.map((k) => [k, app()[k]]));

function library(n: number) {
  const doomed = Array.from({ length: n }, (_, i) => ds(`m${i}`, { folderId: "f", tags: [`t${i}`] }));
  const [head, tail] = ["m0", `m${n - 1}`];
  const datasets = [ds("reader"), ...doomed, ds("last")];
  useApp.setState({
    datasets,
    workbooks: [
      ...datasets.map((d) => ({ id: d.workbookId!, name: d.id, folderId: d.folderId })),
      { id: "w-empty", name: "Empty", folderId: "nested" },
    ],
    folders: [
      { id: "f", name: "F", parentId: null, order: 0 },
      { id: "nested", name: "Nested", parentId: "f", order: 0 },
      { id: "bare", name: "Bare", parentId: "nested", order: 0 },
      { id: "other", name: "Other", parentId: null, order: 1 },
    ],
    activeId: "reader", selectedIds: [], librarySelection: null, confirmRemove: false,
    history: [], future: [], trash: [], reports: [], figureDocs: [], editableFigures: [], plotWindows: [],
    focusedWindowId: null, originFigures: [], originFidelity: [], quickPlotTemplates: [],
  });
  expect(app().addFormula("reader", "y", `sheet("${head}.csv", A) + sheet("${tail}.csv", A)`)).toBe(true);
  const windowFor = (id: string, datasetId: string) =>
    withPlotWindowDocument({ id, kind: "plot", title: id, datasetId, view: defaultPlotView() } as never, createPlotWindowDocument(id, id, datasetId, defaultPlotView()));
  useApp.setState({
    history: [],
    reports: [{ id: "r", name: "R", datasetId: head } as never],
    figureDocs: [{ id: "fd", name: "FD", datasetId: tail } as never],
    editableFigures: [{ id: "ef", name: "EF", bindings: { datasetId: head }, data: { mode: "live" } } as never],
    plotWindows: [
      windowFor("w1", head),
      { id: "w2", kind: "worksheet", title: "w2", datasetId: tail } as never,
      { id: "w3", kind: "panel", title: "w3", datasetId: null, panel: { datasetIds: [head, "reader", tail], layout: "column", cellChannels: [0, 0, null] } } as never,
    ],
    originFigures: [{ id: "o", datasetId: head, sourceOverrides: { k: tail } } as never],
    originFidelity: [{ id: "of", stem: "s", siblingIds: [head, "last"], manifest: {} } as never],
    quickPlotTemplates: [{ id: "q", name: "Q", scope: { kind: "workbook", workbookId: `w-${head}` } } as never],
  });
  return { doomed, before: snapshot() };
}

beforeEach(() => useToasts.setState({ toasts: [] }));

describe.each([1, 250, 1000])("Restore from Trash re-links and refills (%i items)", (n) => {
  it.each(["rows", "rows, restored last first", "rows, restored shuffled", "folder"] as const)("%s", async (how) => {
    const { doomed, before } = library(n);
    if (how === "folder") requestLibraryDelete({ kind: "folder", id: "f", withContents: true });
    else requestDatasetRemoval(doomed.map((d) => d.id));
    expect(app().reports[0].datasetId).toBeNull();
    expect(app().datasets[0].formulaErrors?.y).toBeTruthy();
    if (how === "folder") {
      expect(app().folders.map((f) => f.id)).toEqual(["other"]);
      expect(app().workbooks.map((w) => w.id)).toEqual(["w-reader", "w-last"]);
      await app().restoreFromTrash("folder:f");
    } else {
      const order = doomed.map((d) => `dataset:${d.id}`);
      if (how === "rows, restored last first") order.reverse();
      if (how === "rows, restored shuffled") order.sort((a, b) => ((Number(a.slice(9)) * 7919) % 1009) - ((Number(b.slice(9)) * 7919) % 1009));
      for (const id of order) await app().restoreFromTrash(id);
    }
    const after = snapshot();
    for (const key of LINKED) expect(after[key], key).toEqual(before[key]);
    expect(listed()).toEqual([]);
  }, 60_000);
});

describe("a partial or contested restore", () => {
  it("re-links only what the restored sheets satisfy", async () => {
    library(3);
    requestDatasetRemoval(["m0", "m1", "m2"]);
    await app().restoreFromTrash("dataset:m0");
    expect(app().reports[0].datasetId).toBe("m0");
    expect(app().figureDocs[0].datasetId).toBeNull();
    expect(app().plotWindows[2].panel).toMatchObject({ datasetIds: ["m0", "reader"], cellChannels: [0, 0] });
    expect(app().datasets.find((d) => d.id === "reader")?.formulas?.[0].sheets?.map((b) => b.id)).toEqual(["m0", null]);
  });

  it("rebuilds a panel cut by two deletes, restored oldest first", async () => {
    const { before } = library(3);
    requestDatasetRemoval(["m0"]);
    requestDatasetRemoval(["m2"]);
    await app().restoreFromTrash("dataset:m0");
    await app().restoreFromTrash("dataset:m2");
    expect(app().plotWindows[2]).toEqual((before.plotWindows as unknown[])[2]);
  });

  it("leaves a link the user changed since, and says so", async () => {
    library(3);
    requestDatasetRemoval(["m0", "m1", "m2"]);
    useApp.setState((s) => ({ reports: [{ ...s.reports[0], datasetId: "last" }] }));
    const result = await app().restoreFromTrash("dataset:m0");
    expect(app().reports[0].datasetId).toBe("last");
    expect(app().editableFigures[0].bindings.datasetId).toBe("m0");
    expect(result).toEqual({ ok: true, note: "1 link you changed since the delete was left as it is" });
  });

  it("re-links a referrer that went to the Trash afterwards", async () => {
    library(3);
    requestDatasetRemoval(["m0", "m2"]);
    requestDatasetRemoval(["reader"]);
    await app().restoreFromTrash("dataset:m0");
    await app().restoreFromTrash("dataset:m2");
    await app().restoreFromTrash("dataset:reader");
    const reader = app().datasets.find((d) => d.id === "reader");
    expect(reader?.formulas?.[0].sheets?.map((b) => b.id)).toEqual(["m0", "m2"]);
    expect(reader?.formulaErrors).toBeUndefined();
    expect(reader?.data.values).toEqual([[1, 2], [2, 4]]);
  });

  it("clears a referrer's error when its source was deleted again before the referrer came back", async () => {
    library(3);
    requestDatasetRemoval(["m0", "m2"]);
    requestDatasetRemoval(["reader"]);
    await app().restoreFromTrash("dataset:m0");
    await app().restoreFromTrash("dataset:m2");
    requestDatasetRemoval(["m0"]);
    await app().restoreFromTrash("dataset:reader");
    expect(app().datasets.find((d) => d.id === "reader")?.formulaErrors?.y).toBeTruthy();
    await app().restoreFromTrash("dataset:m0");
    const reader = app().datasets.find((d) => d.id === "reader");
    expect(reader?.formulaErrors).toBeUndefined();
    expect(reader?.data.values).toEqual([[1, 2], [2, 4]]);
  });

  it("heals a referrer whose entry was re-linked by a restore that was then undone", async () => {
    library(3);
    requestDatasetRemoval(["m0", "m2"]);
    requestDatasetRemoval(["reader"]);
    await app().restoreFromTrash("dataset:m2");
    await app().restoreFromTrash("dataset:m0");
    app().undo(); // m0 is in the Trash again; the reader's entry still names it
    await app().restoreFromTrash("dataset:reader");
    expect(app().datasets.find((d) => d.id === "reader")?.formulaErrors?.y).toBeTruthy();
    await app().restoreFromTrash("dataset:m0");
    const reader = app().datasets.find((d) => d.id === "reader");
    expect(reader?.formulaErrors).toBeUndefined();
    expect(reader?.data.values).toEqual([[1, 2], [2, 4]]);
  });

  it("re-reads a reader of a reader, sources first", async () => {
    library(3);
    expect(app().addFormula("last", "z", `sheet("reader.csv", B)`)).toBe(true);
    requestDatasetRemoval(["m0"]);
    requestDatasetRemoval(["last"]);
    await app().restoreFromTrash("dataset:last"); // reads the reader while it is in error
    await app().restoreFromTrash("dataset:m0");
    const last = app().datasets.find((d) => d.id === "last");
    expect(last?.formulaErrors).toBeUndefined();
    expect(last?.data.values).toEqual([[1, 2], [2, 4]]);
  });
});

describe("Delete all", () => {
  it("brings a folder's empty workbook and empty folders back with it", async () => {
    library(1);
    const before = snapshot();
    const after = trashEverything();
    app().clearAll();
    after();
    await app().restoreFromTrash("folder:f");
    expect(app().folders).toEqual((before.folders as { id: string }[]).filter((f) => f.id !== "other"));
    expect(app().workbooks.map((w) => w.id).sort()).toEqual(["w-empty", "w-m0"]);
  });
});

describe("Trash caps evict whole deletes", () => {
  it("never keeps part of a delete, by count or by bytes", () => {
    const entry = (id: string, at: number) => ({ kind: "report", at, bytes: 40, report: { id } }) as unknown as TrashEntry;
    const two = (at: number) => [entry(`a${at}`, at), entry(`b${at}`, at)];
    const all = [...two(1), ...two(2), ...two(3)];
    expect(evictTrash(all, 3, 2).map((e) => e.at)).toEqual([3, 3, 2, 2]);
    expect(evictTrash(all, 3, 200, 1e9, 200).map((e) => e.at)).toEqual([3, 3, 2, 2]);
    expect(evictTrash(all, 3, 200, 1e9, 10).map((e) => e.at)).toEqual([3, 3]); // the newest stays even when over
  });

  const clock = () => {
    let now = 1_000_000;
    return vi.spyOn(Date, "now").mockImplementation(() => now++);
  };

  it("keeps a 1,000-item delete whole after more deletes, then drops it all at once and says so", () => {
    const spy = clock();
    const many = Array.from({ length: 1000 }, (_, i) => ds(`m${i}`));
    const singles = Array.from({ length: TRASH_MAX_BATCHES }, (_, i) => ds(`s${i}`));
    useApp.setState({ datasets: [...many, ...singles], workbooks: [], trash: [], history: [], confirmRemove: false });
    requestDatasetRemoval(many.map((d) => d.id));
    for (const d of singles.slice(0, -1)) app().removeDatasets([d.id]);
    expect(listed()).toHaveLength(1000 + TRASH_MAX_BATCHES - 1);
    useToasts.setState({ toasts: [] });
    requestDatasetRemoval([singles.at(-1)!.id]);
    spy.mockRestore();
    expect(listed()).toHaveLength(TRASH_MAX_BATCHES);
    return vi.waitFor(() => expect(useToasts.getState().toasts.map((t) => t.msg).join()).toContain(`Deleted s199.csv. 1000 older items left the Trash for good`));
  });
});
