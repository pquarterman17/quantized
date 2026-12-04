// The polar options, screen == export, pinned as a SHARED wire fixture (`tests/fixtures/wire/polar_options.json`).
// Per case: the exact request the Stage commands send with the options set (`buildStageFigureSpec`), beside where the CANVAS puts
// every point (`screenAngle`, `radiusPlace` and `polarToXY`, the canvas' own functions, on a unit disk, x right, y DOWN). The backend
// half (`tests/test_export_polar_options.py`) renders each request and asserts every drawn point lands in the same place, and that
// the spokes, rings and radius labels stand where `resolvePolar` says.
//
// Regenerate only after a DELIBERATE change of the wire:
//   POLAR_OPTIONS_WRITE=1 npx vitest run src/lib/polarOptionsFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";

import { buildStageFigureSpec } from "./figureSpecStage";
import { polarChannels, polarRadialRange, polarToXY } from "./polar";
import { angleLabel, polarWire, radiusPlace, resolvePolar, screenAngle, type PolarOptions } from "./polarOptions";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "polar_options.json");
const stable = (v: unknown): unknown => (Array.isArray(v) ? v.map(stable) : typeof v === "number" ? Number(v.toPrecision(14)) : v);

const ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
const data = (r: (k: number) => number): Dataset["data"] => ({ time: ANGLES, values: ANGLES.map((_a, k) => [r(k)]), labels: ["R"], units: [""], metadata: {} });
const spiral = data((k) => 1 + k);
// The same eight angles as the angle column written in RADIANS (0, pi/4 ... 7pi/4), a point beyond one turn among them
const RAD = ANGLES.map((a) => (a * Math.PI) / 180);
const inRadians = (r: (k: number) => number): Dataset["data"] => ({ ...data(r), time: RAD.map((a, k) => (k === 7 ? a + 2 * Math.PI : a)) });

const CASES: { name: string; data: Dataset["data"]; options: PolarOptions; showGrid?: boolean }[] = [
  { name: "zero at the top, clockwise", data: spiral, options: { clockwise: true, zero: 90 } },
  { name: "zero at 30 degrees, a spoke every 30", data: spiral, options: { zero: 30, step: 30 } },
  { name: "a fixed radius range with its own step and the labels at the right", data: spiral, options: { rFrom: 0, rTo: 10, rStep: 2, rLabelAt: 0 } },
  { name: "a negative radius at the centre", data: spiral, options: { rFrom: -2, rTo: 9, rStep: 3 } },
  { name: "a log radius leaves a value that is not positive out", data: data((k) => (k === 3 ? 0 : 0.5 + k)), options: { rLog: true, rFrom: 0.1, rTo: 10 } },
  { name: "the angle column in radians, the labels in degrees", data: inRadians((k) => 1 + k), options: { unit: "rad" } },
  { name: "the angle column in radians, the labels as fractions of pi, a spoke every 30", data: inRadians((k) => 1 + k), options: { unit: "rad", labelUnit: "rad", step: 30, zero: 90, clockwise: true } },
  { name: "degrees in the file, the labels in radians, a spoke every 22.5", data: spiral, options: { labelUnit: "rad", step: 22.5 } },
  { name: "labels in radians where no fraction of pi names the angle", data: spiral, options: { labelUnit: "rad", step: 10 } },
  { name: "no radius labels, the grid off, a spoke every 90 from the left", data: spiral, options: { rLabelAt: "off", step: 90, zero: 180 }, showGrid: false },
];

function request(c: (typeof CASES)[number]) {
  const ds = { id: "polar-ds", name: "polar.dat", data: c.data } as Dataset;
  useApp.setState({ datasets: [ds], activeId: "polar-ds", polarMode: true, xKey: null, yKeys: null, seriesStyles: {}, seriesLabels: {}, showGrid: c.showGrid ?? true, pageSetup: null, polar: c.options });
  return buildStageFigureSpec(useApp.getState, ds, "polar", { fmt: "svg", style: "default", dpi: 100, title: "" });
}

function geometry(c: (typeof CASES)[number]) {
  return resolvePolar(c.options, polarRadialRange(c.data.values, polarChannels(null, 1)));
}

function canvasPoints(c: (typeof CASES)[number]): ([number, number] | null)[] {
  const g = geometry(c);
  return c.data.time.map((a, k) => {
    const place = radiusPlace(g, c.data.values[k][0]);
    return place === null ? null : polarToXY(screenAngle(g, a), place, 0, 0, 1);
  });
}

const fresh = () => ({
  cases: CASES.map((c) => {
    const g = geometry(c);
    return { name: c.name, request: request(c), canvas_points: canvasPoints(c), spokes: Array.from({ length: Math.ceil(360 / g.stepDeg - 1e-9) }, (_v, k) => [k * g.stepDeg, angleLabel(k * g.stepDeg, g.radians)]), label_at: g.labelAt };
  }),
});

describe("polar options on the wire", () => {
  beforeEach(() => useApp.setState({ polarMode: false, polar: undefined }));

  it("sends the geometry the canvas draws, field by field", () => {
    for (const c of CASES) {
      const g = geometry(c);
      const polar = request(c).polar!;
      expect(polar).toMatchObject({ r_lim: [g.rFrom, g.rTo], r_ticks: g.rTicks, grid: c.showGrid ?? true, ...polarWire(g) });
    }
  });

  it("an untouched plot posts none of the option fields", () => {
    const polar = request({ ...CASES[0], options: {} }).polar!;
    expect(Object.keys(polar).sort()).toEqual(["grid", "legend", "r_lim", "r_ticks", "theta_direction", "theta_unit", "theta_zero"]);
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = fresh();
    if (process.env.POLAR_OPTIONS_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    const committed = JSON.parse(readFileSync(FIXTURE, "utf8")) as typeof now;
    const current = JSON.parse(JSON.stringify(now)) as typeof now;
    expect(committed.cases.map((c) => c.request)).toEqual(current.cases.map((c) => c.request));
    expect(stable(committed.cases.map((c) => c.canvas_points))).toEqual(stable(current.cases.map((c) => c.canvas_points)));
    expect(committed.cases.map((c) => [c.spokes, c.label_at])).toEqual(current.cases.map((c) => [c.spokes, c.label_at]));
  });
});
