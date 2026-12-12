// U6: a text column (a "Group" or "Device" column of strings) takes is / is not / contains in the worksheet filter, and the ONE mask
// (`filteredOutSet`, which fits, exports and plots read) honours it. Persisted in the .dwk as a `cond` entry: gated at v11.
import { describe, expect, it } from "vitest";

import fixture from "./__fixtures__/workspace/filter-0.46.0.dwk.json";
import { CELL_MASK_KEY } from "./cellMask";
import { chipText, draftOf, entryOf, opsFor, OP_LABEL } from "./filterDraft";
import { failingRows } from "./filterEngine";
import { filterNeedsNewFile } from "./workspaceValueGates";
import { filteredOutSet } from "./rowstate";
import { featuresV046Rc3WouldDrop } from "./workspaceForwardCompatV11";
import { parseWorkspace, serializeWorkspace } from "./workspace";
import type { ColumnFilter, DataStruct, Dataset } from "./types";

const VIEWPORT = { width: 1600, height: 900 };
// "Device": a Text column (text cells live in the sidecar, the number is blank), one blank cell, one case difference.
const device = ["Alpha", "beta", "", "ALPHA", "Gamma"];
const data = (): DataStruct =>
  ({
    time: [0, 1, 2, 3, 4],
    values: device.map(() => [Number.NaN]),
    labels: ["Device"],
    units: [""],
    metadata: { [CELL_MASK_KEY]: { 0: device } },
  }) as unknown as DataStruct;
const sheet = (filter?: ColumnFilter[]): Dataset => ({ id: "d", name: "t.csv", data: data(), columnProps: { 0: { type: "text" } }, filter }) as unknown as Dataset;
const drop = (f: ColumnFilter[]) => [...filteredOutSet(sheet(f))].sort((a, b) => a - b);

describe("text column conditions: is / is not / contains", () => {
  it("offers is, is not and contains (and the other text tests) for a Text column", () => {
    const ops = opsFor(sheet(), 0);
    expect(ops).toEqual(expect.arrayContaining(["is", "isnt", "has"]));
    expect(ops).not.toContain(">");
    expect(OP_LABEL.isnt).toBe("is not");
  });

  it("is: exact, ignoring case; blank cells are never 'is'", () => {
    expect(drop([{ col: 0, kind: "cond", op: "is", text: "alpha" }])).toEqual([1, 2, 4]);
  });

  it("is not: exact, ignoring case; a blank cell is not that text, so it stays", () => {
    expect(drop([{ col: 0, kind: "cond", op: "isnt", text: "alpha" }])).toEqual([0, 3]);
    expect(drop([{ col: 0, kind: "cond", op: "isnt", text: "alph" }])).toEqual([]); // exact, not a prefix
  });

  it("contains: case-insensitive; blank cells fail it", () => {
    expect(drop([{ col: 0, kind: "cond", op: "has", text: "ALP" }])).toEqual([1, 2, 4]);
    expect(drop([{ col: 0, kind: "cond", op: "has", text: "a" }])).toEqual([2]);
  });

  it("an empty typed text is inert, never an empty sheet", () => {
    expect(drop([{ col: 0, kind: "cond", op: "isnt", text: "" }])).toEqual([]);
  });

  it("a Text and numbers column: a number cell is not the text, so 'is not' keeps it", () => {
    const d = { time: [0, 1, 2], values: [[7], [Number.NaN], [Number.NaN]], labels: ["m"], units: [""], metadata: { [CELL_MASK_KEY]: { 0: ["", "x", "y"] } } } as unknown as DataStruct;
    expect([...failingRows([{ col: 0, kind: "cond", op: "isnt", text: "x" }], d)]).toEqual([1]);
    expect([...failingRows([{ col: 0, kind: "cond", op: "is", text: "x" }], d)]).toEqual([0, 2]);
  });

  it("a category column: 'is not' is a live condition on the level label", () => {
    const c = { time: [0, 1, 2], values: [[0], [1], [2]], labels: ["g"], units: [""], metadata: {}, cat_levels: { 0: ["Lo", "Mid", "Hi"] } } as unknown as DataStruct;
    expect([...failingRows([{ col: 0, kind: "cond", op: "isnt", text: "mid" }], c)]).toEqual([1]);
  });

  it("combines with a group filter: groups are OR-ed", () => {
    expect(drop([{ col: 0, kind: "cond", op: "is", text: "beta" }, { col: 0, kind: "cond", op: "is", text: "gamma", g: 1 }])).toEqual([0, 2, 3]);
  });

  it("the typed draft writes the entry, and the entry reads back as words", () => {
    const ds = sheet();
    const r = entryOf(ds, { col: 0, op: "isnt", v1: " Beta ", v2: "" });
    expect(r).toEqual({ entry: { col: 0, kind: "cond", op: "isnt", text: "Beta" } });
    expect(draftOf(ds, { col: 0, kind: "cond", op: "isnt", text: "Beta" })).toEqual({ col: 0, op: "isnt", v1: "Beta", v2: "" });
    expect(chipText(ds, { col: 0, kind: "cond", op: "isnt", text: "Beta" })).toBe('Device is not "Beta"');
    expect(entryOf(ds, { col: 0, op: "isnt", v1: "", v2: "" })).toEqual({ error: "type a text" });
  });

  it("on a category column, 'is not' with a name that is no level is refused (like 'is')", () => {
    const ds = { id: "c", name: "c", data: { time: [0], values: [[0]], labels: ["g"], units: [""], metadata: {}, cat_levels: { 0: ["Lo"] } } } as unknown as Dataset;
    expect(entryOf(ds, { col: 0, op: "isnt", v1: "nope", v2: "" })).toEqual({ error: 'no level named "nope"' });
    expect(entryOf(ds, { col: 0, op: "isnt", v1: "lo", v2: "" })).toEqual({ entry: { col: 0, kind: "cond", op: "isnt", text: "lo" } });
  });
});

describe("a saved text condition in a .dwk", () => {
  const filter: ColumnFilter[] = [{ col: 0, kind: "cond", op: "isnt", text: "alpha" }];

  it("is a condition: gated at v11 (an older reader drops it and would keep rows the file drops)", () => {
    expect(filterNeedsNewFile(filter)).toBe(true);
  });

  it("round trips through serialize / parse with the same rows, written at version 11", () => {
    const base = parseWorkspace(JSON.stringify(fixture), VIEWPORT);
    const ws = parseWorkspace(serializeWorkspace({ ...base, datasets: [sheet(filter)] }), VIEWPORT);
    expect(ws.datasets[0].filter).toEqual(filter);
    expect([...filteredOutSet(ws.datasets[0])].sort()).toEqual([0, 3]);
    const out = JSON.parse(serializeWorkspace(ws)) as { version: number };
    expect(out.version).toBe(11);
    expect(featuresV046Rc3WouldDrop(out)).toEqual(["Dataset.filter=conditions"]);
  });
});
