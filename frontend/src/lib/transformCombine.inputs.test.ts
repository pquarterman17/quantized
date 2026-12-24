// Combine scans run on worksheets of the store, as the window's Save and a pipeline do (`runTransform`): what each scan is read as,
// which units may meet, and that every point of the joined curve is saved. The engine is a stand-in that divides by the count time,
// subtracts, scales and keeps every point ("Keep both"); the pooling has its own tests in Python.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { nextDatasetId, useApp } from "../store/useApp";
import { combineScans, type CombineWireScan } from "./api/combineScans";
import { DEFAULT_COMBINE_OPTIONS, type CombineParams, type CombineScanSpec } from "./transformCombine";
import { runTransform } from "./transformRun";
import type { DataStruct, Dataset } from "./types";

vi.mock("./api/combineScans", () => ({ combineScans: vi.fn() }));

const rate = (s: CombineWireScan) => s.x.map((x, i) => {
  const t = Array.isArray(s.exposure) ? s.exposure[i] : (s.exposure ?? 1);
  const a = Array.isArray(s.attenuation) ? s.attenuation[i] : (s.attenuation ?? 1);
  const y = s.yUnit === "counts" ? s.y[i] / t : s.y[i];
  return { x, y, err: s.err ? s.err[i] * (y / s.y[i]) : Math.sqrt((y * t) / a) * (a / t) };
});
/** How the engine reports the scale of every scan after the first. */
let scaleSource: "fitted" | "none" = "fitted";
beforeEach(() => {
  scaleSource = "fitted";
  useApp.setState({ datasets: [], activeId: null, selectedIds: [], history: [], future: [], macroSteps: [], analysisResults: [] });
  vi.mocked(combineScans).mockImplementation(async (body) => {
    const order = body.scans.map((_, i) => i).sort((a, b) => Math.min(...body.scans[a].x) - Math.min(...body.scans[b].x));
    const points = order.flatMap((i) => rate(body.scans[i]).map((p) => {
      const bg = (body.scans[i].bg ?? []).map((k) => rate(body.backgrounds[k]).find((b) => b.x === p.x)!.y);
      const f = body.scans[i].scale ?? 1;
      return { ...p, y: f * (p.y - bg.reduce((s, v) => s + v / bg.length, 0)), err: f * p.err, source: i };
    })).sort((a, b) => a.x - b.x);
    const pick = <K extends keyof (typeof points)[number]>(k: K) => points.map((p) => p[k]);
    const curve = {
      x: pick("x"), y: pick("y"), err: pick("err"), source: pick("source"), nPooled: points.map(() => 1), dx: points.map(() => null), order,
      scans: order.map((i, k) => ({ name: body.scans[i].name, scale: 1, scaleErr: 0, scaleSource: body.scans[i].scale != null ? "typed" : k === 0 ? "reference" : scaleSource })),
      seams: [], reference: "", notes: [], nNegative: 0, nOutsideBackground: 0, plateau: null, scanCurves: [],
    };
    return { curves: { "": curve } } as unknown as Awaited<ReturnType<typeof combineScans>>;
  });
});

interface Sheet { x?: number[]; y: number[]; err?: number[]; unit: string; label?: string; meta?: Record<string, unknown> }
function add(name: string, s: Sheet): string {
  const id = nextDatasetId();
  const label = s.label ?? "Intensity";
  const data: DataStruct = {
    time: s.x ?? s.y.map((_, i) => i + 1), values: s.y.map((v, i) => (s.err ? [v, s.err[i]] : [v])),
    labels: s.err ? [label, "error"] : [label], units: s.err ? [s.unit, s.unit] : [s.unit], metadata: s.meta ?? {},
  };
  useApp.getState().addDataset({ id, name, data, ...(s.err ? { errorRoles: [{ channel: 1, target: 0, axis: "y", side: "both" }] } : {}) });
  return id;
}
const spec = (over: Partial<CombineScanSpec> = {}): CombineScanSpec => ({ exposure: null, scale: null, bg: [], ...over });
/** Joins `ids` (the first `nScans` are scans, the rest backgrounds) and gives the saved worksheet back. */
async function combine(ids: string[], specs: CombineScanSpec[], nScans = ids.length, options: Partial<CombineParams["options"]> = {}): Promise<Dataset> {
  const label = useApp.getState().datasets.find((d) => d.id === ids[0])!.data.labels[0];
  const params: CombineParams = { op: "combine", channels: [label], nScans, specs, options: { ...DEFAULT_COMBINE_OPTIONS, ...options }, with: ids.slice(1).map((id) => ({ id, name: id })) };
  const out = await runTransform(useApp.getState, params, ids[0]);
  return useApp.getState().datasets.find((d) => d.id === out!.id)!;
}
const col = (d: Dataset, label: string) => d.data.values.map((r) => r[d.data.labels.indexOf(label)]);
const notes = (d: Dataset) => (d.data.metadata["transform_warnings"] as string[] | undefined ?? []).join(" ");

