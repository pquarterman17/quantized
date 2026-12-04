import { describe, expect, it } from "vitest";

import type { DataStruct } from "../../../lib/types";
import { defaultPieLabels, defaultPieValue, pieLabelAt, pieLabelColumns, pieValueColumns, textColumnKey } from "./pieLabels";

const base = (over: Partial<DataStruct> & { metadata?: Record<string, unknown> }): DataStruct => ({
  time: [1, 2, 3, 4], values: [[69, 3], [45, 5], [18, 8], [2, 1]], labels: ["amount", "other"], units: ["", ""], metadata: {}, ...over,
});
const all = (d: DataStruct, col: number) => d.time.map((_, r) => pieLabelAt(d, col, r));

describe("the names of the slices", () => {
  it("an Origin text X gives its text", () => {
    const d = base({ metadata: { x_category_labels: ["alpha", "beta", "gamma", "delta"] } });
    expect(all(d, -1)).toEqual(["alpha", "beta", "gamma", "delta"]);
    expect(defaultPieLabels(d)).toBe(-1);
  });
  it("a categorical channel gives its level text, never its code", () => {
    const d = base({ labels: ["amount", "other", "soil"], values: [[69, 3, 0], [45, 5, 1], [18, 8, 2], [2, 1, 3]], cat_levels: { 2: ["alpha", "beta", "gamma", "delta"] }, metadata: { x_column_name: "Sample Index" } });
    expect(all(d, 2)).toEqual(["alpha", "beta", "gamma", "delta"]);
    expect(defaultPieLabels(d)).toBe(2);
    expect(defaultPieValue(d)).toBe(0);
    expect(pieValueColumns(d).map((c) => c.label)).toEqual(["Sample Index", "amount", "other"]); // a category is no ring
  });
  it("a text column kept beside the channels gives its text, and is offered by name", () => {
    const d = base({ labels: ["amount"], values: [[69], [45], [18], [2]], metadata: { x_column_name: "run", text_columns: { soil: ["alpha", "beta", "gamma", "beta"] } } });
    expect(all(d, textColumnKey(0))).toEqual(["alpha", "beta", "gamma", "beta"]);
    expect(pieLabelColumns(d).map((c) => [c.index, c.label])).toEqual([[-1, "run"], [0, "amount"], [-2, "soil"]]);
    expect(defaultPieLabels(d)).toBe(-2);
  });
  it("a Origin text column of the .opj shape (origin_text_columns) reads the same way", () => {
    const d = base({ metadata: { origin_text_columns: { C: ["a", "b", "c", "d"] } } });
    expect(all(d, -2)).toEqual(["a", "b", "c", "d"]);
  });
  it("only numbers: the row numbers as the sheet shows its X", () => {
    const d = base({ metadata: { x_column_name: "run" } });
    expect(all(d, -1)).toEqual(["1", "2", "3", "4"]);
    expect(defaultPieLabels(d)).toBe(-1);
  });
  it("a date X gives the date as the sheet shows it", () => {
    const t = Date.UTC(2026, 0, 5) / 1000;
    const d = base({ time: [t, t + 86400, t + 2 * 86400, t + 3 * 86400], metadata: { time_is_datetime: true } });
    const names = all(d, -1);
    expect(names[0]).toMatch(/2026/);
    expect(new Set(names).size).toBe(4);
  });
  it("a number column gives the number in the column's own format", () => {
    const d = base({});
    expect(pieLabelAt(d, 0, 0, { 0: { format: { kind: "decimal", digits: 2 } } })).toBe("69.00");
  });
  it("an empty name is the row number", () => {
    const d = base({ metadata: { text_columns: { soil: ["alpha", "", "  ", "nan"] } } });
    expect(all(d, -2)).toEqual(["alpha", "row 2", "row 3", "row 4"]);
  });
});
