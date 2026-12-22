// The transforms that read a sheet's cells (reshape, merge, clean) never carry a SIMS element's FILLED rows as measurements:
// the filled cells are left blank in what they write, and the review says so. Counts are of finite cells in the result, written
// out by hand from test/simsFixture.ts: N has 7 measured depths and 12 rows with a value (5 only filled), O 7 and 14 (7 only filled), so a sheet
// read whole has 26 finite cells and one read by measured depths 14.

import { describe, expect, it } from "vitest";

import { sims } from "../test/simsFixture";
import { analysisData } from "./rowstate";
import { computeResampleRanged } from "./transformResample";
import { computeTransform, rowsOf, type TransformParams } from "./transformRun";

const finiteCells = (values: number[][]): number => values.flat().filter((v) => Number.isFinite(v)).length;
const run = (p: TransformParams, ds = sims(), others = [] as ReturnType<typeof sims>[]) => computeTransform(p, ds, others);

describe("transforms of a SIMS sheet", () => {
  it("transpose writes the 14 measured values, not the 26 cells that had a number", async () => {
    expect(finiteCells((await run({ op: "transpose" }, sims(false))).data.values)).toBe(26); // no record: every row is a point
    const out = await run({ op: "transpose" });
    expect(finiteCells(out.data.values)).toBe(14);
    expect(out.preview.warnings[0]).toMatchObject({ code: "filled-blank", info: true, columns: ["N", "O"] });
  });

  it("stack columns writes 14 values in its value column, not 26", async () => {
    const p: TransformParams = { op: "stack", channels: [0, 1] };
    const value = (out: Awaited<ReturnType<typeof run>>) => out.data.values.map((row) => row[row.length - 1]).filter(Number.isFinite);
    expect(value(await run(p, sims(false)))).toHaveLength(26);
    expect(value(await run(p))).toHaveLength(14);
  });

  it("standardizes N by the mean and sample SD of its seven measured values", async () => {
    const out = await run({ op: "standardize", method: "zscore", channels: [0] });
    const z = out.data.values.map((row) => row[0]).filter(Number.isFinite);
    // measured values (1e18): .2 1 6 9 4 1 .5 -> mean 3.1, sample SD sqrt(68.02 / 6) = 3.36704
    expect(z).toHaveLength(7);
    expect(z[0]).toBeCloseTo((0.2 - 3.1) / Math.sqrt(68.02 / 6), 9);
    expect(z[3]).toBeCloseTo((9 - 3.1) / Math.sqrt(68.02 / 6), 9);
  });

  it("fills a gap from the measured points on either side, and the record of the filled rows travels with it", async () => {
    const out = await run({ op: "fillmissing", method: "linear", channels: [0] });
    const n = out.data.values.map((row) => row[0]);
    expect(n[3]).toBeCloseTo(1e18 + ((6e18 - 1e18) * (1.7 - 1)) / (2.5 - 1), 3); // depth 1.7, between 1 and 2.5
    expect(out.data.metadata?.sims_own_depths).toBeDefined(); // depth 1.7 is still only filled in what it writes
  });

  it("is the very same rows as before on an ordinary sheet, with no note", async () => {
    const plain = sims(false);
    expect(rowsOf(plain)).toBe(analysisData(plain));
    expect((await run({ op: "transpose" }, plain)).preview.warnings.some((w) => w.code === "filled-blank")).toBe(false);
  });

  it("still refuses to resample a SIMS element, which would read every row", async () => {
    const p = { op: "resample", mode: "step", step: 1, method: "linear", outOfRange: "nan", sortUnsorted: false } as never;
    await expect(computeResampleRanged(p, sims(), null)).rejects.toThrow(/measured at depths of its own/);
  });
});

describe("stack columns (the worksheet command) on a SIMS sheet", () => {
  it("writes the 14 measured values with the empty cells skipped, not the 26 cells that had a number", async () => {
    const { useApp } = await import("../store/useApp");
    const { runUnpivot } = await import("../store/pivotRun");
    useApp.setState({ datasets: [sims()], activeId: "sims" });
    expect(runUnpivot("sims", [0, 1], true)).toMatchObject({ ok: true });
    const out = useApp.getState().datasets.find((d) => d.id !== "sims")!;
    expect(out.data.values.map((row) => row[row.length - 1]).filter(Number.isFinite)).toHaveLength(14);
  });
});

describe("text to columns on a SIMS sheet", () => {
  it("keeps every cell, the depths and the record, so the filled rows stay named in the sheet it writes", async () => {
    const { textToColumnsData } = await import("./textToColumns");
    const { measuredRows } = await import("./measuredRows");
    const base = sims().data;
    const cells = base.time.map((_x, i) => `${i},a`);
    const d = { ...base, metadata: { ...base.metadata, origin_text_columns: { Note: cells } } };
    const out = textToColumnsData(d, cells, "Note", "Note", "origin_text_columns", { delimiter: "comma" }).data;
    expect(out.time).toEqual(d.time);
    expect(out.values.map((row) => row.slice(0, 2))).toEqual(d.values);
    expect([...measuredRows(out)!.keys()]).toEqual([0, 1]);
  });
});