describe("what a scan is read as", () => {
  it("a typed count time divides a column that only its name calls reflectivity", async () => {
    const d = await combine([add("a.dat", { y: [1000, 400, 100], err: [32, 20, 10], unit: "", label: "Reflectivity" })], [spec({ exposure: 10 })]);
    expect(col(d, "Reflectivity")).toEqual([100, 40, 10]);
    expect(d.data.units[0]).toBe("counts/s");
  });
  it("without a typed time the same column stays as it is", async () => {
    const d = await combine([add("a.dat", { y: [1, 0.4], err: [0.1, 0.1], unit: "", label: "Reflectivity" })], [spec()]);
    expect(col(d, "Reflectivity")).toEqual([1, 0.4]);
    expect(d.data.units[0]).toBe("");
  });
  it.each([["Imp/s", "counts/s"], ["Kcounts/s", "counts/s"], ["cnt./s", "counts/s"], ["counts/s/mA", "counts/s/mA"], ["cps/mA", "cps/mA"]])("%s is not divided by the count time again", async (unit, out) => {
    const k = unit.startsWith("K") ? 1000 : 1;
    const d = await combine([add("a.dat", { y: [600 / k], unit })], [spec({ exposure: 10 })]);
    expect(col(d, "Intensity")).toEqual([600]);
    expect(col(d, "Intensity error")[0]).toBeCloseTo(Math.sqrt(6000) / 10, 9);
    expect(d.data.units[0]).toBe(out);
    expect(/divided by more than the time/.test(notes(d))).toBe(out !== "counts/s");
  });
});

describe("every point of the joined curve is saved", () => {
  it("Keep both: two rows where the scans share an x, each with its own source", async () => {
    const a = add("a.dat", { x: [1, 2, 3, 4], y: [10, 20, 30, 40], unit: "cps" });
    const b = add("b.dat", { x: [3, 4, 5], y: [31, 41, 51], unit: "cps" });
    const d = await combine([a, b], [spec({ exposure: 1 }), spec({ exposure: 1 })], 2, { overlap: "both" });
    expect(d.data.time).toEqual([1, 2, 3, 3, 4, 4, 5]);
    expect(col(d, "Intensity")).toEqual([10, 20, 30, 31, 40, 41, 51]);
    expect(col(d, "Source scan")).toEqual([0, 0, 0, 1, 0, 1, 1]);
    expect(col(d, "Points pooled")).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });
  it("a scan that measured one x twice keeps both", async () => {
    const d = await combine([add("a.dat", { x: [1, 2, 2, 3], y: [100, 200, 210, 300], unit: "cps" })], [spec({ exposure: 1 })]);
    expect(d.data.time).toEqual([1, 2, 2, 3]);
    expect(col(d, "Intensity")).toEqual([100, 200, 210, 300]);
  });
  it("two curves with a repeated x: the second time stands in the second row, blank for a curve that has it once", async () => {
    const id = nextDatasetId();
    const nan = Number.NaN;
    useApp.getState().addDataset({ id, name: "pol.dat", data: { time: [1, 2, 2], values: [[10, 1], [20, 2], [21, nan]], labels: ["++", "--"], units: ["cps", "cps"], metadata: {} } });
    const out = await runTransform(useApp.getState, { op: "combine", channels: ["++", "--"], nScans: 1, specs: [spec({ exposure: 1 })], options: DEFAULT_COMBINE_OPTIONS, with: [] }, id);
    const d = useApp.getState().datasets.find((x) => x.id === out!.id)!;
    expect(d.data.time).toEqual([1, 2, 2]);
    expect(col(d, "++")).toEqual([10, 20, 21]);
    expect(col(d, "--")).toEqual([1, 2, nan]);
  });
});

