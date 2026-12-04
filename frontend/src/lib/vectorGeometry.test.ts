// Vector curves (plan item 55): the arrow rules the export is pinned to (tests/fixtures/wire/vectors.json, tests/test_figure_vectors.py),
// the validation of a saved spec, the rows laid out like the payload, the draw and the wire.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { dataArrow, readVectors, screenArrow, vectorFactor } from "./vectorGeometry";
import { vectorPlugins, vectorReach } from "./uplotVectors";
import { vectorRowColor, withVectors } from "./vectorRows";
import { buildExportStyles } from "./exportStyles";
import type { Dataset, SeriesStyle } from "./types";

type Case = { name: string; p: [number, number]; angle: number; len: number; unit: "deg" | "rad"; anchor: "start" | "centre" | "end"; k: number; screen: [[number, number], [number, number]] };
const F = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "vectors.json"), "utf8")) as {
  cases: Case[];
  data: { p: [number, number]; angle: number; len: number; unit: "deg" | "rad"; anchor: "start" | "centre" | "end"; ends: [[number, number], [number, number]] }[];
  factor: { factor: number | "auto"; longest: number; result: number }[];
};

describe("the rules the export shares", () => {
  it.each(F.cases)("screen arrow: $name", (c) => {
    const got = screenArrow(c.p, c.angle, c.len, c.unit, c.anchor, c.k)!;
    got.flat().forEach((v, i) => expect(v).toBeCloseTo(c.screen.flat()[i], 9));
  });
  it.each(F.data)("data arrow %#", (c) => {
    dataArrow(c.p, c.angle, c.len, c.unit, c.anchor)!.flat().forEach((v, i) => expect(v).toBeCloseTo(c.ends.flat()[i], 9));
  });
  it.each(F.factor)("factor %#", (c) => expect(vectorFactor({ factor: c.factor }, c.longest)).toBeCloseTo(c.result, 9));
  it("a non-finite input is no arrow", () => expect(screenArrow([1, 1], NaN, 3, "deg", "start", 1)).toBeNull());
});

describe("reading a saved spec", () => {
  const read = (vectors: unknown) => readVectors({ vectors } as SeriesStyle);
  it("refuses damaged columns and fills every default", () => {
    expect(read({ form: "xyxy", x2: 1 })).toBeNull();
    expect(read({ form: "xyxy", x2: -1, y2: 2 })).toBeNull();
    expect(read("xyxy")).toBeNull();
    expect(read({ form: "xyam", angle: 1, mag: 2, head: "nope", width: -3 })).toMatchObject({ head: "tri", width: 1.5, unit: "deg", space: "screen", factor: "auto", anchor: "start", open: false, cmap: "viridis" });
    expect(read({ form: "xyam", angle: 1, mag: 2, space: "data", factor: "auto" })).toMatchObject({ factor: 1 });
  });
});

const ds = (): Dataset => ({
  id: "d", name: "d",
  data: { time: [0, 1, 2], values: [[1, 5, 6, 0], [2, 6, 7, 90], [3, NaN, 9, 180]], labels: ["y", "ex", "ey", "ang"], units: ["", "", "", ""], metadata: {} },
} as unknown as Dataset);
const payload = { data: [[0, 1, 2], [1, 2, 3]], series: [{ axis: 0 }] } as unknown as { data: never; series: never; rowIds?: number[]; blockRows?: number };

