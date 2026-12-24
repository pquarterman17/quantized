// Combine scans run on worksheets of the store, as the window's Save and a pipeline do (`runTransform`): what each scan is read as,
// which units may meet, and that every point of the joined curve is saved. The engine is a stand-in that divides by the count time,
// subtracts, scales and keeps every point ("Keep both"); the pooling has its own tests in Python.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { nextDatasetId, useApp } from "../store/useApp";
import { combineScans, type CombineWireScan } from "./api/combineScans";
import { combineInput } from "../components/workshops/combinescans/combineModel";
import { computeCombine, DEFAULT_COMBINE_OPTIONS, type CombineParams, type CombineScanSpec } from "./transformCombine";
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
/** Joins `ids` (the first `nScans` are scans, the rest backgrounds) and gives the saved worksheet back; `before`: with settings
 *  recorded before percent and R were converted. */
async function combine(ids: string[], specs: CombineScanSpec[], nScans = ids.length, options: Partial<CombineParams["options"]> = {}, before = false): Promise<Dataset> {
  const label = useApp.getState().datasets.find((d) => d.id === ids[0])!.data.labels[0];
  const params: CombineParams = { op: "combine", channels: [label], nScans, specs, ...(before ? {} : { unitsConverted: true }), options: { ...DEFAULT_COMBINE_OPTIONS, ...options }, with: ids.slice(1).map((id) => ({ id, name: id })) };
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

describe("percent and R", () => {
  const pct = (over: Partial<Sheet> = {}) => add("pct.dat", { x: [1, 2], y: [100, 80], err: [1, 1], unit: "%", ...over });
  const r = (over: Partial<Sheet> = {}) => add("r.dat", { x: [2, 3], y: [0.8, 0.3], err: [0.01, 0.01], unit: "R", ...over });
  it("are converted, with a note", async () => {
    const auto = await combine([pct(), r()], [spec(), spec()]);
    expect(col(auto, "Intensity")).toEqual([100, 80, 80, 30]);
    expect(notes(auto)).toMatch(/r\.dat is in R \(divided by the beam\) and was brought to percent, as pct\.dat is/);
  });
  it("in older settings a typed 100 or 0.01 is that conversion: it gives the curve it gave then, not one 100 times off", async () => {
    const typed = await combine([pct(), r()], [spec(), spec({ scale: 100 })], 2, {}, true);
    expect(col(typed, "Intensity")).toEqual([100, 80, 80, 30]);
    expect(typed.data.units[0]).toBe("%");
    expect(typed.data.metadata.combine_scans, "reported as typed").toMatchObject({ scans: [{ scale: 1 }, { scale: 100 }] });
    expect(notes(typed)).toMatch(/typed scale takes up the difference/);
    const down = await combine([pct(), r()], [spec({ scale: 0.01 }), spec()], 2, {}, true);
    expect(col(down, "Intensity")).toEqual([1, 0.8, 0.8, 0.3]);
    expect(down.data.units[0]).toBe("R");
  });
  it("beside counts per second: a typed scale is seen as one, also when it was the conversion, and the notes name the units of the sheets", async () => {
    const three = (scale: number, before: boolean) => combine([add("cps.dat", { x: [0, 1], y: [900, 800], unit: "cps" }), pct(), r()], [spec({ exposure: 1 }), spec(), spec({ scale })], 3, {}, before);
    const older = await three(100, true);
    expect(col(older, "Intensity").slice(-2)).toEqual([80, 30]);
    expect(notes(older)).toMatch(/r\.dat is in R \(divided by the beam\) and cps\.dat is in counts per second\. The typed scale/);
    expect(notes(older)).not.toMatch(/r\.dat is in percent/);
    expect(col(await three(2, false), "Intensity").slice(-2)).toEqual([160, 60]);
    await expect(three(1, false)).rejects.toThrow(/r\.dat is in R .* cannot be joined at scale 1/);
  });
  it("any other scale goes on top of the conversion, on either scan, and the curve keeps its unit", async () => {
    for (const scale of [0.9, 1, 1.02, 50, 100]) {
      const b = await combine([pct(), r()], [spec(), spec({ scale })]);
      expect(col(b, "Intensity")).toEqual([100, 80, 80, 30].map((v, i) => (i < 2 ? v : expect.closeTo(v * scale, 9))));
      expect(b.data.units[0]).toBe("%");
      const a = await combine([pct(), r()], [spec({ scale }), spec()]);
      expect(col(a, "Intensity")).toEqual([100, 80, 80, 30].map((v, i) => (i < 2 ? expect.closeTo(v * scale, 9) : v)));
      expect(a.data.units[0]).toBe("%");
    }
  });
  it("one scale per scan serves every column: percent beside R, and counts per second in both", async () => {
    const two = (name: string, unit: string, refl: number, x: number[]) => {
      const id = nextDatasetId();
      const data: DataStruct = { time: x, values: x.map(() => [refl, 5000, 0.01 * refl, 70]), labels: ["Reflectivity", "Rate", "dR", "dRate"], units: [unit, "cps", unit, "cps"], metadata: {} };
      const role = (channel: number, target: number) => ({ channel, target, axis: "y" as const, side: "both" as const });
      useApp.getState().addDataset({ id, name, data, errorRoles: [role(2, 0), role(3, 1)] });
      return combineInput(useApp.getState().datasets.find((d) => d.id === id)!);
    };
    const inputs = [two("a", "%", 80, [1, 2]), two("b", "R", 0.8, [2, 3])];
    const params: CombineParams = { op: "combine", channels: ["Reflectivity", "Rate"], nScans: 2, specs: [spec(), spec()], unitsConverted: true, options: DEFAULT_COMBINE_OPTIONS, with: [] };
    const fit = await computeCombine(params, inputs);
    expect(fit.curves.map((c) => c.curve.scans[1].scale), "the scale shown is what is left after the conversion").toEqual([1, 1]);
    for (const scale of [0.9999, 50, 100]) {
      const kept = await computeCombine({ ...params, specs: [spec(), spec({ scale })] }, inputs);
      expect(kept.curves[0].curve.y.at(-1)).toBeCloseTo(80 * scale, 8);
      expect(kept.curves[1].curve.y.at(-1)).toBeCloseTo(5000 * scale, 8);
    }
  });
  it("a background takes the unit of its own scan, whatever the first scan is in", async () => {
    const cps = () => add("low.dat", { x: [0, 1], y: [900, 800], unit: "cps" });
    const bg = () => add("bg.dat", { x: [2, 3], y: [10, 10], err: [1, 1], unit: "%" });
    const d = await combine([cps(), r(), bg()], [spec({ exposure: 1 }), spec({ scale: 1000, bg: [0] }), spec()], 2);
    expect(col(d, "Intensity").slice(2).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([700, 200]);
    const both = await combine([pct({ x: [2, 3] }), r(), bg()], [spec({ scale: 0.01, bg: [0] }), spec({ bg: [0] }), spec()], 2, {}, true);
    expect(col(both, "Intensity").map((v) => Math.round(v * 1e6) / 1e6).sort()).toEqual([0.2, 0.7, 0.7, 0.9]);
  });
  it("in older settings a background factor typed as the conversion is not applied on top of it", async () => {
    const bg = add("bg.dat", { x: [2, 3], y: [10, 10], err: [1, 1], unit: "%" });
    const sent = async (bgFactor: number, before = true) => {
      const d = await combine([r(), bg], [spec({ bg: [0] }), spec()], 1, { bgFactor }, before);
      return [vi.mocked(combineScans).mock.calls.at(-1)![0].backgrounds[0].y[0], notes(d)] as const;
    };
    expect((await sent(0.01))[0]).toBe(10);
    expect((await sent(0.01))[1]).toMatch(/background factor takes up the difference/);
    expect((await sent(0.5))[0]).toBeCloseTo(0.1, 12);
    expect((await sent(0.01, false))[0], "a factor typed now goes on top").toBeCloseTo(0.1, 12);
  });
});

describe("percent and R, with a background factor", () => {
  const sheet = (name: string, unit: string, y: number) => add(name, { x: [2, 3], y: [y, y], err: [y / 100, y / 100], unit });
  const net = () => {
    const { scans, backgrounds, options } = vi.mocked(combineScans).mock.calls.at(-1)![0];
    return scans.map((s) => s.y[0] - (s.bg ?? []).reduce((v, k) => v + options.bgFactor * backgrounds[k].y[0], 0));
  };
  it("a real factor is no conversion where scan and background have the same unit, also when the scan is converted", async () => {
    for (const before of [true, false]) {
      await combine([sheet("r0", "R", 0.8), sheet("p", "%", 80), sheet("bg", "%", 10)], [spec(), spec({ bg: [0] }), spec()], 2, { bgFactor: 0.05 }, before);
      expect(net()).toEqual([0.8, expect.closeTo(0.795, 12)]);
    }
  });
  it("in older settings a factor typed as the conversion is used once, also when the scan itself is converted", async () => {
    await combine([sheet("a", "%", 80), sheet("b", "R", 0.8), sheet("bg", "%", 10)], [spec(), spec({ bg: [0] }), spec()], 2, { bgFactor: 0.01 }, true);
    expect(net()).toEqual([80, expect.closeTo(70, 9)]);
  });
  it("a background in the unit the scan is brought to is used as it is, and no note says it was converted", async () => {
    const d = await combine([sheet("r0", "R", 0.8), sheet("p", "%", 80), sheet("bg", "R", 0.1)], [spec(), spec({ bg: [0] }), spec()], 2);
    expect(net()).toEqual([0.8, expect.closeTo(0.7, 12)]);
    expect(notes(d)).not.toMatch(/background was converted/);
  });
  it("one background for a percent scan and an R scan", async () => {
    await combine([sheet("a", "%", 80), sheet("b", "R", 0.8), sheet("bg", "%", 10)], [spec({ bg: [0] }), spec({ bg: [0] }), spec()], 2);
    expect(net()).toEqual([70, expect.closeTo(70, 9)]);
  });
});

describe("Append, then take one scan out again", () => {
  it("reduced data with its own error bars needs no count time, also where only one part has one", async () => {
    for (const [unit, label] of [["R", "Intensity"], ["", "Reflectivity"], ["cps", "Intensity"]]) {
      const part = (meta: Record<string, unknown>): Sheet => ({ y: [1, 0.9, 0.8], err: [0.1, 0.1, 0.1], unit, label, meta });
      const d = await combine([await append(part({ counting_time: 10 }), part({}))], [spec()]);
      expect(col(d, label).slice().sort(), unit).toEqual([0.8, 0.8, 0.9, 0.9, 1, 1]);
    }
  });
  it("a dwell time is no count time: shared it stays, different it goes with its unit, a text stays, and a list beats a single time", async () => {
    const meta = async (a: Record<string, unknown>, b: Record<string, unknown>) => {
      const id = await append({ ...A, meta: a }, { ...B, meta: b });
      return useApp.getState().datasets.find((d) => d.id === id)!.data.metadata;
    };
    expect(await meta({ dwell_time: "3 ms" }, { dwell_time: "3 ms" })).toMatchObject({ dwell_time: "3 ms" });
    expect(await meta({ dwell_time: 5 }, { dwell_time: 5 })).toMatchObject({ dwell_time: 5 });
    const other = await meta({ dwell_time: 5, dwell_time_unit: "ms" }, { dwell_time: 7, dwell_time_unit: "ms" });
    for (const k of ["dwell_time", "dwell_time_unit", "counting_times"]) expect(other).not.toHaveProperty(k);
    expect(await meta({ counting_times: [1, 2, 3], counting_time: 9 }, { counting_time: 4 })).toMatchObject({ counting_times: [1, 2, 3, 4, 4, 4] });
  });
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