describe("units of another kind", () => {
  it("a background in percent is subtracted from R as R, and one in R from percent as percent", async () => {
    const r = add("r.dat", { y: [1, 0.5], err: [0.01, 0.01], unit: "R" });
    const pct = add("bg.dat", { y: [0.1, 0.1], err: [0.01, 0.01], unit: "%" });
    const d = await combine([r, pct], [spec({ bg: [0] }), spec()], 1);
    expect(col(d, "Intensity")[0]).toBeCloseTo(0.999, 12);
    expect(d.data.units[0]).toBe("R");
    const p = await combine([pct, r], [spec({ bg: [0] }), spec()], 1);
    expect(col(p, "Intensity")[0]).toBeCloseTo(0.1 - 100, 9);
  });
  it("a percent scan and an R scan at a typed scale of 1 join without a step", async () => {
    const a = add("a.dat", { x: [1, 2], y: [90, 50], err: [1, 1], unit: "%" });
    const b = add("b.dat", { x: [3, 4], y: [0.4, 0.3], err: [0.01, 0.01], unit: "R" });
    const d = await combine([a, b], [spec({ scale: 1 }), spec({ scale: 1 })]);
    expect(col(d, "Intensity")).toEqual([90, 50, 40, 30]);
    expect(col(d, "Intensity error")).toEqual([1, 1, 1, 1]);
    expect(d.data.units[0]).toBe("%");
  });
  it("a background in counts with no count time is refused for a scan in counts per second; a typed time lets it through", async () => {
    const a = add("scan.dat", { y: [7165], unit: "counts" });
    const bg = add("empty.dat", { y: [100], err: [10], unit: "counts" });
    await expect(combine([a, bg], [spec({ exposure: 10, bg: [0] }), spec()], 1)).rejects.toThrow(/^empty\.dat is in counts with no count time and scan\.dat is in counts per second.*Type the count time of empty\.dat\.$/);
    expect(useApp.getState().datasets).toHaveLength(2);
    const d = await combine([a, bg], [spec({ exposure: 10, bg: [0] }), spec({ exposure: 10 })], 1);
    expect(col(d, "Intensity")).toEqual([706.5]);
  });
  it("a scale typed to bring one unit to the other is used, and the curve is in the unit of the scan left as it is", async () => {
    const a = add("a.dat", { x: [1, 2], y: [500, 400], unit: "cps" });
    const b = add("b.dat", { x: [2, 3], y: [0.4, 0.3], err: [0.01, 0.01], unit: "R" });
    const up = await combine([a, b], [spec({ exposure: 1 }), spec({ scale: 1000 })]);
    expect(up.data.units[0]).toBe("counts/s");
    expect(col(up, "Intensity")).toEqual([500, 400, 400, 300]);
    const down = await combine([a, b], [spec({ exposure: 1, scale: 0.001 }), spec()]);
    expect(down.data.units[0]).toBe("R");
    expect(col(down, "Intensity")).toEqual([0.5, 0.4, 0.4, 0.3]);
  });
  it("R and counts per second: refused at a typed scale of 1, or when the scans share too few points; a fitted scale is noted", async () => {
    const a = add("a.dat", { x: [1, 2], y: [500, 400], unit: "cps" });
    const b = add("b.dat", { x: [2, 3], y: [0.4, 0.3], err: [0.01, 0.01], unit: "R" });
    await expect(combine([a, b], [spec({ exposure: 1 }), spec({ scale: 1 })])).rejects.toThrow(/b\.dat is in R \(divided by the beam\) and a\.dat is in counts per second.*Correct the unit/);
    scaleSource = "none";
    await expect(combine([a, b], [spec({ exposure: 1 }), spec()])).rejects.toThrow(/cannot be joined at scale 1/);
    scaleSource = "fitted";
    const d = await combine([a, b], [spec({ exposure: 1 }), spec()]);
    expect(notes(d)).toMatch(/The fitted scale takes up the difference/);
    expect(d.data.units[0]).toBe("counts/s");
    // The curve is in the unit of the scan it starts with, whichever was listed first.
    expect((await combine([b, a], [spec(), spec({ exposure: 1 })])).data.units[0]).toBe("counts/s");
  });
});

