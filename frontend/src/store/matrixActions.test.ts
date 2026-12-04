// Plan item 58 (S75, W37, W38, W39, W40): a matrix from a worksheet range and "Update from the worksheet", through the REAL store: the
// recorded source survives a sort, an insert, an exclusion, a filter and a save / reopen; a deleted row, a renamed column and a deleted
// worksheet are said, never guessed; every action is one undo step.
import { beforeEach, describe, expect, it } from "vitest";

import { readGrid } from "../lib/matrixBuild";
import { FIT_ROW_IDENTITIES } from "../lib/rowSidecars";
import { describeStanding, readMatrixSource } from "../lib/matrixSource";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { metadataFeaturesOf } from "../lib/workspaceMetadataGate";
import { blockSourceOf, convertToBlock, convertToXyz, mapFromRange, rebuildFromSource, setLimits, setSize, updateFromWorksheet, xyzToMatrix } from "./matrixActions";
import { buildGrid } from "../lib/matrixBuild";
import { sortWorksheetRows } from "./sortRows";
import { setColumnHeader } from "./worksheetColumns";
import { deleteRowsAt } from "./moveRows";
import { useApp } from "./useApp";

// 4 rows, an X column (0.5, 1.5, 2.5, 3.5) and three value columns named 10, 20, 30. Cell (r, c) = 100 (r + 1) + c: all different.
const sheet = (): Dataset => ({
  id: "src",
  name: "Scan.csv",
  data: {
    time: [0.5, 1.5, 2.5, 3.5],
    values: [0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => 100 * (r + 1) + c)),
    labels: ["10", "20", "30"],
    units: ["", "", ""],
    metadata: { x_column_name: "Y" },
  },
});
const matrices = (): Dataset[] => useApp.getState().datasets.filter((d) => d.data.metadata["map_grid"] === "native");
const status = (): string => useApp.getState().status;
const make = (over: Partial<Parameters<typeof mapFromRange>[0]> = {}): string => {
  const id = mapFromRange({ datasetId: "src", rows: [0, 1, 2, 3], cols: [0, 1, 2], across: { kind: "label", field: "name" }, down: { kind: "column", col: -1 }, transposed: false, ...over });
  if (id === false) throw new Error(`refused: ${status()}`);
  return id;
};
const grid = (id: string) => readGrid(useApp.getState().datasets.find((d) => d.id === id)!.data)!;
const src = () => useApp.getState().datasets.find((d) => d.id === "src")!;

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], workbooks: [], folders: [], history: [], future: [], worksheetId: null, selectedIds: [], activeId: null, status: "" });
});

describe("Map from this range", () => {
  it("builds the matrix and records the exact source", () => {
    const id = make();
    const g = grid(id);
    expect(g.x).toEqual([10, 20, 30]);
    expect(g.y).toEqual([0.5, 1.5, 2.5, 3.5]);
    expect(g.z[2]).toEqual([300, 301, 302]);
    const rec = readMatrixSource(useApp.getState().datasets.find((d) => d.id === id)!.data.metadata)!;
    expect(rec.source).toBe("src");
    expect(rec.cols.map((c) => c.name)).toEqual(["10", "20", "30"]);
    expect(rec.rowIds).toHaveLength(4);
    expect(useApp.getState().datasets.find((d) => d.id === id)!.data.metadata["map_only"]).toBe("matrix"); // the Plot view offers the map instead of curves
    expect(useApp.getState().activeId).toBe(id);
    expect(useApp.getState().stageTab).toBe("map"); // opened to be seen, even when asked from the Worksheet tab
  });

  it("is ONE undo step that also takes back the row identities, and redo brings both back", () => {
    const before = useApp.getState().history.length;
    const id = make();
    expect(useApp.getState().history.length).toBe(before + 1);
    expect(Object.keys(src().data.metadata)).toContain(FIT_ROW_IDENTITIES);
    useApp.getState().undo();
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["src"]);
    expect(Object.keys(src().data.metadata)).toEqual(["x_column_name"]);
    useApp.getState().redo();
    expect(useApp.getState().datasets.some((d) => d.id === id)).toBe(true);
  });

  it("refuses with the reason and writes nothing: a non-numeric header, a text column, nothing selected", () => {
    useApp.setState({ datasets: [{ ...sheet(), data: { ...sheet().data, labels: ["10", "20 K", "30"] } }] });
    const h = useApp.getState().history.length;
    expect(mapFromRange({ datasetId: "src", rows: [0, 1], cols: [0, 1, 2], across: { kind: "label", field: "name" }, down: { kind: "index" }, transposed: false })).toBe(false);
    expect(status()).toContain("20 K");
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(useApp.getState().history.length).toBe(h);
    expect(mapFromRange({ datasetId: "src", rows: [], cols: [0], across: { kind: "index" }, down: { kind: "index" }, transposed: false })).toBe(false);
    expect(Object.keys(src().data.metadata)).toEqual(["x_column_name"]);
  });

  it("reads a transposed, non-square, asymmetric block cell for cell", () => {
    const id = make({ transposed: true });
    const g = grid(id);
    expect([g.x.length, g.y.length]).toEqual([4, 3]);
    g.z.forEach((row, j) => row.forEach((v, i) => expect(v).toBe(100 * (i + 1) + j)));
    expect(g.x).toEqual([0.5, 1.5, 2.5, 3.5]);
    expect(g.y).toEqual([10, 20, 30]);
  });

  it("keeps a missing source cell missing in the matrix", () => {
    const d = sheet();
    d.data.values[1]![1] = NaN;
    useApp.setState({ datasets: [d] });
    expect(grid(make()).z[1]![1]).toBeNaN();
  });
});

