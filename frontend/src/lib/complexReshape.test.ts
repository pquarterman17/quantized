// Complex values through join, stack, unstack and transpose (audit 3.1 items 1-2; contract in lib/complexReshape.ts).
// The specimen has nonzero phase in all four quadrants, a repeated join key on both sides, cells missing in one part
// and in both, and mixed units. Every expectation below is written out by hand from the source arrays (never read back
// from the code under test); the phase is checked against Math.atan2 of those hand-written parts.

import { beforeEach, describe, expect, it } from "vitest";

import { worksheetTableWire } from "../components/Stage/worksheet/worksheetTable";
import { commitTransformOutput } from "../store/commitTransformOutput";
import { useApp } from "../store/useApp";
import { complexPart, imagColumn, readComplex, withComplexCells } from "./complexColumn";
import { complexChannels } from "./complexReshape";
import { computeTransform, type TransformParams } from "./transformRun";
import { analyzeStack, analyzeTranspose } from "./transformWarnings";
import type { DataStruct, Dataset } from "./types";
import { workspaceCodec } from "./workspaceCodecLazy";
import { stackWorksheet, transposeWorksheet, unstackWorksheet } from "./worksheetTransforms";

const NaN_ = Number.NaN;

/** Rows given as columns: `cols[c]` = [re[], im[]] for a complex channel, or re[] for a real one. */
function sheet(id: string, time: number[], labels: string[], units: string[], cols: (number[] | [number[], (number | null)[]])[]): Dataset {
  const imag: Record<number, (number | null)[]> = {};
  const re = cols.map((c, i) => {
    if (Array.isArray(c[0])) {
      imag[i] = (c as [number[], (number | null)[]])[1];
      return (c as [number[], (number | null)[]])[0];
    }
    return c as number[];
  });
  const props: NonNullable<Dataset["columnProps"]> = {};
  Object.keys(imag).forEach((i) => { props[Number(i)] = { type: "complex" }; });
  const data: DataStruct = {
    time, values: time.map((_, r) => re.map((c) => c[r])), labels, units,
    metadata: Object.keys(imag).length ? { __quantized_imaginary: imag } : {},
  };
  return { id, name: id, data, ...(Object.keys(props).length ? { columnProps: props } : {}) };
}

// Left: key X has a repeat (2); Z1 covers all four quadrants (3+4i, -3+4i, -3-4i, 3-4i); row 4 of Z2 has a missing imaginary
// part (a half cell), row 5 of Z1 is missing in both parts; the three columns have three units.
const L = () => sheet("L", [1, 2, 2, 3, 4, 5], ["Re(Z1)", "T", "Re(Z2)"], ["ohm", "K", "S"], [
  [[3, -3, 9, -3, 3, NaN_], [4, 4, 9, -4, -4, null]],
  [10, 20, 21, 30, 40, 50],
  [[1, -2, -2, -1, 2, 1], [-1, 1, 2, 1, null, -2]],
]);
// Right: key 3 repeats; W's row 3 has a real part and no imaginary part.
const R = () => sheet("R", [2, 3, 3, 4, 6], ["Re(W)", "U"], ["V", "A"], [
  [[-1, -5, 7, 2, 1], [2, -1, 7, null, 1]],
  [100, 200, 201, 400, 600],
]);

const run = async (p: TransformParams, primary: Dataset, others: Dataset[] = []) => computeTransform(p, primary, others);
const phase = (re: number, im: number) => (Math.atan2(im, re) * 180) / Math.PI;
const joinP = (extra: Partial<Extract<TransformParams, { op: "join" }>> = {}): TransformParams => ({ op: "join", leftKey: -1, rightKey: -1, mode: "full", keyMode: "text", with: { id: "R", name: "R" }, ...extra });

