// The cross sections of ONE measurement are never offset from each other (the owner's rule): the waterfall's Y step and X step, its legend,
// the Stack curves dialog and the Waterfall workshop all ask lib/measurementSlots.ts. Synthetic data only.

import { describe, expect, it } from "vitest";

import { assembleLinkedCurves } from "./linkedCurves";
import { assignSlots, channelSlots, nameSlots } from "./measurementSlots";
import { buildColumns, composeDisplayPayload, effectiveChannels, type DisplayCompose, type PlotPayload } from "./plotdata";
import type { CycleView } from "./seriesStyleCycle";
import { mergeBySlot, stackOffsets, type StackCurve } from "./stackCurves";
import type { Dataset, DataStruct, LinkedCurve } from "./types";
import { buildWaterfall, extractSeries } from "./waterfall";
import { waterfallLegendOrder, waterfallStaggeredRows } from "./waterfallOffset";
import { waterfallPlan } from "./waterfallPlan";
import { waterfallWire } from "./waterfallWire";
import { expandWaterfallX } from "./waterfallX";

const Q = [0.01, 0.02, 0.03, 0.04];
const file = (id: string, name: string, labels: string[], meta: Record<string, unknown> = {}): Dataset => ({
  id,
  name,
  data: { time: Q, values: Q.map((_, r) => labels.map((_l, c) => 10 ** (-c - r * 0.1))), labels, units: labels.map(() => ""), metadata: meta },
});
const cur = (datasetId: string, yKey: number, label: string): LinkedCurve => ({ datasetId, xKey: null, yKey, label });

const VIEW: CycleView = { xKey: null, yKeys: null, groupKey: null, stackMode: false, polarMode: false, statMode: false, facetKey: null, y2Keys: null } as unknown as CycleView;
const OFF: DisplayCompose = { id: "g", waterfall: 0, dropped: new Set(), excludedDisplay: "hide", fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null };

/** What the canvas draws (compose with the slots the hook computes) and what the wire carries, for the same graph. */
function both(data: DataStruct, channels: number[], fraction: number, xFraction = 0) {
  const fetched = buildColumns(data, null, null, channels);
  const { slots, stagger } = waterfallPlan({ data, payload: fetched, plotted: channels, fraction, scales: { yScale: "linear", y2Keys: null } });
  const payload = composeDisplayPayload(fetched, { ...OFF, waterfall: fraction, stagger, plotted: channels });
  const wire = waterfallWire({ data, canvasChannels: channels, positions: channels.map((_, i) => i), fraction, view: VIEW, xFraction, groupCol: null });
  return { slots, payload, wire };
}

describe("assignSlots", () => {
  it("shares a slot among one key, once per role; an unkeyed item keeps its own", () => {
    const k = (key: string | null, role = "") => ({ key, role });
    expect(assignSlots([k("a", "+"), k("a", "-"), k(null), k("a", "+"), k("a", "-")])).toEqual([0, 0, 1, 2, 2]);
    expect(assignSlots([k(null), k(null)])).toEqual([0, 1]);
  });
});

describe("(a) two polarized files, three measurements, one hidden curve", () => {
  const f1 = file("f1", "a.dat", ["Q", "R++", "R--"].slice(1), { polarization: ["++", "--"] });
  const f2 = file("f2", "b.dat", ["R++", "R--"]);
  const f3 = file("f3", "c.dat", ["R++", "R--"]);
  const sets = [f1, f2, f3];
  const graph = assembleLinkedCurves(
    [cur("f1", 0, "a: R++"), cur("f1", 1, "a: R--"), cur("f2", 0, "b: R++"), cur("f2", 1, "b: R--"), cur("f3", 0, "c: R++"), cur("f3", 1, "c: R--")],
    sets,
  );
  const channels = effectiveChannels(graph, null, null);

  it("++ and -- of one file take one step; the canvas shifts equal the wire offsets", () => {
    const { slots, payload, wire } = both(graph, channels, 0.5);
    expect(slots).toEqual([0, 0, 1, 1, 2, 2]);
    const shift = (payload.yShift ?? []).slice(1);
    expect(shift[0]).toBe(0);
    expect(shift[1]).toBe(0);
    expect(shift[2]).toBeGreaterThan(0);
    expect(shift[3]).toBe(shift[2]);
    expect(shift[4]).toBeCloseTo(2 * shift[2], 12);
    expect(wire.waterfall_offsets).toEqual(shift);
  });

  it("a hidden curve still holds its slot, on both sides, and one measurement of a hidden pair is a slot too", () => {
    // hide f2's --: the canvas keeps it in the payload (show:false), the wire drops it from y_keys but keeps its position
    const slots = channelSlots(graph, channels);
    const positions = channels.map((_, i) => i).filter((i) => i !== 3);
    const wire = waterfallWire({ data: graph, canvasChannels: channels, positions, fraction: 0.5, view: VIEW, groupCol: null });
    const { payload } = both(graph, channels, 0.5);
    expect(wire.waterfall_offsets).toEqual(positions.map((p) => (payload.yShift ?? [])[p + 1]));
    expect(slots[3]).toBe(slots[2]);
  });

  it("the X step moves the whole measurement together, and the wire agrees", () => {
    const { slots, wire } = both(graph, channels, 0, 0.25);
    const p = buildColumns(graph, null, null, channels);
    const out = expandWaterfallX(p, channels.length, 0.25, { errorBars: new Map(), errorSpans: new Map(), colorByColumns: new Map() }, undefined, undefined, slots);
    const cols = out.displayPayload.data as unknown as (number | null)[][];
    const rows = out.displayPayload.blockRows as number;
    const block = (col: number) => Math.floor(cols[col].findIndex((v) => v != null) / rows);
    expect([1, 2, 3, 4, 5, 6].map(block)).toEqual(slots);
    const step = out.displayPayload.xStep as number;
    expect(wire.waterfall_x_offsets).toEqual(slots.map((s) => s * step));
  });

  it("the legend lists the top measurement first and keeps ++ before -- inside one", () => {
    const { payload } = both(graph, channels, 0.5);
    expect(waterfallStaggeredRows(payload)).toBe(6);
    expect(waterfallLegendOrder(6, 6, payload.yShift)).toEqual([4, 5, 2, 3, 0, 1]);
  });

  it("a later curve of the first measurement does not drop out of the legend reorder", () => {
    const g = assembleLinkedCurves([cur("f1", 0, "a"), cur("f2", 0, "b"), cur("f1", 1, "c")], sets);
    const { slots, payload } = both(g, effectiveChannels(g, null, null), 0.5);
    expect(slots).toEqual([0, 1, 0]);
    expect(waterfallStaggeredRows(payload)).toBe(3);
    expect(waterfallLegendOrder(3, 3, payload.yShift)).toEqual([1, 0, 2]);
  });
});

