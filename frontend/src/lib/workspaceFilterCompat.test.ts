// The worksheet filter (conditions, switched-off entries, groups) against files of the released v0.46.0.
//
// `__fixtures__/workspace/filter-0.46.0.dwk.json` was written by v0.46.0's OWN `serializeWorkspace` (a `git archive v0.46.0`
// copy of `frontend/src`; `savedAt` pinned): sheet "run-a.csv" has the filter [Field 15..35, x <= 2], sheet "run-b.xy" a level set
// on a category column. MEASURED with that copy's `parseWorkspace` on a version-10 file holding what this build writes only at
// version 11: a condition (`kind: "cond"`) is dropped (the sheet then keeps every row), a switched-off range (`off`) is applied
// (`off` is not a listed key), and two groups read as one AND (`g` is dropped). A version-11 file is refused outright
// ("unsupported workspace version: 11"). So those three need the v11 rung, and nothing else does.
import { describe, expect, it, vi } from "vitest";

import fixture from "./__fixtures__/workspace/filter-0.46.0.dwk.json";
import { droppedRows } from "./rowstate";
import { featuresV046Rc3WouldDrop } from "./workspaceForwardCompatV11";
import { parseWorkspace, serializeWorkspace } from "./workspace";
import { FILTER_CONDITIONS } from "./workspaceValueGates";
import type { ColumnFilter } from "./types";

const VIEWPORT = { width: 1600, height: 900 };
const text = JSON.stringify(fixture);
const written = (filters: [ColumnFilter[] | undefined, ColumnFilter[] | undefined]) => {
  const ws = parseWorkspace(text, VIEWPORT);
  ws.datasets = ws.datasets.map((d, i) => ({ ...d, filter: filters[i] }));
  return JSON.parse(serializeWorkspace(ws)) as { version: number; datasets: { filter?: ColumnFilter[] }[] };
};
const rows = (ws: ReturnType<typeof parseWorkspace>, i: number) => [...droppedRows(ws.datasets[i])].sort((a, b) => a - b);

describe("a filter written by v0.46.0", () => {
  it("opens with exactly the same rows", () => {
    const ws = parseWorkspace(text, VIEWPORT);
    expect(ws.datasets[0].filter).toEqual(fixture.datasets[0].filter);
    expect(ws.datasets[1].filter).toEqual(fixture.datasets[1].filter);
    expect(rows(ws, 0)).toEqual([0, 3]); // Field 10 and 40 are outside 15..35; x = 3 is past 2
    expect(rows(ws, 1)).toEqual([1]); // the level "mid" is not in the set {lo, hi}
  });

  it("is written back in the same form and at the same version", () => {
    const out = JSON.parse(serializeWorkspace(parseWorkspace(text, VIEWPORT))) as { version: number; datasets: { filter?: unknown }[] };
    expect(out.version).toBe(fixture.version);
    expect(out.datasets.map((d) => d.filter)).toEqual(fixture.datasets.map((d) => d.filter));
  });

  it("a filter the old window could write stays in the old form, even when the bar put it in a group", () => {
    const out = written([[{ col: 0, kind: "range", min: 15, g: 3 }, { col: -1, kind: "range", max: 2, g: 3 }], undefined]);
    expect(out.version).toBe(fixture.version);
    expect(out.datasets[0].filter).toEqual([{ col: 0, kind: "range", min: 15 }, { col: -1, kind: "range", max: 2 }]);
  });
});

