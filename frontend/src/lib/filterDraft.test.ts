import { describe, expect, it } from "vitest";

import { addEntry, removeEntry, replaceEntry, toggleEntry } from "./filterEdit";
import { chipText, draftOf, entryOf, type FilterDraft, opsFor } from "./filterDraft";
import type { ColumnFilter, Dataset } from "./types";

const ds = {
  id: "d",
  name: "s",
  data: {
    time: [0, 1, 2],
    values: [[1, 0, 1767225600], [2, 1, 1769904000], [3, 2, 1772323200]],
    labels: ["num", "grp", "when"],
    units: ["", "", ""],
    metadata: {},
    cat_levels: { 1: ["Lo", "Mid", "Hi"] },
  },
  columnProps: { 2: { format: { kind: "date", digits: 0, pattern: "YYYY-MM-DD" } } },
} as unknown as Dataset;

const read = (d: Partial<FilterDraft>) => entryOf(ds, { col: 0, op: ">=", v1: "5", v2: "", ...d });

describe("what a typed condition is saved as", () => {
  it("a bound the old window had is the old predicate (v0.46.0 opens it)", () => {
    expect(read({ op: ">=" })).toEqual({ entry: { col: 0, kind: "range", min: 5 } });
    expect(read({ op: "<=" })).toEqual({ entry: { col: 0, kind: "range", max: 5 } });
    expect(read({ op: "=" })).toEqual({ entry: { col: 0, kind: "range", min: 5, max: 5 } });
    expect(read({ op: "between", v1: "9", v2: "2" })).toEqual({ entry: { col: 0, kind: "range", min: 2, max: 9 } });
  });
  it("what it did not have is a condition", () => {
    expect(read({ op: ">" })).toEqual({ entry: { col: 0, kind: "cond", op: "gt", a: 5 } });
    expect(read({ op: "<" })).toEqual({ entry: { col: 0, kind: "cond", op: "lt", a: 5 } });
    expect(read({ op: "!=" })).toEqual({ entry: { col: 0, kind: "cond", op: "ne", a: 5 } });
    expect(read({ op: "empty" })).toEqual({ entry: { col: 0, kind: "cond", op: "empty" } });
  });
  it("is / is one of on a category column are a level set; contains and begins with are live conditions", () => {
    expect(entryOf(ds, { col: 1, op: "in", v1: "hi, LO", v2: "" })).toEqual({ entry: { col: 1, kind: "set", values: [0, 2] } });
    expect(entryOf(ds, { col: 1, op: "is", v1: "nope", v2: "" })).toEqual({ error: 'no level named "nope"' });
    expect(entryOf(ds, { col: 1, op: "has", v1: "i", v2: "" })).toEqual({ entry: { col: 1, kind: "cond", op: "has", text: "i" } });
  });
  it("dates are read as dates, in the column's pattern or ISO", () => {
    expect(entryOf(ds, { col: 2, op: ">=", v1: "2026-02-01", v2: "" })).toEqual({ entry: { col: 2, kind: "range", min: 1769904000 } });
    expect(entryOf(ds, { col: 2, op: ">", v1: "31.02.2026", v2: "" })).toHaveProperty("error");
  });
  it("refuses what cannot be read, and a test the column does not take", () => {
    expect(read({ v1: "" })).toEqual({ error: "type a value" });
    expect(read({ v1: "abc" })).toEqual({ error: '"abc" is not a number' });
    expect(read({ op: "has", v1: "x" })).toEqual({ error: "that test does not apply to this column" });
    expect(opsFor(ds, 1)).not.toContain(">");
  });
  it("an entry opens in the editor as what was typed, and reads as words", () => {
    const f: ColumnFilter = { col: 0, kind: "range", min: 2, max: 9 };
    expect(draftOf(ds, f)).toEqual({ col: 0, op: "between", v1: "2", v2: "9" });
    expect(chipText(ds, f)).toBe("num between 2 and 9");
    expect(chipText(ds, { col: 1, kind: "set", values: [0, 2] })).toBe("grp is one of Lo, Hi");
    expect(chipText(ds, { col: 0, kind: "cond", op: "gt", a: 5 })).toBe("num > 5");
    expect(chipText(ds, { col: 2, kind: "range", min: 1769904000 })).toBe("when ≥ 2026-02-01");
  });
});

describe("edits of the entry list", () => {
  const a: ColumnFilter = { col: 0, kind: "range", min: 1 };
  const b: ColumnFilter = { col: 1, kind: "set", values: [0] };
  it("'and' joins the last group, 'or' starts one; a group stays together", () => {
    const one = addEntry([], a, "or");
    const two = addEntry(one, b, "or");
    expect(two.map((f) => f.g ?? 0)).toEqual([0, 1]);
    const three = addEntry(two, { col: 2, kind: "cond", op: "empty" }, "and");
    expect(three.map((f) => f.g ?? 0)).toEqual([0, 1, 1]);
  });
  it("replace keeps the group and the switch; toggle and remove touch one entry", () => {
    const list = [a, { ...b, g: 1, off: true as const }];
    expect(replaceEntry(list, 1, { col: 1, kind: "set", values: [2] })[1]).toEqual({ col: 1, kind: "set", values: [2], g: 1, off: true });
    expect(toggleEntry(list, 1)[1]).toEqual({ ...b, g: 1 });
    expect(toggleEntry(list, 0)[0]).toEqual({ ...a, off: true });
    expect(removeEntry(list, 0)).toEqual([list[1]]);
  });
});
