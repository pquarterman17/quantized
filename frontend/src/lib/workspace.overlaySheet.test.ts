// Save -> reopen -> save of an imported Origin project (acceptance pass 30 C4): the second file held one more workbook, the graph's overlay sheet.
// The overlay is a sheet the apply BUILT (`origin_overlay_source`); the live store gives it no workbook, but the parse's "orphan" repair derived one for
// it on every reopen. Real store, real serializer and parser: the saved text of the first, second and third save must hold the same workbooks.
import { beforeEach, describe, expect, it } from "vitest";

import { originOverlayDataset } from "./originOverlayFigure";
import { applyWorkbookMigration, deriveWorkbooks, isOverlaySheet, reconcileWorkbookRefs } from "./workbooks";
import type { Dataset } from "./types";
import { parseWorkspace, serializeWorkspace } from "./workspace";
import { useApp } from "../store/useApp";

const VIEWPORT = { width: 1280, height: 800 };
const book = (id: string, name: string): Dataset => ({
  id, name, workbookId: `wb-${id}`,
  data: { time: [0, 1], values: [[1, 2]], labels: ["y"], units: [""], metadata: { origin_book: name } },
});
const overlay = (): Dataset => originOverlayDataset("ov1", "XPS: Br 3d (overlay)", { time: [0, 1], values: [[1, 2]], labels: ["y"], units: [""], metadata: {} }, "fig-1", "fig-1");

const saveText = (): string => serializeWorkspace({ ...useApp.getState(), plotWindows: useApp.getState().windowsForSave() });
type Doc = { workbooks: { id: string; name: string }[]; datasets: { id: string; workbookId?: string }[] };
const doc = (text: string): Doc => JSON.parse(text) as Doc;
const reopen = (text: string): void => useApp.getState().loadWorkspace(parseWorkspace(text, VIEWPORT));

beforeEach(() => useApp.setState(useApp.getInitialState(), true));

describe("an imported project's overlay sheet across save, reopen, save", () => {
  it("holds the same workbooks and the same sheet content in every save", () => {
    const books = [book("b1", "Book1"), book("b2", "Book2")];
    useApp.setState({ datasets: [...books, overlay()], workbooks: books.map((b) => ({ id: b.workbookId!, name: b.name, originBook: b.name })) });
    const first = saveText();
    reopen(first);
    const second = saveText();
    reopen(second);
    const third = saveText();
    for (const t of [second, third]) {
      expect(doc(t).workbooks.map((w) => w.id)).toEqual(doc(first).workbooks.map((w) => w.id));
      expect(doc(t).datasets.map((d) => [d.id, d.workbookId])).toEqual(doc(first).datasets.map((d) => [d.id, d.workbookId]));
    }
    expect(doc(second).workbooks).toHaveLength(2); // the two books; the overlay is not a third
    expect(doc(second).datasets.find((d) => d.id === "ov1")?.workbookId).toBeUndefined();
    expect(useApp.getState().datasets.find((d) => d.id === "ov1")?.data.values).toEqual([[1, 2]]); // and still there, content intact
  });

  it("a book of the user's with no workbook is still given one (the repair itself is kept)", () => {
    const loose: Dataset = { id: "x", name: "x.csv", data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: {} } };
    const ws = parseWorkspace(JSON.stringify({ format: "quantized-workspace", version: 4, datasets: [loose], workbooks: [] }), VIEWPORT);
    expect(ws.workbooks).toHaveLength(1);
    expect(ws.datasets[0].workbookId).toBe(ws.workbooks[0].id);
  });
});

describe("the workbook repair leaves a built overlay sheet alone", () => {
  const ov = overlay();
  it("recognises it by its overlay source", () => {
    expect(isOverlaySheet(ov)).toBe(true);
    expect(isOverlaySheet(book("b1", "Book1"))).toBe(false);
  });
  it("reconcile derives nothing for it, and drops a dangling id it carries", () => {
    const r = reconcileWorkbookRefs([{ ...ov, workbookId: "gone" }], [], [], () => "w1");
    expect(r.workbooks).toEqual([]);
    expect(r.membership).toEqual({});
  });
  it("derive (the legacy v1 to v3 path) and the parse migration skip it too", () => {
    expect(deriveWorkbooks([ov], [], () => "w1").workbooks).toEqual([]);
    const datasets = [ov];
    expect(applyWorkbookMigration(datasets, [], [], []).workbooks).toEqual([]);
    expect(datasets[0].workbookId).toBeUndefined();
  });
});