describe("several matrices of one book", () => {
  it("a second matrix joins the first one's book (a lone matrix gets its book first), beside it, in one undo step", () => {
    const a = make();
    const h = useApp.getState().history.length;
    const b = mapFromRange({ datasetId: "src", rows: [0, 1], cols: [0, 1], across: { kind: "label", field: "name" }, down: { kind: "index" }, transposed: false, intoBookOf: a });
    expect(b).not.toBe(false);
    const sets = useApp.getState().datasets;
    const A = sets.find((d) => d.id === a)!;
    const B = sets.find((d) => d.id === b)!;
    expect(A.workbookId).toBeTruthy();
    expect(B.workbookId).toBe(A.workbookId);
    expect(sets.findIndex((d) => d.id === b)).toBe(sets.findIndex((d) => d.id === a) + 1);
    expect(useApp.getState().workbooks.some((w) => w.id === A.workbookId)).toBe(true);
    expect(useApp.getState().history.length).toBe(h + 1);
    useApp.getState().undo();
    expect(useApp.getState().datasets.some((d) => d.id === b)).toBe(false);
  });

  it("refuses to add a sheet beside a book Origin owns, with the reason", () => {
    const a = make();
    useApp.setState((st) => ({ datasets: st.datasets.map((d) => (d.id === a ? { ...d, data: { ...d.data, metadata: { ...d.data.metadata, origin_book: "Book1" } } } : d)) }));
    expect(mapFromRange({ datasetId: "src", rows: [0, 1], cols: [0, 1], across: { kind: "index" }, down: { kind: "index" }, transposed: false, intoBookOf: a })).toBe(false);
    expect(status()).toContain("Origin");
  });
});

describe("Update from the worksheet", () => {
  it("reads the changed source cell and says how many cells changed, in one undo step", () => {
    const id = make();
    useApp.getState().setCellValue("src", 2, 1, 999);
    const rec = readMatrixSource(useApp.getState().datasets.find((d) => d.id === id)!.data.metadata)!;
    const r = rebuildFromSource(id);
    expect(r.ok).toBe(true);
    expect(describeStanding(rec, src(), r.ok ? "x" : null).kind).toBe("changed");
    const h = useApp.getState().history.length;
    expect(updateFromWorksheet(id)).toBe(true);
    expect(grid(id).z[2]![1]).toBe(999);
    expect(status()).toContain("1 cell of 12 changed");
    expect(useApp.getState().history.length).toBe(h + 1);
    useApp.getState().undo();
    expect(grid(id).z[2]![1]).toBe(301);
  });

  it("says it is current when nothing changed and adds no undo entry", () => {
    const id = make();
    const h = useApp.getState().history.length;
    expect(updateFromWorksheet(id)).toBe(true);
    expect(status()).toContain("already matches");
    expect(useApp.getState().history.length).toBe(h);
  });

  it("is not moved by a physical sort of the worksheet: the recorded rows follow their identities", () => {
    const id = make({ down: { kind: "index" } });
    const before = grid(id).z;
    sortWorksheetRows("src", 0, -1); // descending by the first column: the rows now run 400, 300, 200, 100
    expect(src().data.values[0]![0]).toBe(400);
    expect(updateFromWorksheet(id)).toBe(true);
    expect(status()).toContain("already matches"); // same rows, same recorded order
    expect(grid(id).z).toEqual(before);
  });

  it("is not moved by an inserted row, an exclusion or a filter", () => {
    const id = make({ down: { kind: "index" } });
    const before = grid(id).z;
    useApp.getState().insertRows("src", 1, 2);
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === "src" ? { ...d, excludedRows: [0, 3], filter: [{ col: 0, kind: "range" as const, min: 250 }] } : d)) }));
    expect(updateFromWorksheet(id)).toBe(true);
    expect(grid(id).z).toEqual(before);
    expect(status()).toContain("already matches");
  });

  it("refuses when a recorded row was deleted, naming how many, and leaves the matrix alone", () => {
    const id = make();
    deleteRowsAt("src", [1]);
    const before = useApp.getState().datasets.find((d) => d.id === id)!.data;
    expect(updateFromWorksheet(id)).toBe(false);
    expect(status()).toContain("1 of the 4 recorded rows no longer exist");
    expect(useApp.getState().datasets.find((d) => d.id === id)!.data).toBe(before);
  });

  it("refuses when a recorded column was renamed, and when the worksheet is gone", () => {
    const id = make();
    setColumnHeader("src", 1, { label: "twenty" });
    expect(updateFromWorksheet(id)).toBe(false);
    expect(status()).toContain("“20” was renamed or deleted");
    useApp.setState((s) => ({ datasets: s.datasets.filter((d) => d.id !== "src") }));
    expect(updateFromWorksheet(id)).toBe(false);
    expect(status()).toContain("no longer exists");
    expect(grid(id).z).toHaveLength(4); // the matrix keeps its numbers
  });

  it("survives saving and reopening the project", () => {
    const id = make();
    const text = serializeWorkspace({ ...useApp.getState() } as Parameters<typeof serializeWorkspace>[0]);
    const loaded = parseWorkspace(text);
    useApp.setState({ datasets: loaded.datasets, history: [], future: [] });
    const rec = readMatrixSource(useApp.getState().datasets.find((d) => d.id === id)!.data.metadata);
    expect(rec?.source).toBe("src");
    useApp.getState().setCellValue("src", 0, 0, -5);
    expect(updateFromWorksheet(id)).toBe(true);
    expect(grid(id).z[0]![0]).toBe(-5);
  });

  it("is not a gated metadata key: v0.46.0 opens the matrix as a map and keeps the record", () => {
    const id = make();
    const doc = JSON.parse(serializeWorkspace({ ...useApp.getState() } as Parameters<typeof serializeWorkspace>[0])) as { datasets: unknown[]; version?: number };
    expect(metadataFeaturesOf(doc.datasets.find((d) => (d as { id: string }).id === id))).toEqual([]);
    expect(JSON.stringify(doc.datasets)).toContain("matrix_source");
  });

  it("keeps hand-set X and Y while the size is unchanged and refuses when the block grew", () => {
    const id = make();
    expect(setLimits(id, [0, 2], [10, 40])).toBe(true);
    useApp.getState().setCellValue("src", 0, 0, 7);
    expect(updateFromWorksheet(id)).toBe(true);
    expect(grid(id).x).toEqual([0, 1, 2]);
    expect(grid(id).z[0]![0]).toBe(7);
    expect(setSize(id, 5, 5)).toBe(true);
    expect(updateFromWorksheet(id)).toBe(false);
    expect(status()).toContain("set by hand");
  });
});

