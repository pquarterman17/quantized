// Size by a column with a FIXED range and a square-root map (wave 53), screen == export, as a shared wire fixture (`tests/fixtures/wire/size_fixed.json`):
// the diameter the canvas gives each row (`sizeDiameter`) beside the wire keys the request carries; `tests/test_size_fixed.py` feeds the same
// keys to `calc.figure_sizes.size_diameters`. Regenerate: SIZE_FIXED_FIXTURE_WRITE=1 npx vitest run src/lib/sizeFixedFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { buildExportStyles } from "./exportStyles";
import { buildSizeKey, sizeDiameter } from "./sizescatter";
import type { DataStruct, SeriesStyle } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "size_fixed.json");
const S = [0, 1, 4, 9, 16, 25, 100];
const data: DataStruct = { time: S.map((_, i) => i), values: S.map((s, i) => [i, s]), labels: ["y", "s"], units: ["", "mm"], metadata: {} };
const CASES: { name: string; style: SeriesStyle }[] = [
  { name: "the column's own range, linear (as ever)", style: { sizeBy: 1, sizeRange: [2, 12] } },
  { name: "a fixed range 0 to 25, values beyond it take the end size", style: { sizeBy: 1, sizeRange: [2, 12], sizeMin: 0, sizeMax: 25 } },
  { name: "square root over the column's own range", style: { sizeBy: 1, sizeRange: [2, 12], sizeScale: "sqrt" } },
  { name: "a fixed range with a square root, a bad pair reads as absent", style: { sizeBy: 1, sizeRange: [3, 14], sizeMin: 5, sizeMax: 5, sizeScale: "sqrt" } },
];
const cases = () => CASES.map((c) => {
  const key = buildSizeKey(data, 1, c.style.sizeRange, c.style)!;
  const wire = buildExportStyles([0], { 0: c.style }, null, false)[0] as Record<string, unknown>;
  const { size_by: _b, marker_shape: _m, ...keys } = wire;
  return { name: c.name, size_by: S, wire: keys, diameters: data.values.map((row) => sizeDiameter(key, row[1])) };
});

describe("size by a fixed range, screen == export (shared wire fixture)", () => {
  it("clamps to the end sizes, and the square root grows the area with the value", () => {
    const [own, fixed, root, bad] = cases().map((c) => c.diameters as number[]);
    expect(own[0]).toBe(2);
    expect(own[6]).toBe(12);
    expect(fixed[5]).toBe(12); // 25 is the fixed maximum
    expect(fixed[6]).toBe(12); // 100 is beyond it
    expect(root[2]).toBeCloseTo(2 + 10 * Math.sqrt(4 / 100)); // 4 -> t 0.04 -> 0.2
    expect(bad).toEqual(root.map((_, i) => 3 + 11 * Math.sqrt(S[i] / 100)));
  });

  it("the request carries only what is valid", () => {
    const w = cases().map((c) => c.wire);
    expect(w[0]).not.toHaveProperty("size_min");
    expect(w[1]).toMatchObject({ size_min: 0, size_max: 25 });
    expect(w[2]).toMatchObject({ size_scale: "sqrt" });
    expect(w[3]).not.toHaveProperty("size_min");
  });

  it("matches the committed wire fixture", () => {
    if (process.env.SIZE_FIXED_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify({ cases: cases() }, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf-8"))).toEqual(JSON.parse(JSON.stringify({ cases: cases() })));
  });
});