describe("the columns over the payload", () => {
  it("lays the end columns out by payload row, NaN as null, and keeps the reduced rows' source", () => {
    const [s] = withVectors([{ vectors: { form: "xyxy", x2: 1, y2: 2 } }], [0], ds(), payload) as { vecRows: { a: unknown[]; b: unknown[] } }[];
    expect(s.vecRows.a).toEqual([5, 6, null]);
    const [r] = withVectors([{ vectors: { form: "xyxy", x2: 1, y2: 2 } }], [0], ds(), { ...payload, data: [[0, 2], [1, 3]], rowIds: [0, 2] }) as { vecRows: { b: unknown[] } }[];
    expect(r.vecRows.b).toEqual([6, 9]);
  });
  it("draws nothing for a column that is gone or rows it cannot trace, and returns the same list when nobody asks", () => {
    const list = [{ vectors: { form: "xyxy", x2: 1, y2: 9 } }] as SeriesStyle[];
    expect(withVectors(list, [0], ds(), payload)[0]).toBe(list[0]);
    expect(withVectors([{ color: "red" }], [0], ds(), payload)[0]).toEqual({ color: "red" });
    expect(withVectors([{ vectors: { form: "xyxy", x2: 1, y2: 2 } }], [0], ds(), { ...payload, data: [[0], [1]] })[0]).not.toHaveProperty("vecRows");
  });
  it("colours a row through the colour map over the column's whole range", () => {
    const [s] = withVectors([{ vectors: { form: "xyxy", x2: 1, y2: 2, colorBy: 3 } }], [0], ds(), payload) as { vecRows: Parameters<typeof vectorRowColor>[0] }[];
    expect(vectorRowColor(s.vecRows, "viridis", 0)).toMatch(/^rgb\(/);
    expect(vectorRowColor(s.vecRows, "viridis", 0)).not.toBe(vectorRowColor(s.vecRows, "viridis", 2));
  });
});

function fakeU(xs: (number | null)[], ys: (number | null)[]) {
  const calls: string[] = [];
  const ctx = new Proxy({ calls }, { get: (_t, k: string) => (k === "calls" ? calls : (...a: unknown[]) => void calls.push(`${k}(${a.map((v) => (typeof v === "number" ? Math.round(v * 10) / 10 : String(v))).join(",")})`)), set: (_t, k, v) => (calls.push(`${String(k)}=${v}`), true) });
  const u = { ctx, bbox: { left: 0, top: 0, width: 100, height: 100 }, data: [xs, ys], series: [{}, { scale: "y", stroke: "#123456" }], valToPos: (v: number) => v * 10 };
  return { u: u as never, calls };
}

describe("the canvas draw", () => {
  const rows = { a: [5, 6, null], b: [6, 7, null] };
  it("strokes a shaft and a head per finite row, none for a row without an end", () => {
    const style = { vectors: { form: "xyxy", x2: 1, y2: 2 }, vecRows: rows } as unknown as SeriesStyle;
    const [plugin] = vectorPlugins([style]);
    const { u, calls } = fakeU([0, 1, 2], [1, 2, 3]);
    (plugin.hooks.draw as (u: never) => void)(u);
    expect(calls.filter((c) => c.startsWith("moveTo")).length).toBeGreaterThanOrEqual(2);
    expect(calls.filter((c) => c === "stroke()").length).toBe(2); // two shafts, filled heads
    expect(calls.filter((c) => c === "fill()").length).toBe(2);
  });
  it("draws no plugin for a plot with no vector curve", () => expect(vectorPlugins([{ color: "red" }, undefined])).toEqual([]));
  it("reaches the ends of XYXY and of XYAM in data space, but not XYAM in points", () => {
    const xy = { vectors: { form: "xyxy", x2: 1, y2: 2 }, vecRows: rows } as unknown as SeriesStyle;
    const reach = vectorReach({ data: [[0, 1, 2], [1, 2, 3]], series: [{}] } as never, [xy]);
    expect(reach.find((e) => e.on === "x")!.rows).toEqual([[5], [6], []]);
    expect(reach.find((e) => e.on === 0)!.rows).toEqual([[6], [7], []]);
    const am = { vectors: { form: "xyam", angle: 3, mag: 1, space: "data", factor: 2 }, vecRows: { a: [0, 90, null], b: [1, 1, null] } } as unknown as SeriesStyle;
    expect(vectorReach({ data: [[0, 1, 2], [1, 2, 3]], series: [{}] } as never, [am]).find((e) => e.on === "x")!.rows[0]).toEqual([0, 2]);
    expect(vectorReach({ data: [[0, 1, 2], [1, 2, 3]], series: [{}] } as never, [{ ...am, vectors: { ...(am.vectors as object), space: "screen" } } as never])).toEqual([]);
  });
});

describe("the export wire", () => {
  it("sends the validated look, with channel indices", () => {
    
    const out = buildExportStyles([0, 1], { 0: { vectors: { form: "xyxy", x2: 1, y2: 2, head: "bar" } }, 1: { vectors: { form: "xyxy", x2: 1 } } } as never);
    expect(out?.[0]).toMatchObject({ vectors: { form: "xyxy", x2: 1, y2: 2, head: "bar", headLen: 9 } });
    expect(out?.[1] ?? {}).not.toHaveProperty("vectors");

  });
});