describe("(a2) two files with one name in two folders are never merged", () => {
  it("separate datasets with the same name and the same labels keep their own slots", () => {
    const x = file("x1", "run.dat", ["R++", "R--"]);
    const y = file("y1", "run.dat", ["R++", "R--"]);
    const g = assembleLinkedCurves([cur("x1", 0, "run: R++"), cur("x1", 1, "run: R--"), cur("y1", 0, "run: R++"), cur("y1", 1, "run: R--")], [x, y]);
    expect(channelSlots(g, [0, 1, 2, 3])).toEqual([0, 0, 1, 1]);
  });
  it("two ++ curves of one label with no source facts never share (a frozen copy)", () => {
    const data: DataStruct = { time: Q, values: Q.map(() => [1, 2, 3]), labels: ["file: R++", "file: R++", "file: R--"], units: ["", "", ""], metadata: {} };
    expect(channelSlots(data, [0, 1, 2])).toEqual([0, 1, 0]);
  });
});

describe("(b) refl1d .datA to .datD of one stem", () => {
  const parts = (stem: string, tag: string) => ["A", "B", "C", "D"].map((l) => file(`${tag}${l}`, `${stem}.refl.dat${l}`, ["R"]));
  const sets = [...parts("film", "p"), ...parts("film2", "q")];
  const g = assembleLinkedCurves(sets.map((d) => cur(d.id, 0, d.name)), sets);
  it("the four files of a stem are one measurement, twice", () => {
    expect(channelSlots(g, [0, 1, 2, 3, 4, 5, 6, 7])).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    const { payload, wire } = both(g, [0, 1, 2, 3, 4, 5, 6, 7], 0.3);
    const shift = (payload.yShift ?? []).slice(1);
    expect(new Set(shift).size).toBe(2);
    expect(wire.waterfall_offsets).toEqual(shift);
  });
  it("the same files loaded twice are two measurements, never one", () => {
    const again = [...parts("film", "p"), ...parts("film", "r")];
    const g2 = assembleLinkedCurves(again.map((d) => cur(d.id, 0, d.name)), again);
    expect(channelSlots(g2, [0, 1, 2, 3, 4, 5, 6, 7])).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  });
  it("names of a stem share a step in the workshop, on screen and in the baked series", () => {
    const named = (...names: string[]) => names.map((name) => ({ name }));
    expect(nameSlots(named("a.refl.datA", "x.txt", "a.refl.datB", "a.refl.datC"))).toEqual([0, 1, 0, 0]);
    const slots = nameSlots(named("a.refl.datA", "x.txt", "a.refl.datB"));
    const series = ["a.refl.datA", "x.txt", "a.refl.datB"].map((n, i) => ({ ...extractSeries(file(n, n, ["R"]).data, n, n, "R"), slot: slots[i] }));
    const t = buildWaterfall(series, { spacing: 10, mode: "add", reverse: false });
    expect(t.map((x) => x.offset)).toEqual([0, 10, 0]);
    expect(buildWaterfall(series, { spacing: 10, mode: "add", reverse: true }).map((x) => x.offset)).toEqual([10, 0, 10]);
  });
});

