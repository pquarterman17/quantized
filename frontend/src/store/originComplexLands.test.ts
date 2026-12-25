// An Origin book's complex columns are converted where its data LAND in the store (W23), once, for every way in, so that no
// reader ever sees the raw form (the real part alone under the name "J"): import (a full book and a lazy one), a lazy book's
// fetch, re-import, Open of a project that holds the raw sidecar, and an older save. Nothing here opens a worksheet.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchBookData } from "../lib/api";
import { installBookData, resetBookTransportForTests } from "../lib/bookData";
import { imagColumn } from "../lib/complexColumn";
import { buildColumns } from "../lib/plotdata";
import type { BookSource, DataStruct, Dataset } from "../lib/types";
import { workspaceCodec } from "../lib/workspaceCodecLazy";
import { applyReimportMerge, type ReimportMerge } from "./reimport";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (orig) => ({ ...(await orig<typeof import("../lib/api")>()), fetchBookData: vi.fn() }));

const raw = (re = [1.5, -1.5, 2]): DataStruct => ({
  time: [1, 2, 3], values: re.map((v) => [10, v]), labels: ["B", "J"], units: ["", "V"],
  metadata: { origin_column_names: ["B", "J"], origin_complex_imaginary: { J: [0.5, 3.5, -1] } },
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];
const converted = (d: Dataset) => d.data.labels[1] === "Re(J)" && d.columnProps?.[1]?.type === "complex" && !d.data.metadata?.origin_complex_imaginary && imagColumn(d.data, 1)?.[1] === 3.5;

beforeEach(async () => {
  await import("./missingSweep"); // what the importers, the codec and the dialog all load before data can land
  useApp.setState({ datasets: [], activeId: null, history: [], future: [], status: "" });
});

describe("import", () => {
  it("a full book is converted by addDataset, and a graph built from it first names the part: no sheet was opened", () => {
    st().addDataset({ id: "a", name: "book.opj:Book1", data: raw() });
    expect(converted(ds())).toBe(true);
    expect(buildColumns(ds().data, null, null, [1]).series.map((s) => s.label)).toEqual(["Re(J)"]);
    expect(ds().data.values[0][0]).toBe(10); // the other column is untouched
  });
  it("Undo after the import does not bring the raw form back, and an edit and its Undo keep it converted", () => {
    st().addDataset({ id: "a", name: "book.opj:Book1", data: raw() });
    st().setCellValue("a", 0, 0, 11);
    st().undo();
    expect(converted(ds())).toBe(true);
    st().undo();
    expect(st().datasets).toHaveLength(0);
    st().redo();
    expect(converted(ds())).toBe(true);
  });
  it("a lazy book stays raw while it is only a preview and is converted when its fetch lands", async () => {
    resetBookTransportForTests();
    const source: BookSource = { kind: "path", path: "/p.opj", bookId: "b", rows: 3, cols: 2, previewSampled: false };
    useApp.setState({ datasets: [{ id: "l", name: "p.opj:Book1", data: { ...raw(), time: [1], values: [[10, 1.5]] }, pending: source }] });
    expect(ds().data.labels).toEqual(["B", "J"]); // a preview's rows are not the book's: nothing is converted yet
    vi.mocked(fetchBookData).mockResolvedValue(raw());
    await installBookData(useApp.setState, "l", source);
    expect(converted(ds())).toBe(true);
    expect(ds().pending).toBeUndefined();
  });
});

describe("save, open and re-import", () => {
  it("Save all without ever opening the sheet writes a v11 file with the complex column, and Open of an older save converts it", async () => {
    const { parseWorkspace, serializeWorkspace } = await workspaceCodec();
    st().addDataset({ id: "a", name: "book.opj:Book1", data: raw() });
    const text = serializeWorkspace(st() as Parameters<typeof serializeWorkspace>[0]);
    expect((JSON.parse(text) as { version: number }).version).toBe(11);
    expect(text).toContain("__quantized_imaginary");
    expect(text).not.toContain("origin_complex_imaginary");
    // An OLDER save: the same book with the raw sidecar and the old version number, opened.
    const old = JSON.parse(text) as { version: number; datasets: { columnProps?: unknown; data: { labels: string[]; metadata: Record<string, unknown> } }[] };
    old.version = 10;
    old.datasets[0].columnProps = undefined;
    old.datasets[0].data.labels = ["B", "J"];
    old.datasets[0].data.metadata = { origin_column_names: ["B", "J"], origin_complex_imaginary: { J: [0.5, 3.5, -1] } };
    st().loadWorkspace(parseWorkspace(JSON.stringify(old)));
    expect(converted(ds())).toBe(true);
    expect((JSON.parse(serializeWorkspace(st() as Parameters<typeof serializeWorkspace>[0])) as { version: number }).version).toBe(11);
  });
  it("a same-shape re-import converts the fresh read in the commit, and is not read as a column change", () => {
    st().addDataset({ id: "a", name: "book.opj:Book1", data: raw() });
    const fresh = raw([5, 6, 7]);
    const merge: ReimportMerge = { newData: fresh, freshRaw: fresh, shapeChanged: false, columnsChanged: false, viewReset: null, reshape: null, follow: null, notesDropped: 0 };
    applyReimportMerge(useApp.setState as never, st, ds(), merge);
    expect(converted(ds())).toBe(true);
    expect(ds().data.values.map((r) => r[1])).toEqual([5, 6, 7]);
  });
  it("sweepFresh converts the fresh read BEFORE the shape check, so Re(J) against Re(J) is no change", async () => {
    st().addDataset({ id: "a", name: "book.opj:Book1", data: raw() });
    const { sweepFresh } = await import("./missingSweep");
    const out = sweepFresh(ds(), raw([5, 6, 7]));
    expect(out.labels).toEqual(ds().data.labels);
  });
  it("a shape-changing re-import that resets the column props gets the type back from the sidecar", () => {
    st().addDataset({ id: "a", name: "book.opj:Book1", data: raw() });
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, columnProps: undefined })) }));
    expect(ds().columnProps?.[1]?.type).toBe("complex");
  });
  it("a book whose imaginary key has no channel is left as the importer made it", () => {
    const odd = raw();
    odd.metadata = { origin_column_names: ["B", "J"], origin_complex_imaginary: { Z: [1, 2, 3] } };
    st().addDataset({ id: "a", name: "x", data: odd });
    expect(ds().data.labels).toEqual(["B", "J"]);
    expect(ds().data.metadata?.origin_complex_imaginary).toEqual({ Z: [1, 2, 3] });
  });
});