describe("join", () => {
  it("carries both parts of every matched row; a repeated key keeps its first row's pair; a half cell is missing", async () => {
    const out = await run(joinP(), L(), [R()]);
    const d = out.data;
    expect(d.time).toEqual([1, 2, 3, 4, 5, 6]);
    expect(d.labels).toEqual(["Re(Z1)", "T", "Re(Z2)", "Re(W)", "U"]);
    expect(d.units).toEqual(["ohm", "K", "S", "V", "A"]); // the imaginary part shares its channel's unit
    expect(complexChannels(d)).toEqual([0, 2, 3]);
    expect(out.data.values.map((r) => r[0])).toEqual([3, -3, -3, 3, NaN_, NaN_]);
    expect(imagColumn(d, 0)).toEqual([4, 4, -4, -4, null, null]); // key 2 -> left row 1 (-3+4i), not the repeat (9+9i)
    expect(d.values.map((r) => r[1])).toEqual([10, 20, 30, 40, 50, NaN_]); // the real column rides the same rows
    expect(d.values.map((r) => r[2])).toEqual([1, -2, -1, NaN_, 1, NaN_]);
    expect(imagColumn(d, 2)).toEqual([-1, 1, 1, null, -2, null]); // key 4: the half cell is missing in BOTH parts
    expect(d.values.map((r) => r[3])).toEqual([NaN_, -1, -5, NaN_, NaN_, 1]); // key 3 -> right row 1 (-5-1i), not (7+7i)
    expect(imagColumn(d, 3)).toEqual([null, 2, -1, null, null, 1]);
    expect(d.values.map((r) => r[4])).toEqual([NaN_, 100, 200, 400, NaN_, 600]);
    expect(out.datasetPatch?.columnProps).toEqual({ 0: { type: "complex" }, 2: { type: "complex" }, 3: { type: "complex" } });
  });

  it("the phase after the join is the phase of the hand-written parts, in all four quadrants", async () => {
    const { data } = await run(joinP(), L(), [R()]);
    const deg = complexPart(data, 0, "deg");
    [[3, 4], [-3, 4], [-3, -4], [3, -4]].forEach(([re, im], k) => expect(deg[k]).toBeCloseTo(phase(re, im), 12));
    expect(deg[4]).toBeNaN();
    expect(complexPart(data, 3, "abs")[2]).toBeCloseTo(Math.hypot(-5, -1), 12);
  });

  it("a name that collides with the left keeps its base readable: Re(Right: Z1)", async () => {
    const right = sheet("R", [2], ["Re(Z1)"], ["V"], [[[5], [6]]]);
    const { data } = await run(joinP({ mode: "inner" }), L(), [right]);
    expect(data.labels.at(-1)).toBe("Re(Right: Z1)");
    expect(data.values[0].at(-1)).toBe(5);
    expect(imagColumn(data, 3)).toEqual([6]);
  });

  it("a complex column carries into an inner join with the real key only; the result is typed complex", async () => {
    const { data, datasetPatch } = await run(joinP({ mode: "inner" }), L(), [R()]);
    expect(data.time).toEqual([2, 3, 4]);
    expect(imagColumn(data, 0)).toEqual([4, -4, -4]);
    expect(datasetPatch?.columnProps?.[3]?.type).toBe("complex");
  });
});

describe("stack", () => {
  it("repeats each source row once per channel and carries both parts; the Source column says which", () => {
    const l = L().data;
    const out = stackWorksheet(l, [0, 2]);
    // Hand-written: row r gives [Z1 r, Z2 r]; Z2's half cell (row 4) and Z1's empty cell (row 5) are missing as a whole.
    const re = [3, 1, -3, -2, 9, -2, -3, -1, 3, NaN_, NaN_, 1];
    const im = [4, -1, 4, 1, 9, 2, -4, 1, -4, null, null, -2];
    expect(out.values.map((r) => r[1])).toEqual(re);
    expect(imagColumn(out, 1)).toEqual(im);
    expect(out.values.map((r) => r[0])).toEqual([0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2]);
    expect(out.labels).toEqual(["Source channel", "Re(Value)"]);
    expect((out.metadata.origin_text_columns as { Source: string[] }).Source.slice(0, 2)).toEqual(["Re(Z1)", "Re(Z2)"]);
    expect(out.time).toEqual([1, 1, 2, 2, 2, 2, 3, 3, 4, 4, 5, 5]);
    re.forEach((r, k) => { if (Number.isFinite(r)) expect(complexPart(out, 1, "deg")[k]).toBeCloseTo(phase(r, im[k] as number), 12); });
  });

  it("stacking only real channels is unchanged: no sidecar", () => {
    const out = stackWorksheet(L().data, [1]);
    expect(out.labels[1]).toBe("Value");
    expect(complexChannels(out)).toEqual([]);
  });
});

describe("unstack", () => {
  const U = () => sheet("U", [1, 1, 2, 2, 2, 3], ["cat", "Re(V)"], ["", "mV"], [
    [0, 1, 0, 0, 1, 1],
    [[1, 2, 1, 3, 4, 5], [1, -2, 1, -5, null, 6]],
  ]);
  it("mean is the mean of each part over the same rows; a half cell does not contribute", () => {
    const out = unstackWorksheet(U().data, -1, 0, 1, "mean");
    expect(out.time).toEqual([1, 2, 3]);
    expect(out.labels).toEqual(["Re(Category 0)", "Re(Category 1)"]);
    expect(out.units).toEqual(["mV", "mV"]);
    expect(out.values.map((r) => r[0])).toEqual([1, 2, NaN_]); // (2, cat 0) = mean of 1+1i and 3-5i = 2-2i
    expect(imagColumn(out, 0)).toEqual([1, -2, null]);
    expect(out.values.map((r) => r[1])).toEqual([2, NaN_, 5]);
    expect(imagColumn(out, 1)).toEqual([-2, null, 6]);
  });
  it("first and last take one row's pair, never a part from each", () => {
    expect(imagColumn(unstackWorksheet(U().data, -1, 0, 1, "first"), 0)).toEqual([1, 1, null]);
    const last = unstackWorksheet(U().data, -1, 0, 1, "last");
    expect([last.values[1][0], imagColumn(last, 0)?.[1]]).toEqual([3, -5]);
  });
});

