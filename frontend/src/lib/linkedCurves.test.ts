// Origin gap audit 2 #1: a graph's curves reference their sources
// (datasetId, xKey, yKey) and the graph's rows are assembled from the LIVE
// sources -- segment-concatenated, never a sorted X union.

import { describe, expect, it } from "vitest";

import { remapDatasetChannels } from "./channelRemap";
import { effectiveChannels } from "./plotdata";
import { assembleLinkedCurves, linkedGraphMask, linkedGraphYTitle, sanitizeLinkedCurves } from "./linkedCurves";
import type { Dataset } from "./types";

const ds = (id: string, time: number[], cols: number[][], labels: string[], meta = {}): Dataset => ({
  id,
  name: id,
  data: { time, values: time.map((_, r) => cols.map((c) => c[r])), labels, units: labels.map(() => "emu"), metadata: meta },
});

// A hysteresis-style loop: H runs 5 -> -5 -> 5 (non-monotonic).
const loop = ds("loop", [0, 1, 2, 3], [[5, -5, 5, 0], [1, -1, 1, 0]], ["H", "M"], { x_column_name: "t", x_column_unit: "s" });
const scan = ds("scan", [10, 20], [[7, 8]], ["M"], { x_column_name: "T", x_column_unit: "K" });

describe("assembleLinkedCurves", () => {
  // usability pass 36 (U2): a 5-point dataset overlaid on a 1000-point one has <10 % of its
  // density, so the wide-table default dropped it from the graph and its legend, silently.
  it("draws every curve it holds, however sparse next to the densest one", () => {
    const n = 1000;
    const dense = ds("dense", Array.from({ length: n }, (_, i) => i), [Array.from({ length: n }, (_, i) => i * 2)], ["Y"]);
    const sparse = ds("sparse", [1, 2, 3, 4, 5], [[1, 2, 3, 4, 5]], ["Y"]);
    const one = ds("one", [7], [[3]], ["Y"]);
    const curves = ["dense", "sparse", "one"].map((id) => ({ datasetId: id, xKey: null, yKey: 0, label: id }));
    const out = assembleLinkedCurves(curves, [dense, sparse, one]);
    expect(effectiveChannels(out, null, null)).toEqual([0, 1, 2]);
    // a curve whose source is gone has no column to draw
    const gone = assembleLinkedCurves(curves, [dense, sparse]);
    expect(effectiveChannels(gone, null, null)).toEqual([0, 1]);
  });

  it("one block per (source, X), each curve only in its own block, row order kept", () => {
    const out = assembleLinkedCurves(
      [
        { datasetId: "loop", xKey: 0, yKey: 1, label: "loop: M" },
        { datasetId: "scan", xKey: null, yKey: 0, label: "scan" },
      ],
      [loop, scan],
    );
    expect(out.time).toEqual([5, -5, 5, 0, 10, 20]);
    expect(out.values.map((r) => r[0])).toEqual([1, -1, 1, 0, NaN, NaN]);
    expect(out.values.map((r) => r[1])).toEqual([NaN, NaN, NaN, NaN, 7, 8]);
    expect(out.labels).toEqual(["loop: M", "scan"]);
    expect(out.metadata.column_comments).toEqual({ c0: "M", c1: "M" }); // the source quantity
    expect(out.units).toEqual(["emu", "emu"]); // units stay on the data (UX8-C)
    expect(out.metadata.legend_unit_on_axis).toBe(true); // display-only legend flag
    expect([out.metadata.x_column_long, out.metadata.x_column_unit]).toEqual(["H (emu) / T (K)", ""]);
  });

  // UX8-C: the overlay legend read "MH_010K.csv (emu)" ten times.
  it("names a curve by its source's file stem, and flags (never strips) one shared unit", () => {
    const named = (id: string, name: string, unit: string): Dataset => ({
      id,
      name,
      data: { time: [0, 1], values: [[1], [2]], labels: ["Moment"], units: [unit], metadata: {} },
    });
    const curve = (id: string) => ({ datasetId: id, xKey: null, yKey: 0, label: id, labelFrom: "name" as const });
    const a = named("a", "MH_010K.csv", "emu");
    const b = named("b", "MH_040K.csv", "emu");
    const out = assembleLinkedCurves([curve("a"), curve("b")], [a, b]);
    expect(out.labels).toEqual(["MH_010K", "MH_040K"]);
    expect(out.units).toEqual(["emu", "emu"]);
    expect(out.metadata.legend_unit_on_axis).toBe(true);
    expect(linkedGraphYTitle([curve("a"), curve("b")], [a, b])).toBe("Moment (emu)");
    // The right-hand curves are that axis' to name: the left title lists the others only.
    const c = named("c", "RT.csv", "ohm");
    expect(linkedGraphYTitle([curve("a"), curve("c")], [a, c], [1])).toBe("Moment (emu)");
    expect(linkedGraphYTitle([curve("a"), curve("c")], [a, c], [0, 1])).toBe("");
    // Mixed units keep each column's own unit (and the legend shows it).
    const mixed = assembleLinkedCurves([curve("a"), curve("c")], [a, c]);
    expect(mixed.units).toEqual(["emu", "ohm"]);
    expect(mixed.metadata.legend_unit_on_axis).toBeUndefined();
    // Two stems that would collide keep their full names (labels stay unique),
    // and a decimal in a name is not an extension.
    const d = named("d", "MH_010K.txt", "emu");
    expect(assembleLinkedCurves([curve("a"), curve("d")], [a, d]).labels).toEqual(["MH_010K.csv", "MH_010K.txt"]);
    const e = named("e", "Sample 1.5", "emu");
    expect(assembleLinkedCurves([curve("e"), curve("a")], [e, a]).labels).toEqual(["Sample 1.5", "MH_010K"]);
    const f = named("f", "S1.MT", "emu");
    expect(assembleLinkedCurves([curve("f"), curve("a")], [f, a]).labels).toEqual(["S1.MT", "MH_010K"]);
  });

  it("a source's excluded rows are the graph's mask on the same points (gap audit 3 N2)", () => {
    const masked = { ...scan, excludedRows: [0] };
    const curves = [{ datasetId: "scan", xKey: null, yKey: 0, label: "scan" }];
    const out = assembleLinkedCurves(curves, [masked]);
    expect(out.values.map((r) => r[0])).toEqual([7, 8]);
    expect(linkedGraphMask(curves, [masked])).toEqual([0]);
    expect(linkedGraphMask(curves, [scan])).toBeUndefined();
    expect(out.metadata.x_column_long).toBe("T");
  });

  it("a deleted source or a vanished column leaves its curve empty, never rebound", () => {
    const out = assembleLinkedCurves(
      [
        { datasetId: "gone", xKey: null, yKey: 0, label: "gone" },
        { datasetId: "scan", xKey: null, yKey: 3, label: "bad col" },
        { datasetId: "scan", xKey: null, yKey: 0, label: "scan" },
      ],
      [scan],
    );
    expect(out.time).toEqual([10, 20]);
    expect(out.values).toEqual([[NaN, NaN, 7], [NaN, NaN, 8]]);
  });
});

