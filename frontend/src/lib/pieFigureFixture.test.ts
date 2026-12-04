// The pie's options, screen == export, pinned as a SHARED wire fixture
// (`tests/fixtures/wire/pie_figure.json`). This half builds, per case, the exact
// request the Pie window sends for its preview AND for Export (one builder,
// `buildPieRequest`); the backend half (`tests/test_figure_pie_options.py`)
// renders each request, checks every wedge stands where the options say (angle,
// direction, pull-out) in the PNG's own pixels, and that Export is the preview.
//
// Regenerate only after a DELIBERATE change of the wire:
//   PIE_FIXTURE_WRITE=1 npx vitest run src/lib/pieFigureFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { buildPieRequest } from "../components/workshops/pie/pieRequest";
import type { PieOptions } from "./pieOptions";
import type { DataStruct } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "pie_figure.json");

const data: DataStruct = {
  time: [0, 1, 2, 3],
  values: [[40, 5], [30, 5], [20, 10], [10, 80]],
  labels: ["share", "other"],
  units: ["", ""],
  metadata: { x_category_labels: ["alpha", "beta", "gamma", "delta"] },
};
const COLORS = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728"];

const CASES: { name: string; picks: { labels: number; values: number[]; hole: number }; options?: PieOptions }[] = [
  { name: "untouched: the body the window always sent", picks: { labels: -1, values: [0], hole: 0 } },
  { name: "start at 3 o'clock, counter-clockwise", picks: { labels: -1, values: [0], hole: 0 }, options: { startAngle: 0, clockwise: false } },
  { name: "start at 45, one slice pulled out, one recoloured with its own border", picks: { labels: -1, values: [0], hole: 0 }, options: { startAngle: 45, slices: { beta: { pull: 20, color: "#112233", edgeColor: "#ff0000", edgeWidth: 2 } } } },
  { name: "labels beside with name, value and percent, no legend, smaller", picks: { labels: -1, values: [0], hole: 0 }, options: { labelPlace: "beside", labelParts: ["name", "value", "percent"], valueDecimals: 1, percentDecimals: 0, minPercent: 15, legend: false, size: 70 } },
  { name: "two rings keep their labels off until asked", picks: { labels: -1, values: [0, 1], hole: 0.3 }, options: { startAngle: 120, slices: { delta: { pull: 10 } } } },
];

function build(c: (typeof CASES)[number]) {
  const b = buildPieRequest(data, c.picks, { title: "Soil", filename: "soil-pie", colors: COLORS, options: c.options });
  expect(b.spec).not.toBeNull();
  return b.spec!;
}

describe("pie wire fixture", () => {
  it("builds the request the backend half renders", () => {
    const cases = CASES.map((c) => ({ name: c.name, request: build(c) }));
    if (process.env.PIE_FIXTURE_WRITE) writeFileSync(FIXTURE, JSON.stringify({ cases }, null, 2) + "\n");
    expect(JSON.parse(readFileSync(FIXTURE, "utf-8")).cases).toEqual(JSON.parse(JSON.stringify(cases)));
  });

  it("an untouched pie posts none of the option fields", () => {
    const spec = build(CASES[0]);
    expect(Object.keys(spec).sort()).toEqual(["colors", "filename", "hole", "labels", "rings", "title"]);
  });

  it("a malformed saved value is dropped, never sent", () => {
    const spec = buildPieRequest(data, CASES[0].picks, {
      title: "", filename: "x", colors: COLORS,
      options: { startAngle: 999, labelPlace: "wild", legend: "no", size: 5, slices: { beta: { pull: -3, color: "red" } }, labelParts: ["bogus"] },
    }).spec!;
    expect(Object.keys(spec).sort()).toEqual(["colors", "filename", "hole", "labels", "rings", "title"]);
  });
});