describe("X and Y limits, size and conversions", () => {
  it("Set X and Y moves no cell and is one undo step", () => {
    const id = make();
    const z = grid(id).z;
    const h = useApp.getState().history.length;
    expect(setLimits(id, [100, 0], [0, 3])).toBe(true);
    expect(grid(id).x).toEqual([100, 50, 0]);
    expect(grid(id).z).toEqual(z);
    expect(useApp.getState().history.length).toBe(h + 1);
    useApp.getState().undo();
    expect(grid(id).x).toEqual([10, 20, 30]);
  });

  it("Set size crops and pads, padding with missing cells", () => {
    const id = make();
    expect(setSize(id, 2, 5)).toBe(true);
    const g = grid(id);
    expect(g.z[0]).toEqual([100, 101]);
    expect(g.z[4]).toEqual([NaN, NaN]);
    expect(g.y).toEqual([0.5, 1.5, 2.5, 3.5, 4.5]);
  });

  it("matrix -> XYZ columns -> matrix gives the same numbers", () => {
    const id = make({ transposed: true });
    const original = grid(id);
    const xyz = convertToXyz(id);
    expect(xyz).not.toBe(false);
    const d = useApp.getState().datasets.find((x) => x.id === xyz)!;
    expect(d.data.metadata["map_shape"]).toBeUndefined();
    expect(d.data.values).toHaveLength(12);
    const back = xyzToMatrix(d.id, 0, 1, 2);
    expect(back).not.toBe(false);
    const g = grid(back as string);
    expect(g.x).toEqual(original.x);
    expect(g.y).toEqual(original.y);
    expect(g.z).toEqual(original.z);
  });

  it("matrix -> worksheet block -> Map from this range gives the same numbers", () => {
    const id = make();
    const original = grid(id);
    const block = convertToBlock(id);
    expect(block).not.toBe(false);
    const b = useApp.getState().datasets.find((x) => x.id === block)!;
    expect(b.data.labels).toEqual(["10", "20", "30"]);
    expect(buildGrid(blockSourceOf(b), { cols: [0, 1, 2], rows: [0, 1, 2, 3], across: { kind: "label", field: "name" }, down: { kind: "column", col: -1 }, transposed: false })).toMatchObject({ ok: true, grid: original });
    const again = mapFromRange({ datasetId: b.id, rows: [0, 1, 2, 3], cols: [0, 1, 2], across: { kind: "label", field: "name" }, down: { kind: "column", col: -1 }, transposed: false });
    expect(again).not.toBe(false);
    expect(grid(again as string)).toEqual(original);
  });

  it("refuses to convert a dataset that is not a matrix", () => {
    expect(convertToXyz("src")).toBe(false);
    expect(status()).toContain("not a matrix");
    expect(matrices()).toHaveLength(0);
  });
});
