// ONE rule for "is this entry used": the readers (`applicableFilter` + the engine) and the chip (`entryIssue`) must never disagree, for every
// kind of entry on every kind of column; and a test the bar writes is always one the readers use (a temperature column of 100, 200, 300 K
// is NOMINAL by inference: a range on it is not used, so the bar writes a condition there).
import { describe, expect, it } from "vitest";

import { CELL_MASK_KEY } from "./cellMask";
import { applicableFilter, kindFor } from "./datafilter";
import { entryOf, opsFor, type FilterDraft } from "./filterDraft";
import { entryIssue } from "./filterEngine";
import { channelModelingType } from "./modeling";
import { droppedRows } from "./rowstate";
import type { ColumnFilter, DataStruct, Dataset } from "./types";

const N = 24;
const time = Array.from({ length: N }, (_, i) => i);
const col = (f: (i: number) => number) => time.map(f);
const base = (c: number[], extra: Partial<DataStruct> = {}, more: Partial<Dataset> = {}): Dataset => ({
  id: "d", name: "d",
  data: { time, values: c.map((v) => [v]), labels: ["c"], units: [""], metadata: {}, ...extra },
  ...more,
});

const SHEETS: Record<string, Dataset> = {
  continuous: base(col((i) => i * 1.5)),
  "nominal by inference (100/200/300 K)": base(col((i) => [100, 200, 300][i % 3])),
  "nominal by override": base(col((i) => i * 1.5), {}, { channelTypes: { 0: "nominal" } }),
  "continuous by override on distinct-few values": base(col((i) => [100, 200, 300][i % 3]), {}, { channelTypes: { 0: "continuous" } }),
  "category (level table)": base(col((i) => i % 3), { cat_levels: { 0: ["Lo", "Mid", "Hi"] } }),
  "category overridden to continuous": base(col((i) => i % 3), { cat_levels: { 0: ["Lo", "Mid", "Hi"] } }, { channelTypes: { 0: "continuous" } }),
  "text and numbers": base(col((i) => (i % 4 === 0 ? Number.NaN : i))),
};
(SHEETS["text and numbers"].data.metadata as Record<string, unknown>)[CELL_MASK_KEY] = { 0: time.map((i) => (i % 4 === 0 ? "xray" : "")) };

/** Entries that drop at least one row where they apply. */
const ENTRIES: ColumnFilter[] = [
  { col: 0, kind: "range", min: 150 },
  { col: 0, kind: "range", min: 0.5, max: 2 },
  { col: 0, kind: "set", values: [0] },
  { col: 0, kind: "cond", op: "gt", a: 1 },
  { col: 0, kind: "cond", op: "lt", a: 1.5 },
  { col: 0, kind: "cond", op: "ne", a: 200 },
  { col: 0, kind: "cond", op: "ge", a: 200 },
  { col: 0, kind: "cond", op: "le", a: 1 },
  { col: 0, kind: "cond", op: "eq", a: 200 },
  { col: 0, kind: "cond", op: "btw", a: 150, b: 250 },
  { col: 0, kind: "cond", op: "empty" },
  { col: 0, kind: "cond", op: "full" },
  { col: 0, kind: "cond", op: "is", text: "mid" },
  { col: 0, kind: "cond", op: "has", text: "ra" },
  { col: 0, kind: "cond", op: "starts", text: "hi" },
  { col: 0, kind: "cond", op: "in", texts: ["lo", "hi"] },
  { col: 5, kind: "range", min: 1 }, // a column that is not there
];

describe("an entry is used exactly when its chip says so", () => {
  for (const [name, sheet] of Object.entries(SHEETS)) {
    it(`${name}: ${channelModelingType(sheet, 0)}`, () => {
      for (const f of ENTRIES) {
        const ds = { ...sheet, filter: [f] };
        const drops = droppedRows(ds).size > 0;
        const kept = applicableFilter(ds).includes(f);
        const issue = entryIssue(ds, f);
        if (f.kind !== "cond") expect(kept, JSON.stringify(f)).toBe(issue === null); // range and set: the one reader rule
        if (f.col === 5) expect(issue).toBeTruthy();
        // what the readers do and what the chip says: a used entry that can drop rows here drops some; an unused one drops none
        if (issue !== null) expect(drops, `${JSON.stringify(f)} is flagged "${issue}" but drops rows`).toBe(false);
        else if (f.kind === "range" || f.kind === "set") expect(kept).toBe(true);
      }
    });
  }

  it("a flagged range on a nominal column drops nothing and says what to do", () => {
    const ds: Dataset = { ...SHEETS["nominal by inference (100/200/300 K)"], filter: [{ col: 0, kind: "range", min: 200 }] };
    expect(kindFor(ds, 0)).toBe("set");
    expect(droppedRows(ds).size).toBe(0);
    expect(entryIssue(ds, ds.filter![0])).toMatch(/nominal column now.*set its type back to Continuous/);
  });
});

describe("what the bar writes is always used", () => {
  const OPS: FilterDraft["op"][] = ["=", ">=", "<=", "between", ">", "<", "!="];
  for (const name of ["continuous", "nominal by inference (100/200/300 K)", "nominal by override", "continuous by override on distinct-few values"]) {
    it(`${name}: every number test`, () => {
      const sheet = SHEETS[name];
      for (const op of OPS) {
        const r = entryOf(sheet, { col: 0, op, v1: name.startsWith("nominal by inf") || name.startsWith("continuous by") ? "200" : "6", v2: name.startsWith("nominal by inf") || name.startsWith("continuous by") ? "300" : "18" });
        if (!("entry" in r)) throw new Error(r.error);
        const ds = { ...sheet, filter: [r.entry] };
        expect(entryIssue(ds, r.entry), `${op}`).toBeNull();
        expect(droppedRows(ds).size, `${op} drops rows`).toBeGreaterThan(0);
        expect(applicableFilter(ds)).toContain(r.entry);
      }
    });
  }
  it("is / is one of on a category column: a level set while it is a category, text tests when it is overridden", () => {
    const cat = SHEETS["category (level table)"];
    const set = entryOf(cat, { col: 0, op: "in", v1: "lo, hi", v2: "" });
    expect(set).toEqual({ entry: { col: 0, kind: "set", values: [0, 2] } });
    const over = SHEETS["category overridden to continuous"];
    const cond = entryOf(over, { col: 0, op: "in", v1: "lo, hi", v2: "" });
    if (!("entry" in cond)) throw new Error(cond.error);
    expect(cond.entry).toEqual({ col: 0, kind: "cond", op: "in", texts: ["lo", "hi"] });
    const ds = { ...over, filter: [cond.entry] };
    expect(entryIssue(ds, cond.entry)).toBeNull();
    expect(droppedRows(ds).size).toBe(8); // the Mid rows
  });
  it("a complex column takes number tests, on its real part", () => {
    const sheet = base(col((i) => i * 1.5), {}, { columnProps: { 0: { type: "complex" } } });
    expect(opsFor(sheet, 0)).toContain("between");
    const r = entryOf(sheet, { col: 0, op: ">=", v1: "6", v2: "" });
    if (!("entry" in r)) throw new Error(r.error);
    expect(entryIssue(sheet, r.entry)).toBeNull();
    expect(droppedRows({ ...sheet, filter: [r.entry] }).size).toBe(4); // Re(Z) = 0, 1.5, 3, 4.5
  });
});