describe("sanitizeLinkedCurves (.dwk load)", () => {
  it("keeps well-formed curves and keeps a malformed one as an empty slot (finding 9)", () => {
    expect(
      sanitizeLinkedCurves([
        { datasetId: "a", xKey: null, yKey: 1, label: "A" },
        { datasetId: "b", xKey: 2, yKey: 0 },
        { datasetId: 3, xKey: null, yKey: 0 },
        { datasetId: "c", xKey: -2, yKey: 0 },
      ]),
    ).toEqual([
      { datasetId: "a", xKey: null, yKey: 1, label: "A" },
      { datasetId: "b", xKey: 2, yKey: 0, label: "" },
      // Malformed entries keep their SLOT (later curves keep their column), bound to nothing, drawn empty.
      { datasetId: "", xKey: null, yKey: -1, label: "" },
      { datasetId: "", xKey: null, yKey: -1, label: "" },
    ]);
    expect(sanitizeLinkedCurves("nope")).toBeUndefined();
  });
});

describe("a graph column removed (remapDatasetChannels)", () => {
  it("drops that curve, keeps the rest in order; an insertion is not a curve", () => {
    const curves = [
      { datasetId: "a", xKey: null, yKey: 0, label: "A" },
      { datasetId: "b", xKey: null, yKey: 0, label: "B" },
    ];
    expect(remapDatasetChannels({ linkedCurves: curves }, 0).linkedCurves).toEqual([curves[1]]);
    expect(remapDatasetChannels({ linkedCurves: curves }, { inserted: 0 }).linkedCurves).toEqual(curves);
  });

  it("a curve whose source column was removed (-1) survives a .dwk round trip, drawn empty", () => {
    const kept = sanitizeLinkedCurves([{ datasetId: "scan", xKey: null, yKey: -1, label: "gone col" }]);
    expect(kept).toEqual([{ datasetId: "scan", xKey: null, yKey: -1, label: "gone col" }]);
    expect(assembleLinkedCurves(kept!, [scan]).values).toEqual([]);
  });
});
