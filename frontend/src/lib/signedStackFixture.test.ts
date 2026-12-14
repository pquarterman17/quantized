// Signed stacks, screen == export (`tests/fixtures/wire/bar_signed_stack.json`): a BAR stack with `stackSigned` keeps negatives on their own
// running total, from zero down, and positives on theirs, from zero up. The backend half is `tests/test_export_signed_stack.py`. Here both the
// pure rule (`stackBase`) and the bars a real uPlot instance draws (`barBoxes`) are read against each bar's [low, high].

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const w = window as unknown as Record<string, unknown>;
  w.matchMedia ??= (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  const g = globalThis as unknown as Record<string, unknown>;
  g.Path2D ??= class { moveTo() {} lineTo() {} rect() {} arc() {} closePath() {} bezierCurveTo() {} addPath() {} };
});

import uPlot from "uplot";

import "./uplotPaths";

import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./seriesStyleTypes";
import { buildOpts } from "./uplotOpts";
import { loadMarks } from "./marksLoader";
import { barBoxes } from "./uplotBars";
import { stackBase, stackedBelow, stackSignedOf } from "./uplotStack";
import { kindsWire } from "./barKindsWire";

interface Case { name: string; columns: (number | null)[][]; signed: boolean; horizontal?: boolean; edges: ([number, number] | null)[][] }
const CASES = (JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/bar_signed_stack.json"), "utf8")) as { cases: Case[] }).cases;
const XS = [1, 2, 3, 4, 5];

beforeAll(loadMarks);
const live: uPlot[] = [];
afterEach(() => { for (const u of live.splice(0)) u.destroy(); });

const styles = (c: Case): SeriesStyle[] => c.columns.map(() => ({ bars: c.horizontal ? "horizontal" : true, stack: true, ...(c.signed ? { stackSigned: true } : {}) }));

describe("the rule: a signed stack stands each bar on the total of its own side", () => {
  for (const c of CASES) {
    it(`${c.name}: stackBase + the value`, () => {
      const st = styles(c);
      const data = [XS, ...c.columns];
      const axes = c.columns.map(() => 0);
      c.columns.forEach((col, i) => {
        const below = stackedBelow(st, axes, i);
        col.forEach((v, r) => {
          const want = c.edges[i][r];
          if (v == null) { expect(want).toBeNull(); return; }
          const base = stackBase(data, below, r, stackSignedOf(st[i]) ? v : undefined);
          expect([base, base + v].sort((a, b) => a - b)).toEqual(want);
        });
      });
    });
  }

  it("only a bar stack that asks, and is not a 100 % stack, is signed", () => {
    expect(stackSignedOf({ bars: true, stack: true, stackSigned: true })).toBe(true);
    expect(stackSignedOf({ bars: "horizontal", stack: true, stackSigned: true })).toBe(true);
    expect(stackSignedOf({ bars: true, stack: true })).toBe(false); // a file saved earlier
    expect(stackSignedOf({ bars: true, stack: true, stackSigned: false })).toBe(false);
    expect(stackSignedOf({ fill: "under", stack: true, stackSigned: true })).toBe(false); // an area keeps one outline
    expect(stackSignedOf({ bars: true, stack: true, stackSigned: true, stackPercent: true })).toBe(false);
    expect(stackSignedOf({ bars: true, stackSigned: true })).toBe(false); // not stacked
  });

  it("the flag goes on the wire only where it draws", () => {
    expect(kindsWire({ bars: true, stack: true, stackSigned: true }).stack_signed).toBe(true);
    expect(kindsWire({ bars: true, stack: true }).stack_signed).toBeUndefined();
    expect(kindsWire({ bars: true, stack: true, stackSigned: true, stackPercent: true }).stack_signed).toBeUndefined();
    expect(kindsWire({ fill: "under", stack: true, stackSigned: true }).stack_signed).toBeUndefined();
  });
});

describe("the bars a real canvas draws are the fixture's", () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const payload = {
        data: [XS, ...c.columns], xLabel: "x", xUnit: "",
        series: c.columns.map((_, i) => ({ label: `S${i}`, unit: "", axis: 0 })),
      } as unknown as PlotPayload;
      const opts = buildOpts(payload, { width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(), seriesStyles: styles(c) });
      const host = document.createElement("div");
      document.body.appendChild(host);
      const u = new uPlot(opts, payload.data as uPlot.AlignedData, host);
      live.push(u);
      await new Promise((r) => setTimeout(r, 0));
      const turned = u.scales.x.ori === 1;
      c.columns.forEach((_, i) => {
        const boxes = barBoxes.get(u)?.get(i + 1) ?? [];
        const want = c.edges[i].filter((e): e is [number, number] => e !== null);
        expect(boxes, `${c.name} S${i}`).toHaveLength(want.length);
        boxes.forEach((b, k) => {
          // a box is [left, top, width, height] in canvas px; the value axis runs along the width of a turned bar, the height of a plain one
          const [a, z] = turned ? [b[0], b[0] + b[2]] : [b[1] + b[3], b[1]];
          const [lo, hi] = [u.posToVal(a, "y", true), u.posToVal(z, "y", true)].sort((p, q) => p - q);
          expect(lo).toBeCloseTo(want[k][0], 6);
          expect(hi).toBeCloseTo(want[k][1], 6);
        });
      });
    });
  }
});