describe("(b2) a bare .A to .D ending is not a cross section by itself", () => {
  const pair = (pol?: [string, string]) => ["A", "B"].map((l, i) => file(`r${l}`, `run.${l}`, ["R"], pol ? { polarization: pol[i] } : {}));
  it("run.A and run.B keep their own slots (XRD, M(H)) unless they declare a polarization", () => {
    const plain = pair();
    const g = assembleLinkedCurves(plain.map((d) => cur(d.id, 0, d.name)), plain);
    expect(channelSlots(g, [0, 1])).toEqual([0, 1]);
    expect(nameSlots(plain.map((d) => ({ name: d.name })))).toEqual([0, 1]);
    const declared = pair(["++", "--"]);
    const g2 = assembleLinkedCurves(declared.map((d) => cur(d.id, 0, d.name)), declared);
    expect(channelSlots(g2, [0, 1])).toEqual([0, 0]);
    expect(nameSlots(declared.map((d) => ({ name: d.name, pol: String(d.data.metadata.polarization) })))).toEqual([0, 0]);
  });
  it("a .refl name and a .datA name still are", () => {
    expect(nameSlots([{ name: "f.refl.A" }, { name: "f.refl.B" }, { name: "g.datA" }, { name: "g.datB" }])).toEqual([0, 0, 1, 1]);
  });
});

describe("(c) one sheet with two fields", () => {
  const sheet = file("s", "pnr.dat", ["1 T R++", "1 T R--", "5 T R++", "5 T R--", "5 T R++ fit"]);
  it("groups by field and takes a theory column along with its cross section", () => {
    expect(channelSlots(sheet.data, [0, 1, 2, 3, 4])).toEqual([0, 0, 1, 1, 1]);
  });
  it("the canvas and the wire agree", () => {
    const { payload, wire } = both(sheet.data, [0, 1, 2, 3, 4], 0.4);
    expect(wire.waterfall_offsets).toEqual((payload.yShift ?? []).slice(1));
  });
});

describe("(d) polarized and ordinary curves together", () => {
  it("an ordinary column keeps its own slot, whatever its neighbours are", () => {
    const sheet = file("s", "m.dat", ["R++", "R--", "M+", "Temperature"]);
    expect(channelSlots(sheet.data, [0, 1, 2, 3])).toEqual([0, 0, 1, 2]);
  });
  it("a polarization on the file does not make its other columns cross sections", () => {
    const sheet = file("s", "m.dat", ["R", "dR"], { polarization: "++" });
    expect(channelSlots(sheet.data, [0, 1])).toEqual([0, 1]); // two different columns of one cross section: two curves, as today
  });
});

describe("(e) ordinary data is unchanged", () => {
  const plain = file("p", "xrd.dat", ["a", "b", "c", "d"]);
  it("every curve its own slot; the canvas and the wire are the old index * step", () => {
    const channels = [0, 1, 2, 3];
    const { slots, payload, wire } = both(plain.data, channels, 0.25);
    expect(slots).toEqual([0, 1, 2, 3]);
    const old: PlotPayload = composeDisplayPayload(buildColumns(plain.data, null, null, channels), { ...OFF, waterfall: 0.25, plotted: channels });
    expect(payload.data).toEqual(old.data);
    expect(payload.yShift).toEqual(old.yShift);
    expect(wire.waterfall_offsets).toEqual((old.yShift ?? []).slice(1));
    expect(waterfallLegendOrder(4, 4, payload.yShift)).toEqual([3, 2, 1, 0]);
  });
});

describe("Stack curves: one step per measurement", () => {
  const ext = (min: number, max: number): StackCurve => ({ min, max });
  const curves = [ext(0, 1), ext(0, 2), ext(10, 11), ext(10, 12)];
  const slots = [0, 0, 1, 1];
  it("merges the extents of one measurement", () => {
    expect(mergeBySlot(curves, slots)).toEqual([ext(0, 2), ext(10, 12)]);
    expect(mergeBySlot(curves, [0, 1, 2, 3])).toEqual(curves); // ordinary data: untouched
  });
  const spec = { unit: "data" as const, step: 5, steps: [7], log: false };
  it("constant, list and auto give each measurement one offset", () => {
    const m = mergeBySlot(curves, slots);
    expect(stackOffsets(m, { ...spec, mode: "constant" })).toEqual([0, 5]);
    expect(stackOffsets(m, { ...spec, mode: "list" })).toEqual([0, 7]);
    const auto = stackOffsets(m, { ...spec, mode: "auto" });
    expect(auto[0]).toBe(0);
    expect(auto[1]).toBeCloseTo(2 - 10 + 0.05 * 2, 12);
  });
  it("on a log axis auto counts decades from the merged extents", () => {
    const m = mergeBySlot([ext(1, 1000), ext(0.5, 900), ext(1, 10)], [0, 0, 1]);
    expect(stackOffsets(m, { ...spec, mode: "auto", log: true })).toEqual([0, 3]);
  });
});
