// The screen's centred step against the wire fixture the export is asserted against too
// (tests/fixtures/wire/step_runs.json, tests/test_figure_step_runs.py): every run reaches its last
// point (the falcon `fig_data` export stopped half a step short), a gap or an empty row ends the
// run, and the jump is at the DATA midpoint of two x, also on a log x axis. 'pre' and 'post' are
// uPlot's own builders; only the hand-rolled 'mid' is driven here.

import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let STEPPED_MID_PATHS: typeof import("./uplotPaths").STEPPED_MID_PATHS;
beforeAll(async () => {
  // uPlot reads matchMedia when it loads.
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
  ({ STEPPED_MID_PATHS } = await import("./uplotPaths"));
});

interface Case {
  name: string;
  x: (number | null)[];
  y: (number | null)[];
  x_scale?: string;
  y_scale?: string;
  runs: { mid: number[][][] };
}
const FIXTURE = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "..", "..", "tests", "fixtures", "wire", "step_runs.json"), "utf8"),
) as { cases: Case[] };

/** A Path2D that records its vertices, one polyline per moveTo. */
class Rec {
  polys: number[][][] = [];
  moveTo(x: number, y: number) { this.polys.push([[x, y]]); }
  lineTo(x: number, y: number) { (this.polys.length ? this.polys[this.polys.length - 1] : (this.polys[0] = [])).push([x, y]); }
  closePath() { /* the fill's close */ }
}
const g = globalThis as unknown as { Path2D: unknown };
let saved: unknown;
beforeEach(() => { saved = g.Path2D; g.Path2D = Rec; });
afterEach(() => { g.Path2D = saved; });

function fakePlot(c: Case, fill: boolean) {
  const xlog = c.x_scale === "log";
  const ylog = c.y_scale === "log";
  const place = (v: number, scale: string) => ((scale === "x" ? xlog : ylog) ? Math.log10(v) : v);
  return {
    data: [c.x, c.y],
    series: [{}, { scale: "y", fill: fill ? "#00f" : null, }],
    scales: { x: { distr: xlog ? 3 : 1 }, y: { distr: ylog ? 3 : 1 } },
    valToPos: place,
    back: (p: number[]) => [xlog ? 10 ** p[0] : p[0], ylog ? 10 ** p[1] : p[1]],
  };
}

/** The corners of a polyline: repeated vertices and the points in the middle of a straight run dropped. */
function corners(poly: number[][]): number[][] {
  const same = (a: number[], b: number[]) => Math.abs(a[0] - b[0]) <= 1e-9 * Math.abs(a[0]) && Math.abs(a[1] - b[1]) <= 1e-9 * Math.abs(a[1]);
  const flat = poly.filter((p, i) => i === 0 || !same(p, poly[i - 1]));
  return flat.filter((p, i) => {
    if (i === 0 || i === flat.length - 1) return true;
    const [a, b] = [flat[i - 1], flat[i + 1]];
    const h = Math.abs(a[1] - p[1]) <= 1e-9 * Math.abs(p[1]) && Math.abs(b[1] - p[1]) <= 1e-9 * Math.abs(p[1]);
    const v = Math.abs(a[0] - p[0]) <= 1e-9 * Math.abs(p[0]) && Math.abs(b[0] - p[0]) <= 1e-9 * Math.abs(p[0]);
    return !(h || v);
  });
}

describe("STEPPED_MID_PATHS against the step_runs wire fixture", () => {
  it.each(FIXTURE.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const u = fakePlot(c, false);
    const out = STEPPED_MID_PATHS(u as never, 1, 0, c.x.length - 1) as unknown as { stroke: Rec };
    const got = out.stroke.polys.map((poly) => corners(poly.map(u.back)));
    expect(got.length).toBe(c.runs.mid.length);
    got.forEach((poly, k) => {
      expect(poly.length, `run ${k}`).toBe(c.runs.mid[k].length);
      poly.forEach((p, i) => {
        expect(p[0]).toBeCloseTo(c.runs.mid[k][i][0], 9);
        expect(p[1]).toBeCloseTo(c.runs.mid[k][i][1], 9);
      });
    });
  });

  it("a fill under the line closes each run down to the baseline, and a run of one point has no fill", () => {
    const c = FIXTURE.cases.find((k) => k.name === "a gap in the data")!;
    const u = fakePlot(c, true);
    const out = STEPPED_MID_PATHS(u as never, 1, 0, c.x.length - 1) as unknown as { fill: Rec };
    expect(out.fill.polys.length).toBe(2);
    expect(out.fill.polys[0].slice(-2)).toEqual([[1, 0], [0, 0]]); // run 1: last point down to 0, back to the first x
    expect(out.fill.polys[1].slice(-2)).toEqual([[4, 0], [3, 0]]);
  });

  it("no fill path without a series fill", () => {
    const c = FIXTURE.cases[0];
    const out = STEPPED_MID_PATHS(fakePlot(c, false) as never, 1, 0, 3) as unknown as { fill: unknown };
    expect(out.fill).toBeNull();
  });
});