describe("what v0.46.0 would misread is written at version 11", () => {
  const cases: [string, ColumnFilter[], string][] = [
    ["a condition", [{ col: 0, kind: "cond", op: "gt", a: 15 }], "dropped: every row stays"],
    ["a switched-off entry", [{ col: 0, kind: "range", min: 15, off: true }], "applied: rows go that the file keeps"],
    ["two groups", [{ col: 0, kind: "range", min: 35 }, { col: 0, kind: "range", max: 15, g: 1 }], "read as AND: no row stays"],
  ];
  for (const [name, filter, why] of cases) {
    it(`${name} (v0.46.0: ${why})`, () => {
      const out = written([filter, undefined]);
      expect(out.version).toBe(11);
      expect(out.datasets[0].filter).toEqual(filter);
      expect(featuresV046Rc3WouldDrop(out)).toEqual([FILTER_CONDITIONS]);
    });
  }

  it("round-trips: the same entries, the same rows, and every old entry of the file untouched", () => {
    const filter: ColumnFilter[] = [
      { col: 0, kind: "cond", op: "gt", a: 15 },
      { col: 0, kind: "cond", op: "lt", a: 35, off: true },
      { col: -1, kind: "range", min: 3, g: 1 },
    ];
    const ws = parseWorkspace(JSON.stringify(written([filter, fixture.datasets[1].filter as ColumnFilter[]])), VIEWPORT);
    expect(ws.datasets[0].filter).toEqual([{ col: 0, kind: "cond", op: "gt", a: 15 }, { col: 0, kind: "cond", op: "lt", a: 35, off: true }, { col: -1, kind: "range", min: 3, g: 1 }]);
    expect(rows(ws, 0)).toEqual([0]); // group 0: Field > 15 keeps rows 1..3 (the off entry says nothing); group 1: x >= 3 keeps row 3
  });

  it("a condition that cannot be read is dropped on open, never half-read", () => {
    const bad = written([[{ col: 0, kind: "cond", op: "gt", a: 15 }], undefined]);
    (bad.datasets[0].filter as unknown[]).push({ col: 0, kind: "cond", op: "gt" }, { col: 0, kind: "cond", op: "bogus", a: 1 }, { col: 9, kind: "cond", op: "empty" }, { col: 0, kind: "cond", op: "is", text: "" });
    const ws = parseWorkspace(JSON.stringify(bad), VIEWPORT);
    expect(ws.datasets[0].filter).toEqual([{ col: 0, kind: "cond", op: "gt", a: 15 }]);
  });
});

describe("the graph path finds the engine when a project with conditions is opened", () => {
  it("loading the codec registers it (no condition is ever read before its engine)", async () => {
    vi.resetModules();
    const { slot } = await import("./filterEngineSlot");
    expect(slot.engine).toBeNull();
    await import("./workspace");
    expect(slot.engine).not.toBeNull();
  });

  it("the picked-file path loads it beside the missing-value sweep, before the worker's result is used", async () => {
    vi.resetModules();
    const { slot } = await import("./filterEngineSlot");
    expect(slot.engine).toBeNull();
    const { openPickedFile } = await import("./openWorkspaceRun");
    const file = new File(["not a project"], "x.dwk");
    await openPickedFile("t" as never, "Open", "opening", () => undefined, file, VIEWPORT).catch(() => null);
    expect(slot.engine).not.toBeNull();
  });
});

describe("no condition is ever read without its engine", () => {
  const sheetWithCondition = { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["a"], units: [""], metadata: {} };

  it("a reader that somehow finds no engine fails CLOSED (every row dropped), never 'drops nothing'", async () => {
    vi.resetModules();
    const { filteredOutRows } = await import("./datafilter");
    const { slot } = await import("./filterEngineSlot");
    expect(slot.engine).toBeNull();
    expect([...filteredOutRows([{ col: 0, kind: "cond", op: "gt", a: 1 }], sheetWithCondition)]).toEqual([0, 1, 2]);
    expect([...filteredOutRows([{ col: 0, kind: "range", min: 2 }], sheetWithCondition)]).toEqual([0]); // the old window's predicates need no engine
  });

  // Every way a saved filter reaches a sheet (checked one by one): each loads the codec chunk or the worker path's engine import first.
  const entry: [string, () => Promise<unknown>][] = [
    ["the codec (autosave recovery, desktop double-click and Open recent, native open, append project, late restore)", async () => (await import("./workspaceCodecLazy")).workspaceCodec()],
    ["a book transfer (append from another project)", () => import("./workbookTransfer")],
  ];
  for (const [name, load] of entry) {
    it(`registers the engine: ${name}`, async () => {
      vi.resetModules();
      const { slot } = await import("./filterEngineSlot");
      expect(slot.engine).toBeNull();
      await load();
      expect(slot.engine).not.toBeNull();
    });
  }
});