describe("transpose", () => {
  it("swaps rows and columns of an all-complex sheet, both parts through the one mapping", () => {
    const s = sheet("T", [10, 20], ["Re(A)", "Re(B)"], ["V", "V"], [[[1, 3], [2, -1]], [[-2, NaN_], [-3, null]]]);
    const out = transposeWorksheet(s.data);
    expect(out.values).toEqual([[1, 3], [-2, NaN_]]);
    expect(imagColumn(out, 0)).toEqual([2, -3]);
    expect(imagColumn(out, 1)).toEqual([-1, null]);
    expect(out.labels).toEqual(["Re(Row 1 (x=10))", "Re(Row 2 (x=20))"]);
  });
});

describe("a reshape that would be ambiguous is refused before anything is made", () => {
  beforeEach(() => useApp.setState({ datasets: [L(), R()], activeId: "L", history: [], future: [], status: "" }));
  const cases: [string, TransformParams, RegExp][] = [
    ["join on a complex key", joinP({ leftKey: 0 }), /Join not created: the left key "Re\(Z1\)" is a complex column/],
    ["stack of complex with real", { op: "stack", channels: [0, 1] }, /Stack not created: "Re\(Z1\)" is complex and "T" is real/],
    ["unstack with a complex category", { op: "unstack", key: -1, category: 0, value: 1, aggregate: "mean" }, /Unstack not created: the category "Re\(Z1\)" is a complex column/],
    ["transpose of a mixed sheet", { op: "transpose" }, /Transpose not created: "Re\(Z1\)", "Re\(Z2\)" are complex and "T" is real/],
  ];
  for (const [name, p, reason] of cases) {
    it(`${name}: the reason is stated and no worksheet is created`, async () => {
      await expect(computeTransform(p, L(), [R()])).rejects.toThrow(reason);
      await expect(commitTransformOutput(useApp.getState, p as never, "L")).rejects.toThrow(reason);
      expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["L", "R"]);
    });
  }
  it("a complex column is no longer reported as a real-part-only loss", () => {
    const d = L().data;
    expect(analyzeStack(d, [0, 2]).concat(analyzeTranspose(d)).some((w) => /imaginary part is not carried/.test(w.text))).toBe(false);
  });
});

describe("a committed result keeps its imaginary part through save and reopen", () => {
  beforeEach(() => useApp.setState({ datasets: [L(), R()], activeId: "L", history: [], future: [], status: "" }));
  it("join output: typed complex, sidecar intact after serialize + parse + load", async () => {
    const out = await commitTransformOutput(useApp.getState, joinP({ mode: "inner" }) as never, "L");
    const id = out!.id;
    const made = () => useApp.getState().datasets.find((d) => d.id === id)!;
    expect(made().columnProps?.[3]?.type).toBe("complex");
    const before = made().data;
    const { parseWorkspace, serializeWorkspace } = await workspaceCodec();
    const text = serializeWorkspace(useApp.getState() as Parameters<typeof serializeWorkspace>[0]);
    expect(text).toContain("__quantized_imaginary");
    useApp.getState().loadWorkspace(parseWorkspace(text));
    const after = useApp.getState().datasets.find((d) => d.name === made().name)!;
    for (const c of [0, 2, 3]) {
      expect(imagColumn(after.data, c)).toEqual(imagColumn(before, c));
      expect(after.columnProps?.[c]?.type).toBe("complex");
    }
    expect(after.data.values).toEqual(before.values);
    expect(after.data.labels).toEqual(before.labels);
    expect(after.data.units).toEqual(before.units);
  });
});

describe("XLSX handoff", () => {
  it("a complex column is written as the text 'a + bi' at full precision; reading it back is exact; missing is blank", async () => {
    const out = await run({ op: "stack", channels: [0, 2] }, L());
    const ds: Dataset = { id: "o", name: "o", data: out.data, ...(out.datasetPatch?.columnProps ? { columnProps: out.datasetPatch.columnProps } : {}) };
    const cols = worksheetTableWire(ds, out.data.time.map((_, r) => r));
    const value = cols.find((c) => c.name === "Re(Value)")!;
    expect(value.kind).toBe("text");
    expect(value.cells.slice(0, 4)).toEqual(["3 + 4i", "1 - 1i", "-3 + 4i", "-2 + 1i"]);
    expect(value.cells.slice(9, 11)).toEqual([null, null]);
    // Reimport: the importer reads the column as text; Convert to Complex reads `a+bi` (readComplex) back into both parts.
    const back = value.cells.map((c) => (typeof c === "string" ? readComplex(c) : null));
    const re = out.data.values.map((r) => r[1]);
    const im = imagColumn(out.data, 1)!;
    back.forEach((z, k) => {
      if (Number.isFinite(re[k])) expect(z).toEqual({ re: re[k], im: im[k] });
      else expect(z).toBeNull();
    });
    const rebuilt = withComplexCells({ time: [0], values: [[0]], labels: ["Re(Value)"], units: [""], metadata: {} }, [{ row: 0, col: 0, re: (back[0] as { re: number }).re, im: (back[0] as { im: number }).im }]);
    expect(complexPart(rebuilt, 0, "deg")[0]).toBeCloseTo(phase(3, 4), 12);
  });
});