describe("Append, then take one scan out again", () => {
  const A = { x: [1, 2, 3], y: [1000, 1000, 2000], unit: "counts", meta: { counting_times: [10, 10, 10], attenuation_factors: [100, 1, 1] } };
  const B = { x: [1, 2, 3], y: [1000, 1000, 2000], unit: "counts", meta: { counting_times: [100, 100, 100] } };
  async function append(a: Sheet, b: Sheet): Promise<string> {
    const [first, second] = [add("A.brml", a), add("B.brml", b)];
    const out = await runTransform(useApp.getState, { op: "merge", with: [{ id: second, name: "B.brml" }] }, first);
    return out!.id;
  }
  /** The rows of the second scan alone, as "Exclude rows" leaves them. */
  const onlySecond = (id: string) => useApp.getState().setRowsExcluded(id, [0, 1, 2]);
  const own = { y: [10, 10, 20], err: [Math.sqrt(1000) / 100, Math.sqrt(1000) / 100, Math.sqrt(2000) / 100] };

  it("the second scan has its own count times and no attenuator factor of the first", async () => {
    const id = await append(A, B);
    onlySecond(id);
    const d = await combine([id], [spec()]);
    expect(col(d, "Intensity")).toEqual(own.y);
    col(d, "Intensity error").forEach((e, i) => expect(e).toBeCloseTo(own.err[i], 12));
  });
  it("the same after Split by the source column", async () => {
    const [first, second] = [add("A.brml", A), add("B.brml", B)];
    const merged = await runTransform(useApp.getState, { op: "merge", with: [{ id: second, name: "B.brml" }], sourceFactor: "Source" }, first);
    const parts = await runTransform(useApp.getState, { op: "split", col: 1 } as never, merged!.id);
    const d = await combine([parts!.outputs[1].id], [spec()]);
    expect(col(d, "Intensity")).toEqual(own.y);
    expect(col(d, "Intensity error")[0]).toBeCloseTo(own.err[0], 12);
  });
  it("one count time for the first scan and another for the second", async () => {
    const id = await append({ ...A, meta: { counting_time: 10 } }, { ...B, meta: { time_per_step: 100 } });
    onlySecond(id);
    expect(col(await combine([id], [spec()]), "Intensity")).toEqual(own.y);
  });
  it("a second scan without a count time does not take the first one's", async () => {
    const id = await append({ ...A, meta: { counting_time: 10 } }, { ...B, meta: {} });
    onlySecond(id);
    await combine([id], [spec()]);
    expect(vi.mocked(combineScans).mock.calls.at(-1)![0].scans[0].exposure).toBeNull();
  });
  it("one count time shared by all parts stays one number", async () => {
    const id = await append({ ...A, meta: { counting_time: 10 } }, { ...B, meta: { counting_time: 10 } });
    const meta = useApp.getState().datasets.find((d) => d.id === id)!.data.metadata;
    expect(meta).toMatchObject({ counting_time: 10 });
    expect(meta).not.toHaveProperty("counting_times");
  });
  it("factors that do not fit their part are refused for that part, not for the other", async () => {
    const id = await append(A, { ...B, meta: { counting_time: 100, attenuation_factors: [1, 1] } });
    useApp.getState().setRowsExcluded(id, [3, 4, 5]);
    expect(col(await combine([id], [spec()]), "Intensity")).toEqual([100, 100, 200]);
    onlySecond(id);
    await expect(combine([id], [spec()])).rejects.toThrow(/attenuator factors/);
  });
});
